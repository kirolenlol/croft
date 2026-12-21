import { createClient } from "@libsql/client";
import { existsSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { initialPolicy, type Entry, type Task } from "@croft/shared";
import { workspace } from "./workspace";

// Export only the journal and recorded artifacts. OAuth profiles and vault keys
// stay with the original installation. Restores always go into a new directory.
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
  const db = createClient({ url: pathToFileURL(filename).href });
  const out = join(target, "croft.sqlite");
  try {
    await db.execute({ sql: "VACUUM INTO ?", args: [resolve(out)] });
  } finally {
    db.close();
  }
  const copy = createClient({ url: pathToFileURL(resolve(out)).href });
  try {
    const result = await copy.execute("PRAGMA integrity_check");
    if (result.rows[0][0] !== "ok")
      throw Error("Database failed integrity checks.");
    const rows = await copy.execute("SELECT event FROM journal ORDER BY id");
    const tasks = new Map<string, Task>();
    for (const row of rows.rows) {
      const entry = JSON.parse(String(row.event)) as Entry;
      if (entry.task) tasks.set(entry.task.id, entry.task);
    }
    const input = workspace(source),
      output = workspace(target);
    for (const task of tasks.values()) {
      if (task.file)
        for (const file of task.artifacts ?? [task.file])
          output.write(
            task.id,
            file,
            input.read(task.id, file).toString("utf8"),
          );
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
      await copy.batch(
        entries.map((e) => ({
          sql: "INSERT INTO journal(event) VALUES (?)",
          args: [JSON.stringify(e)],
        })),
        "write",
      );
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
