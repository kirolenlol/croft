import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { sample, rules } from "@croft/shared";
import { temp } from "./helpers";
import { build } from "../src/app";
import { snapshot } from "../src/backup";
import { openDatabase, schemaVersion, transaction } from "../src/database";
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
  const { openStore } = await import("../src/store");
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
  const { openStore } = await import("../src/store");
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
