import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sample, rules } from "@croft/shared";
import { temp } from "./helpers";
import { build } from "../src/app";
import { snapshot } from "../src/backup";
import { openDatabase, schemaVersion, transaction } from "../src/database";
import { openStore } from "../src/store";
import { delivery } from "../src/policy";
import { workspace } from "../src/workspace";
test("Backup and restore preserve artifacts, exclude secrets, pause work and reject overwrite", async (t) => {
  const home = temp(t),
    save = join(home, "save"),
    target = join(home, "restored");
  const a = await build(home);
  await a.loop.enqueue("town", sample);
  await a.loop.tick();
  await a.loop.tick();
  await a.loop.enqueue("town", "/pay demo 1.00 test");
  await a.app.close();
  await snapshot(home, save, false);
  assert.equal(existsSync(join(save, "master.key")), false);
  await snapshot(save, target, true);
  await assert.rejects(snapshot(save, target, true));
  const b = await build(target);
  t.after(() => b.app.close());
  assert.equal(b.store.state.paused, true);
  assert.equal(rules(b.store.state.events).mode, "sandbox");
  assert.equal(b.store.state.tasks.find((t) => t.operation)?.status, "Blocked");
  assert.equal((await b.app.inject("/api/files/sample")).statusCode, 200);
});
test("Long idle periods never create calls or journal noise", async (t) => {
  const { app, loop, store } = await build(temp(t));
  t.after(() => app.close());
  const n = store.state.events.length;
  for (let i = 0; i < 10000; i++) await loop.tick();
  assert.equal(store.state.events.length, n);
});
test("Opening a town upgrades an unversioned journal and refuses a newer schema", async (t) => {
  const home = temp(t);
  const db = openDatabase(join(home, "croft.sqlite"));
  t.after(() => db.close());
  const store = await openStore(home);
  await store.close();
  assert.equal(schemaVersion(db), 1);
  db.exec("PRAGMA user_version=2");
  await assert.rejects(openStore(home), /newer Croft/);
});
test("A failed restore leaves no startable town behind, and newer schemas are refused", async (t) => {
  const { rmSync, readdirSync } = await import("node:fs");
  const home = temp(t),
    save = join(home, "save"),
    target = join(home, "restored");
  const a = await build(home);
  await a.loop.enqueue("town", sample);
  await a.loop.tick();
  await a.loop.tick();
  await a.app.close();
  await snapshot(home, save, false);
  // A recorded file goes missing after the backup was made.
  rmSync(join(save, "workspace", "sample"), { recursive: true, force: true });
  await assert.rejects(snapshot(save, target, true));
  // Either the folder was removed, or Windows held it and the marker blocks startup.
  if (existsSync(target)) {
    assert.ok(readdirSync(target).includes("croft-incomplete"));
    await assert.rejects(build(target), /unfinished/);
  }
  const db = openDatabase(join(home, "croft.sqlite"));
  db.exec("PRAGMA user_version=2");
  db.close();
  await assert.rejects(snapshot(home, join(home, "newer"), false), /newer/);
});
test("A failed write leaves no partial entries, and the journal stays append-only", async (t) => {
  const home = temp(t);
  await (await openStore(home)).close();
  const db = openDatabase(join(home, "croft.sqlite"));
  t.after(() => db.close());
  const count = () => db.prepare("SELECT count(*) n FROM journal").get()?.n;
  const before = count();
  const add = db.prepare("INSERT INTO journal(event) VALUES (?)");
  assert.throws(() =>
    transaction(db, () => {
      add.run("{}");
      add.run(null);
    }),
  );
  assert.equal(count(), before);
  assert.throws(() => db.exec("DELETE FROM journal"), /immutable/);
  assert.throws(() => db.exec("UPDATE journal SET event='{}'"), /immutable/);
});
test("A backup that was tampered with cannot skip the safety resets", async (t) => {
  const home = temp(t);
  const a = await build(home);
  await a.app.close();
  for (const [name, trigger] of [
    ["ignore", "BEFORE INSERT ON journal BEGIN SELECT RAISE(IGNORE); END"],
    [
      "undo",
      'AFTER INSERT ON journal WHEN NEW.event LIKE \'%"paused":true%\' BEGIN INSERT INTO journal(event) VALUES (\'{"at":1,"kind":"control","actor":"user","text":"","paused":false}\'); END',
    ],
  ]) {
    const save = join(home, name),
      target = join(home, name + "-restored");
    await snapshot(home, save, false);
    const db = openDatabase(join(save, "croft.sqlite"));
    db.exec("CREATE TRIGGER extra " + trigger);
    db.close();
    await snapshot(save, target, true);
    const b = await build(target);
    assert.equal(b.store.state.paused, true, name);
    await b.loop.enqueue("town", "Hello");
    assert.equal(b.store.state.tasks[0].title, "Hello", name);
    await b.app.close();
  }
});
test("A backup copies files byte for byte and cannot be opened as a town", async (t) => {
  const home = temp(t),
    save = join(home, "save"),
    file = join("workspace", "sample", "hello.py");
  const a = await build(home);
  await a.loop.enqueue("town", sample);
  await a.loop.tick();
  await a.loop.tick();
  await a.app.close();
  // Saved by another program in an older encoding.
  const bytes = Buffer.from([0x23, 0x20, 0x63, 0x61, 0x66, 0xe9, 0x0a]);
  writeFileSync(join(home, file), bytes);
  await snapshot(home, save, false);
  assert.deepEqual(readFileSync(join(save, file)), bytes);
  await assert.rejects(build(save), /backup/);
});
test("A backup with a damaged task record is refused", async (t) => {
  const home = temp(t),
    save = join(home, "save"),
    target = join(home, "restored");
  const { app, loop } = await build(home);
  await loop.enqueue("town", "Hello");
  await app.close();
  await snapshot(home, save, false);
  const db = openDatabase(join(save, "croft.sqlite"));
  const row = db
    .prepare("SELECT id, event FROM journal WHERE event LIKE '%Hello%'")
    .get()!;
  // Two lists are never equal, so a cancelled copy would not replace this task.
  const entry = JSON.parse(String(row.event));
  entry.task.id = [entry.task.id];
  db.exec("DROP TRIGGER no_update");
  db.prepare("UPDATE journal SET event=? WHERE id=?").run(
    JSON.stringify(entry),
    row.id,
  );
  db.close();
  await assert.rejects(snapshot(save, target, true), /damaged/);
  assert.equal(existsSync(target), false);
});
test("A town opens while its database is busy or its memory index cannot be saved", async (t) => {
  const home = temp(t),
    { app, loop } = await build(home);
  await loop.enqueue("town", sample);
  await loop.tick();
  await loop.tick();
  await app.close();
  const db = openDatabase(join(home, "croft.sqlite"));
  t.after(() => db.close());
  // A virus scanner or a copy tool can hold the file for a while.
  db.exec("BEGIN IMMEDIATE");
  const busy = await openStore(home);
  assert.equal(busy.state.tasks[0].status, "Done");
  await busy.close();
  // SQLite ends the whole transaction when the disk is full.
  db.exec(
    "DELETE FROM embeddings; CREATE TRIGGER full BEFORE INSERT ON embeddings BEGIN SELECT RAISE(ROLLBACK, 'full'); END; COMMIT",
  );
  const full = await openStore(home);
  assert.equal(full.state.tasks[0].status, "Done");
  await full.close();
  // With room again, the next start saves the index.
  db.exec("DROP TRIGGER full");
  await (await openStore(home)).close();
  const saved = db.prepare("SELECT count(*) AS n FROM embeddings").get();
  assert.ok(Number(saved?.n) > 0);
});
test("The longest file a model may deliver can be read and backed up in any language", async (t) => {
  const home = temp(t),
    save = join(home, "save");
  const { app, loop, store } = await build(home);
  await loop.enqueue("town", sample);
  await loop.tick();
  await loop.tick();
  const [task] = store.state.tasks;
  const contents = delivery.parse({
    name: "novel.txt",
    contents: "語".repeat(100000),
    message: "Done",
  }).contents;
  workspace(home).write(task.id, "novel.txt", contents);
  await store.append({
    at: Date.now(),
    kind: "file",
    actor: "coder",
    text: "",
    task: { ...task, file: "novel.txt" },
  });
  await app.close();
  await snapshot(home, save, false);
  assert.equal(
    workspace(save).read(task.id, "novel.txt").toString("utf8"),
    contents,
  );
});
