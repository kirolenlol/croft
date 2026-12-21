import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Task } from "@croft/shared";
import { openStore, type Store } from "../src/store";
import { vault } from "../src/vault";
import { notion, notionId } from "../src/notion";
import {
  dashed,
  fakeNotion,
  pageId,
  plain,
  select,
  text,
  title,
  token,
} from "./fakes";

async function setup(
  t: TestContext,
  fake = fakeNotion(),
  timing = { debounceMs: 1000, intervalMs: 10 },
) {
  const home = mkdtempSync(
    join(resolve(process.env.CROFT_TEST_DIR || tmpdir()), "croft-notion-"),
  );
  const keys = vault(home, {});
  const resolved: { id: string; note: string }[] = [];
  const enqueued: string[] = [];
  const waits: number[] = [];
  let store: Store, sync: ReturnType<typeof notion>;
  async function open() {
    store = await openStore(home);
    sync = notion({
      store,
      keys,
      send: fake.send,
      enqueue: async (channel, title, opts) => {
        const id = "n" + enqueued.push(title);
        await store.append({
          kind: "task",
          actor: "user",
          at: Date.now(),
          text: "Task added",
          task: {
            id,
            title,
            channel,
            owner: "mayor",
            status: "Todo",
            steps: 0,
            source: opts.source,
          },
        });
        return id;
      },
      resolve: async (id, note) => {
        resolved.push({ id, note });
        const task = store.state.tasks.find((x) => x.id === id)!;
        await store.append({
          kind: "human",
          actor: "user",
          at: Date.now(),
          text: "Resolved",
          task: { ...task, status: "Todo", human: { ...task.human!, note } },
        });
      },
      ...timing,
      minGapMs: 0,
      delay: async (ms) => void waits.push(ms),
    });
    return { store, sync };
  }
  async function close() {
    sync.stop();
    await store.close();
  }
  t.after(close);
  await open();
  const task = (patch: Partial<Task>) =>
    store.append({
      kind: "task",
      actor: "user",
      at: Date.now(),
      text: "Task",
      task: {
        id: "t1",
        title: "Ship it",
        channel: "town",
        owner: "coder",
        status: "Todo",
        steps: 0,
        ...patch,
      },
    });
  return {
    fake,
    keys,
    home,
    resolved,
    enqueued,
    waits,
    task,
    close,
    open,
    get store() {
      return store;
    },
    get sync() {
      return sync;
    },
  };
}
const pages = (fake: ReturnType<typeof fakeNotion>) => [...fake.rows.values()];
const live = (fake: ReturnType<typeof fakeNotion>, id: string) =>
  pages(fake).filter(
    (r) => !r.in_trash && plain(r.properties["Croft ID"]) === id,
  );
const byCroft = (fake: ReturnType<typeof fakeNotion>, id: string) =>
  live(fake, id)[0];
const statusOf = (fake: ReturnType<typeof fakeNotion>, id: string) =>
  (byCroft(fake, id)!.properties.Status.select as { name: string }).name;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quiet = { debounceMs: 5, intervalMs: 60000 };
const need = { need: "Sign the contract", why: "Only the owner can sign" };

test("Notion ids parse from links and ignore view ids", () => {
  assert.equal(
    notionId(
      `https://www.notion.so/Town-${pageId}?v=ffffffffffffffffffffffffffffffff`,
    ),
    dashed(pageId),
  );
  assert.equal(notionId(dashed(pageId)), dashed(pageId));
  assert.equal(notionId("https://example.com/nothing"), undefined);
});

test("Create mode builds the board, journals ids only and pushes town tasks", async (t) => {
  const s = await setup(t);
  await s.task({ id: "dm", channel: "coder" });
  const status = await s.sync.connect({
    token,
    target: `https://www.notion.so/${pageId}`,
    mode: "create",
  });
  assert.equal(status.connected, true);
  assert.equal(status.error, undefined);
  const schema = [...s.fake.sources.values()][0];
  assert.deepEqual(Object.keys(schema).sort(), [
    "Assignee",
    "Created",
    "Created By",
    "Croft ID",
    "Human Action Required",
    "Human Note",
    "Needs Human",
    "Priority",
    "Result",
    "Status",
    "Title",
    "Updated",
  ]);
  assert.equal(schema.Status.type, "select");
  await s.sync.syncNow();
  const sync = s.store.state.events.filter(
    (e) => e.kind === "sync" && e.notion,
  );
  assert.equal(sync.length, 1);
  assert.deepEqual(Object.keys(sync[0].notion!).sort(), [
    "dataSourceId",
    "databaseId",
    "url",
  ]);
  assert.ok(byCroft(s.fake, "sample"), "seed town task pushed");
  assert.equal(byCroft(s.fake, "dm"), undefined, "private DMs stay private");
  const row = byCroft(s.fake, "sample")!;
  assert.equal(
    (row.properties.Status.select as { name: string }).name,
    "Backlog",
  );
  assert.equal(plain(row.properties["Created By"]), "town");
  const raw =
    JSON.stringify(s.store.state.events) + JSON.stringify(s.sync.status());
  assert.ok(!raw.includes(token));
  assert.ok(
    !readFileSync(join(s.home, "notion.enc"))
      .toString("latin1")
      .includes(token),
  );
  assert.equal(s.keys.secret("notion"), token);
  assert.ok(s.keys.containsSecret("leak " + token));
});

test("Connect errors are clear and never echo the token", async (t) => {
  const s = await setup(t);
  const other = "2429989fe8ac4effbc8f57f56486db54";
  const missing = await s.sync.connect({
    token,
    target: other,
    mode: "create",
  });
  assert.equal(missing.error, "Share the page with your integration");
  const bad = await s.sync.connect({
    token: "ntn_" + "Z".repeat(40),
    target: pageId,
    mode: "create",
  });
  assert.equal(bad.error, "Check the token");
  assert.ok(!JSON.stringify(bad).includes("ZZZZ"));
  assert.equal(s.store.state.notion.connected, false);
  assert.equal(s.keys.secret("notion"), "");
});

test("Link mode adds missing properties without touching user ones", async (t) => {
  const s = await setup(t);
  s.fake.dbs.set(dashed(pageId), {
    id: dashed(pageId),
    url: "https://www.notion.so/mine",
    source: "src-1",
  });
  s.fake.sources.set("src-1", {
    Task: { id: "title", type: "title" },
    Owner: { id: "own", type: "people" },
    Status: { id: "st", type: "select" },
  });
  const status = await s.sync.connect({
    token,
    target: dashed(pageId),
    mode: "link",
  });
  assert.equal(status.error, undefined);
  const patch = s.fake.log.find(
    (r) => r.method === "PATCH" && r.path === "/data_sources/src-1",
  )!;
  const added = Object.keys(patch.body.properties as object);
  assert.ok(added.includes("Croft ID") && added.includes("Human Note"));
  assert.ok(
    !added.includes("Title") &&
      !added.includes("Status") &&
      !added.includes("Owner"),
  );
  await s.sync.syncNow();
  const row = byCroft(s.fake, "sample")!;
  assert.equal(plain(row.properties.Task), "Write a hello-world Python script");
});

test("Pushes coalesce, skip unchanged fingerprints and the mapping survives a restart", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.sync.syncNow();
  const creates = () =>
    s.fake.log.filter((r) => r.method === "POST" && r.path === "/pages").length;
  const patches = () =>
    s.fake.log.filter(
      (r) => r.method === "PATCH" && r.path.startsWith("/pages/"),
    ).length;
  const before = creates();
  await Promise.all([
    s.task({ status: "Todo" }),
    s.task({ status: "In Progress" }),
    s.task({ status: "In Progress", result: "x".repeat(3000) }),
  ]);
  await s.sync.syncNow();
  assert.equal(creates(), before + 1);
  assert.equal(patches(), 0);
  assert.equal(plain(byCroft(s.fake, "t1")!.properties.Result).length, 2000);
  await s.task({ status: "In Progress", result: "x".repeat(3000), steps: 1 });
  await s.sync.syncNow();
  assert.equal(patches(), 0, "unchanged properties are not re-sent");
  await s.close();
  await s.open();
  s.sync.start();
  await s.task({ status: "Done" });
  await s.sync.syncNow();
  assert.equal(creates(), before + 1, "no duplicate page after restart");
  assert.equal(patches(), 1);
  assert.equal(
    (byCroft(s.fake, "t1")!.properties.Status.select as { name: string }).name,
    "Done",
  );
  assert.ok(
    s.fake.log
      .filter((r) => r.path.endsWith("/query"))
      .every((r) => r.query.getAll("filter_properties").length >= 4),
  );
});

test("A human resolves a Needs Human task from Notion; echoes do not resolve", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.task({ status: "Todo" });
  await s.sync.syncNow();
  await s.task({
    status: "Needs Human",
    human: {
      need: "Enter the 2FA code",
      why: "No agent has the phone",
      at: Date.now() - 60000,
    },
  });
  s.fake.fail.push({ status: 500 });
  await s.sync.syncNow();
  assert.equal(s.resolved.length, 0, "the stale Todo row is our own echo");
  const row = byCroft(s.fake, "t1")!;
  assert.equal(
    (row.properties.Status.select as { name: string }).name,
    "Needs Human",
    "failed push retried after the poll",
  );
  await s.sync.syncNow();
  assert.equal(s.resolved.length, 0);
  assert.ok(plain(row.properties["Human Action Required"]).includes("2FA"));
  assert.equal(row.properties["Needs Human"].checkbox, true);
  s.fake.edit(row.id, {
    "Human Note": text("  Code entered, account verified  "),
    Status: select("Done"),
  });
  await s.sync.syncNow();
  assert.deepEqual(s.resolved, [
    { id: "t1", note: "Code entered, account verified" },
  ]);
  await s.sync.syncNow();
  assert.equal(s.resolved.length, 1);
  assert.equal(statusOf(s.fake, "t1"), "Todo");
  // A second escalation starts with an empty note, so the old one is never reused.
  await sleep(2);
  await s.task({ status: "Needs Human", human: { ...need, at: Date.now() } });
  await s.sync.syncNow();
  assert.equal(plain(row.properties["Human Note"]), "");
  s.fake.edit(row.id, { Status: select("Done") });
  await s.sync.syncNow();
  assert.deepEqual(s.resolved.at(-1), { id: "t1", note: "" });
});

test("After a restart a lost Needs Human push is re-sent first, clearing the stale note, never resuming", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.task({ status: "Todo" });
  await s.sync.syncNow();
  const row = byCroft(s.fake, "t1")!;
  s.fake.edit(row.id, { "Human Note": text("Old note from another time") });
  await s.task({
    status: "Needs Human",
    human: { ...need, at: Date.now() - 1000 },
  });
  await s.close(); // Crash before the debounced push.
  await s.open();
  s.sync.start();
  await s.sync.syncNow();
  assert.equal(s.resolved.length, 0, "Croft's own Todo is not a human edit");
  assert.equal(statusOf(s.fake, "t1"), "Needs Human");
  assert.equal(plain(row.properties["Human Note"]), "");
  assert.ok(
    s.store.state.events.some(
      (e) =>
        e.text === "Notion row marked Needs Human" && e.link?.page === row.id,
    ),
  );
  await s.close();
  await s.open();
  s.sync.start();
  s.fake.edit(row.id, { "Human Note": text("Signed"), Status: select("Done") });
  await s.sync.syncNow();
  assert.deepEqual(
    s.resolved,
    [{ id: "t1", note: "Signed" }],
    "the marker survives a restart",
  );
});

test("A create whose response was lost is adopted by Croft ID, in session and across reconnect", async (t) => {
  const s = await setup(t, fakeNotion(), quiet);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.sync.syncNow();
  s.fake.fail.push({ status: 500, apply: true });
  await s.task({ status: "Todo" });
  await sleep(30);
  await s.task({ status: "In Progress" });
  await sleep(30);
  assert.equal(live(s.fake, "t1").length, 1);
  assert.equal(statusOf(s.fake, "t1"), "In Progress");
  assert.ok(
    s.fake.log.some(
      (r) =>
        (r.body.filter as { property?: string } | undefined)?.property ===
        "Croft ID",
    ),
  );
  s.fake.fail.push({ status: 500, apply: true });
  await s.task({ id: "t2", status: "Todo" });
  await sleep(30);
  await s.sync.disconnect(false);
  const db = [...s.fake.dbs.keys()][0];
  assert.equal(
    (await s.sync.connect({ target: db, mode: "link" })).error,
    undefined,
  );
  await s.sync.syncNow();
  assert.equal(live(s.fake, "t2").length, 1);
  assert.equal(live(s.fake, "t1").length, 1);
  assert.equal(live(s.fake, "sample").length, 1);
});

test("A page deleted in Notion is unlinked and recreated", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.task({ status: "Todo" });
  await s.sync.syncNow();
  const old = byCroft(s.fake, "t1")!.id;
  s.fake.trash(old);
  await s.task({ status: "Done" });
  const status = await s.sync.syncNow();
  assert.equal(status.error, undefined);
  assert.notEqual(byCroft(s.fake, "t1")!.id, old);
  assert.equal(statusOf(s.fake, "t1"), "Done");
  assert.ok(
    s.store.state.events.some(
      (e) => e.link?.task === "t1" && e.link.page === "",
    ),
  );
});

for (const dateOnly of [false, true])
  test(`A busy board still reaches new rows (${dateOnly ? "date fallback" : "datetime"} filter)`, async (t) => {
    const s = await setup(t);
    await s.sync.connect({ token, target: pageId, mode: "create" });
    await s.sync.syncNow();
    s.fake.opt.pageSize = 2;
    s.fake.opt.dateOnly = dateOnly;
    for (let i = 0; i < 30; i++)
      s.fake.edit(
        undefined,
        { Title: title("Old " + i), Status: select("Backlog") },
        Date.now() - 7200000 + i,
      );
    s.fake.edit(undefined, { Title: title("Fresh"), Status: select("Todo") });
    await s.sync.syncNow();
    if (dateOnly) await s.sync.syncNow();
    assert.deepEqual(s.enqueued, ["Fresh"]);
    assert.equal(s.sync.status().error, undefined);
  });

test("New Todo rows from Notion enqueue once and link; secrets are dropped", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.sync.syncNow();
  const id = s.fake.edit(undefined, {
    Title: title("  Draft the launch post  "),
    Status: select("Todo"),
  });
  s.fake.edit(undefined, {
    Title: title("Backlog idea"),
    Status: select("Backlog"),
  });
  s.fake.edit(undefined, {
    Title: title("Use sk-proj-abcdefghijklmnopqrstuvwxyz123"),
    Status: select("Todo"),
  });
  await s.sync.syncNow();
  await s.sync.syncNow();
  assert.deepEqual(s.enqueued, ["Draft the launch post"]);
  assert.equal(
    s.sync.status().error,
    "Skipped Notion text that looked like a secret",
  );
  assert.equal(plain(s.fake.rows.get(id)!.properties["Croft ID"]), "n1");
  assert.ok(
    s.store.state.events.some(
      (e) => e.link?.task === "n1" && e.link.page === id,
    ),
  );
  assert.equal(plain(s.fake.rows.get(id)!.properties["Created By"]), "notion");
});

test("429 with Retry-After is retried", async (t) => {
  const s = await setup(t);
  s.fake.fail.push({ status: 429, after: "2" });
  const status = await s.sync.connect({
    token,
    target: pageId,
    mode: "create",
  });
  assert.equal(status.connected, true);
  assert.ok(s.waits.includes(2000));
});

test("Rows past the per-poll cap wait for the next poll", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  await s.sync.syncNow();
  for (let i = 1; i <= 7; i++)
    s.fake.edit(undefined, {
      Title: title("Job " + i),
      Status: select("Todo"),
    });
  await s.sync.syncNow();
  assert.equal(s.enqueued.length, 5);
  await s.sync.syncNow();
  assert.deepEqual(
    s.enqueued,
    [1, 2, 3, 4, 5, 6, 7].map((i) => "Job " + i),
  );
});

test("Disconnect stops polling and forget removes the token", async (t) => {
  const s = await setup(t);
  await s.sync.connect({ token, target: pageId, mode: "create" });
  const queries = () =>
    s.fake.log.filter((r) => r.path.endsWith("/query")).length;
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(queries() > 0, "polls on its own timer");
  const status = await s.sync.disconnect(true);
  assert.equal(status.connected, false);
  const after = queries();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(queries(), after);
  assert.equal(s.keys.secret("notion"), "");
  assert.ok(
    s.store.state.events.some((e) => e.kind === "sync" && e.notion === null),
  );
  await s.task({ status: "Done" });
  assert.equal((await s.sync.syncNow()).error, "Notion is not connected");
});
