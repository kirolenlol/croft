import { documentFor, index, vector, type Embedding } from "./memory";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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
const journal = sqliteTable("journal", {
  id: integer().primaryKey({ autoIncrement: true }),
  event: text({ mode: "json" }).$type<Entry>().notNull(),
});
const embeddings = sqliteTable("embeddings", {
  eventId: integer().primaryKey(),
  weights: text({ mode: "json" }).$type<Embedding>().notNull(),
});
export async function openStore(home: string) {
  if (existsSync(join(home, "croft-incomplete")))
    throw new Error(
      "This folder holds an unfinished backup or restore. Delete it and restore again.",
    );
  const client = createClient({
    url: pathToFileURL(join(home, "croft.sqlite")).href,
  });
  const version = Number(
    (await client.execute("PRAGMA user_version")).rows[0][0],
  );
  if (version > 1) {
    client.close();
    throw new Error("This town requires a newer Croft release.");
  }
  const db = drizzle(client);
  await client.executeMultiple(`
 CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS embeddings(eventId INTEGER PRIMARY KEY, weights TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER IF NOT EXISTS no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable'); END;`);
  if (version === 0) await client.execute("PRAGMA user_version=1");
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
    (await db.select().from(embeddings)).map((r) => [r.eventId, r.weights]),
  );
  async function remember(event: Entry, eventId: number) {
    const doc = documentFor(event);
    if (!doc) return;
    const cached = saved.get(eventId),
      weights = cached ?? vector(doc.request + " " + doc.answer);
    index(state, doc, weights);
    if (!cached)
      await db
        .insert(embeddings)
        .values({ eventId, weights })
        .catch(() => console.error("Memory index will rebuild on restart"));
  }
  for (const row of await db.select().from(journal).orderBy(journal.id)) {
    const event = displayEntry(row.event);
    apply(event);
    await remember(event, row.id);
  }
  saved.clear();
  const listeners = new Set<(events: Entry[]) => void>();
  let tail = Promise.resolve();
  function append(...entries: Entry[]) {
    return appendIf(() => true, ...entries);
  }
  function appendIf(check: () => boolean, ...entries: Entry[]) {
    const write = tail.then(async () => {
      if (!check()) return;
      const rows = await db
        .insert(journal)
        .values(entries.map((event) => ({ event })))
        .returning({ id: journal.id });
      for (const [i, e] of entries.entries()) await remember(e, rows[i].id);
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
      client.close();
    },
  };
}
export type Store = Awaited<ReturnType<typeof openStore>>;
