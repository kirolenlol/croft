import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { sample, rules } from "@croft/shared";
import { temp } from "./helpers";
import { build } from "../src/app";
import { snapshot } from "../src/backup";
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
  const { createClient } = await import("@libsql/client");
  const { pathToFileURL } = await import("node:url");
  const { openStore } = await import("../src/store");
  const home = temp(t);
  const db = createClient({
    url: pathToFileURL(join(home, "croft.sqlite")).href,
  });
  t.after(() => db.close());
  const store = await openStore(home);
  await store.close();
  assert.equal(Number((await db.execute("PRAGMA user_version")).rows[0][0]), 1);
  await db.execute("PRAGMA user_version=2");
  await assert.rejects(openStore(home), /newer Croft/);
});
test("A failed restore leaves no startable town behind, and newer schemas are refused", async (t) => {
  const { rmSync, readdirSync } = await import("node:fs");
  const { createClient } = await import("@libsql/client");
  const { pathToFileURL } = await import("node:url");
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
  const db = createClient({
    url: pathToFileURL(join(home, "croft.sqlite")).href,
  });
  await db.execute("PRAGMA user_version=2");
  db.close();
  await assert.rejects(snapshot(home, join(home, "newer"), false), /newer/);
});
