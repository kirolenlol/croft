import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { initialPolicy, type Entry, type Task } from "@croft/shared";
import { openDatabase, schema, schemaVersion, transaction } from "./database";
import { workspace } from "./workspace";

/** Present while a backup or restore is being written. openStore refuses such a home. */
export const incomplete = "croft-incomplete";
// Export only the journal and recorded artifacts. OAuth profiles and vault keys
// stay with the original installation. Restores always go into a new directory.
// The incomplete marker is written first and removed last, so a failed restore
// never leaves a startable town without its safety resets. (A folder rename is
// not used because Windows can hold the SQLite file open after close.)
export async function snapshot(
  source: string,
  target: string,
  restore: boolean,
) {
  const filename = join(resolve(source), "croft.sqlite");
  if (!lstatSync(filename).isFile() || existsSync(target))
    throw Error("Expected a local database and a new destination.");
  if (restore && !existsSync(join(source, "croft-backup-v1")))
    throw Error("Choose a completed Croft backup.");
  mkdirSync(target, { mode: 0o700 });
  const marker = join(target, incomplete);
  writeFileSync(marker, "Croft could not finish this copy. Delete it.", {
    mode: 0o600,
  });
  try {
    await build(source, filename, target, restore);
  } catch (e) {
    // Remove the marker last, and only once nothing else is left, so a file
    // Windows still holds open can never become a startable town.
    for (const name of readdirSync(target))
      if (name !== incomplete)
        try {
          rmSync(join(target, name), { recursive: true, force: true });
        } catch {
          // Leave it; the marker still blocks startup.
        }
    if (readdirSync(target).length === 1) rmSync(target, { recursive: true });
    throw e;
  }
  unlinkSync(marker);
}
async function build(
  source: string,
  filename: string,
  target: string,
  restore: boolean,
) {
  // Only the journal text is copied, into a new database. Anything else added to a
  // backup, such as a trigger that drops the safety resets, stays behind.
  const db = openDatabase(filename);
  let events: string[];
  try {
    if (schemaVersion(db) > 1)
      throw Error("This town requires a newer Croft release.");
    if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
      throw Error("Database failed integrity checks.");
    events = db
      .prepare("SELECT event FROM journal ORDER BY id")
      .all()
      .map((row) => String(row.event));
  } finally {
    db.close();
  }
  const copy = openDatabase(join(target, "croft.sqlite"));
  try {
    copy.exec(schema + "PRAGMA user_version=1;");
    const add = copy.prepare("INSERT INTO journal(event) VALUES (?)");
    const write = (rows: string[]) =>
      transaction(copy, () => {
        for (const event of rows) add.run(event);
      });
    write(events);
    const tasks = new Map<string, Task>();
    for (const event of events) {
      const { task } = JSON.parse(event) as Entry;
      if (!task) continue;
      // Any other type could keep a cancelled request alive after a restore.
      if (typeof task.id !== "string")
        throw Error("This town has a damaged task record.");
      tasks.set(task.id, task);
    }
    const input = workspace(source),
      output = workspace(target);
    for (const task of tasks.values()) {
      if (task.file)
        for (const file of task.artifacts ?? [task.file])
          output.write(task.id, file, input.read(task.id, file));
    }
    if (restore) {
      const at = Date.now();
      const entries: Entry[] = [
        {
          at,
          kind: "control",
          actor: "user",
          text: "Restored · review settings before resuming",
          paused: true,
        },
        {
          at,
          kind: "sync",
          actor: "user",
          text: "Notion disconnected",
          notion: null,
        },
        {
          at,
          kind: "settings",
          actor: "user",
          text: "External actions reset",
          policy: { ...initialPolicy, revision: randomUUID() },
        },
      ];
      for (const task of tasks.values()) {
        if ((task.operation || task.project?.dest) && task.status !== "Done") {
          const { project, ...rest } = task;
          entries.push({
            at,
            kind: "security",
            actor: "auditor",
            text: "Restored external request cancelled",
            task: {
              ...rest,
              ...(project ? { project: { ...project, dest: undefined } } : {}),
              status: "Blocked",
              result: "Cancelled during restore. Verify external status.",
            },
          });
        }
      }
      write(entries.map((e) => JSON.stringify(e)));
    } else
      writeFileSync(
        join(target, "croft-backup-v1"),
        "Private Croft backup. Contains chat and project data.",
        { mode: 0o600 },
      );
  } finally {
    copy.close();
  }
}
