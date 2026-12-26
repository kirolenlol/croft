import { documentFor, index, vector, type Embedding } from "./memory";
import { openDatabase, schema, schemaVersion, transaction } from "./database";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { defaults, seed, type Entry, type State } from "@croft/shared";

// Translate legacy built-in copy on replay, without editing the journal or user prompts.
function displayEntry(e: Entry): Entry {
  if (e.actor === "user") return e;
  if (
    e.actor === "mayor" &&
    e.text.startsWith(
      "I can assign a Python hello-world script to Pip in this offline demo.",
    )
  ) {
    const text = e.text.replace("to Pip", "to the Primary Coder");
    return {
      ...e,
      text,
      task: e.task ? { ...e.task, result: text } : undefined,
    };
  }
  const [, mayor, coder] = seed(e.at);
  if (e.kind === "message" && !e.task && e.channel === "town") {
    if (
      e.actor === "mayor" &&
      e.text.startsWith("Welcome to Croft! I’m Maple,")
    )
      return mayor;
    if (e.actor === "coder" && e.text.startsWith("Pip here!")) return coder;
  }
  if (e.kind === "task" && e.text === "Maple assigned Pip")
    return { ...e, text: "Mayor assigned Primary Coder" };
  if (
    e.actor === "mayor" &&
    e.text ===
      "Pip, please write the Python script and save it in the workspace."
  )
    return {
      ...e,
      text: "Primary Coder, please write the Python script and save it in the workspace.",
    };
  return e;
}
export async function openStore(home: string) {
  if (existsSync(join(home, "croft-incomplete")))
    throw new Error(
      "This folder holds an unfinished backup or restore. Delete it and restore again.",
    );
  // Opening it directly would skip the safety resets and change the backup.
  if (existsSync(join(home, "croft-backup-v1")))
    throw new Error(
      "This folder is a backup. Restore it into a new folder and open that one.",
    );
  const db = openDatabase(join(home, "croft.sqlite"));
  const version = schemaVersion(db);
  if (version > 1) {
    db.close();
    throw new Error("This town requires a newer Croft release.");
  }
  db.exec(schema);
  if (version === 0) db.exec("PRAGMA user_version=1");
  const addEvent = db.prepare("INSERT INTO journal(event) VALUES (?)"),
    addWeights = db.prepare(
      "INSERT INTO embeddings(eventId, weights) VALUES (?, ?)",
    );
  const state: State = {
    config: defaults(),
    paused: false,
    events: [],
    tasks: [],
    keys: { openai: false, anthropic: false },
    notion: { connected: false },
  };
  function apply(e: Entry) {
    state.events.push(e);
    if (e.task)
      state.tasks = [e.task, ...state.tasks.filter((t) => t.id !== e.task?.id)];
    if (e.config) {
      const base = defaults();
      state.config = {
        ...base,
        ...e.config,
        roles: { ...base.roles, ...e.config.roles },
        models: { ...base.models, ...e.config.models },
        limits: { ...base.limits, ...e.config.limits },
      };
      // Pre-Phase 3 settings gave the Task Killer delegate instead of escalate.
      const killer = state.config.roles.postmaster;
      if (!e.config.version && killer && !killer.tools.includes("escalate"))
        state.config.roles = {
          ...state.config.roles,
          postmaster: {
            ...killer,
            tools: [
              "escalate",
              ...(killer.tools.join() === "delegate,archive"
                ? ["archive" as const]
                : killer.tools),
            ],
          },
        };
    }
    if (e.paused !== undefined) state.paused = e.paused;
    if (e.notion !== undefined)
      state.notion = e.notion
        ? {
            connected: true,
            databaseId: e.notion.databaseId,
            url: e.notion.url,
          }
        : { connected: false };
  }
  // The journal is authoritative. Backfill old towns and recover incomplete projections.
  const saved = new Map(
    db
      .prepare("SELECT eventId, weights FROM embeddings")
      .all()
      .map((r) => [
        Number(r.eventId),
        JSON.parse(String(r.weights)) as Embedding,
      ]),
  );
  const unsaved: [number, Embedding][] = [];
  function remember(event: Entry, eventId: number) {
    const doc = documentFor(event);
    if (!doc) return;
    const cached = saved.get(eventId),
      weights = cached ?? vector(doc.request + " " + doc.answer);
    index(state, doc, weights);
    if (!cached) unsaved.push([eventId, weights]);
  }
  // In one transaction, because a restored town saves its whole memory index at once.
  // A town must still open when this fails, so it stays apart from the replay.
  function saveIndex() {
    const rows = unsaved.splice(0);
    if (!rows.length) return;
    try {
      transaction(db, () => {
        for (const [id, weights] of rows)
          addWeights.run(id, JSON.stringify(weights));
      });
    } catch {
      console.error("Memory index will rebuild on restart");
    }
  }
  for (const row of db
    .prepare("SELECT id, event FROM journal ORDER BY id")
    .all()) {
    const event = displayEntry(JSON.parse(String(row.event)) as Entry);
    apply(event);
    remember(event, Number(row.id));
  }
  saved.clear();
  saveIndex();
  const listeners = new Set<(events: Entry[]) => void>();
  let tail = Promise.resolve();
  function append(...entries: Entry[]) {
    return appendIf(() => true, ...entries);
  }
  function appendIf(check: () => boolean, ...entries: Entry[]) {
    const write = tail.then(async () => {
      if (!check()) return;
      const ids = transaction(db, () =>
        entries.map((e) =>
          Number(addEvent.run(JSON.stringify(e)).lastInsertRowid),
        ),
      );
      for (const [i, e] of entries.entries()) remember(e, ids[i]);
      saveIndex();
      entries.forEach(apply);
      listeners.forEach((f) => f(entries));
    });
    tail = write.catch(() => {
      console.error("Croft journal write failed");
    });
    return write;
  }
  if (!state.events.length) await append(...seed(Date.now()));
  return {
    state,
    append,
    appendIf,
    listeners,
    close: async () => {
      await tail;
      db.close();
    },
  };
}
export type Store = Awaited<ReturnType<typeof openStore>>;
