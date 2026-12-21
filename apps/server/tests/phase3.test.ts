import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { defaults, type Task } from "@croft/shared";
import { fakeKey, file, openReply, route, setup } from "./helpers";
import { fakeNotion, pageId, plain, select, text, title, token } from "./fakes";

type Reply = (body: string) => Response | Promise<Response>;
const escalates = (body: string) => body.includes('"name":"escalate"');
const brief = "Use a plain filename in the task folder.";
const need = "Rotate the leaked deploy key";
const note = "Done, key rotated";
// Mayor routes to the coder; the coder's write fails until `ok` sees its fix.
const script =
  (killer: () => Response, ok: (body: string) => boolean): Reply =>
  (body) =>
    escalates(body)
      ? killer()
      : body.includes("route_request")
        ? openReply(route)
        : openReply(ok(body) ? file : { ...file, name: "../x.py" });
const needsHuman = () =>
  openReply({
    action: "needs_human",
    need,
    why: "Only the account owner can rotate keys.",
    message: "A human needs to rotate the key.",
  });

// Full app: Notion goes to the fake, every model call to the script.
async function town(t: TestContext, reply: Reply) {
  const fake = fakeNotion();
  const bodies: string[] = [];
  const ctx = await setup(t, async (url, init) => {
    if (String(url).startsWith("https://api.notion.com"))
      return fake.send(url, init);
    if (String(url).endsWith("/models")) return Response.json({ data: [] });
    bodies.push(String(init?.body));
    return reply(String(init?.body));
  });
  await ctx.post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  for (const id of ["mayor", "coder", "postmaster"] as const)
    config.models[id].provider = "openai";
  assert.equal((await ctx.post("settings", config)).statusCode, 200);
  const find = (id: string) => ctx.store.state.tasks.find((x) => x.id === id)!;
  const ask = async (text: string) =>
    (await ctx.post("messages", { channel: "town", text })).json().id as string;
  const ticks = async (n: number) => {
    for (let i = 0; i < n; i++) await ctx.loop.tick();
  };
  const connect = async () => {
    const res = await ctx.post("notion/connect", {
      token,
      target: `https://www.notion.so/${pageId}`,
      mode: "create",
    });
    assert.equal(res.json().connected, true);
    assert.equal(res.json().error, undefined);
  };
  const row = (id: string) =>
    [...fake.rows.values()].find(
      (r) => plain(r.properties["Croft ID"]) === id,
    )!;
  const status = (id: string) =>
    (row(id).properties.Status.select as { name: string }).name;
  return { ...ctx, fake, bodies, find, ask, ticks, connect, row, status };
}
const user = (body: string) =>
  JSON.parse(JSON.parse(body).messages.at(-1).content);
const waiting = (task: Task) => {
  assert.equal(task.status, "Needs Human");
  assert.equal(task.human?.need, need);
  assert.equal(task.human?.resumeOwner, "coder");
};

test("A blocked task is rerouted by the Task Killer and finishes", async (t) => {
  const ctx = await town(
    t,
    script(
      () =>
        openReply({
          action: "reroute",
          target: "coder",
          brief,
          message: "Trying a plain filename.",
        }),
      (body) => body.includes(brief),
    ),
  );
  const id = await ctx.ask("Write a hello world script");
  await ctx.ticks(2);
  let task = ctx.find(id);
  assert.equal(task.owner, "postmaster");
  assert.equal(task.triaged, true);
  assert.equal(task.status, "Todo");
  await ctx.ticks(1);
  task = ctx.find(id);
  assert.equal(task.owner, "coder");
  assert.equal(task.brief, brief);
  await ctx.ticks(1);
  task = ctx.find(id);
  assert.equal(task.status, "Done");
  assert.equal(task.file, "hello.py");
  assert.equal(ctx.bodies.length, 4);
});

test("A blocked task escalates to a human, is resolved in Notion, and resumes", async (t) => {
  const ctx = await town(
    t,
    script(needsHuman, (body) => body.includes(note)),
  );
  await ctx.connect();
  const id = await ctx.ask("Rotate the deploy key and update the script");
  await ctx.ticks(3);
  waiting(ctx.find(id));
  await ctx.post("notion/sync", {});
  const row = ctx.row(id);
  assert.equal(ctx.status(id), "Needs Human");
  assert.equal(row.properties["Needs Human"].checkbox, true);
  assert.ok(plain(row.properties["Human Action Required"]).includes(need));
  ctx.fake.edit(row.id, { "Human Note": text(note), Status: select("Done") });
  assert.equal((await ctx.post("notion/sync", {})).json().error, undefined);
  const task = ctx.find(id);
  assert.equal(task.status, "Todo");
  assert.equal(task.owner, "coder");
  assert.equal(task.human?.note, note);
  assert.deepEqual(task.observations?.at(-1), {
    action: "human",
    query: "note",
    data: note,
  });
  const before = ctx.bodies.length;
  await ctx.ticks(1);
  assert.equal(ctx.bodies.length, before + 1);
  assert.equal(user(ctx.bodies.at(-1)!).observations.at(-1).data, note);
  assert.equal(ctx.find(id).status, "Done");
  await ctx.post("notion/sync", {});
  assert.equal(ctx.status(id), "Done");
  assert.equal(ctx.row(id).properties["Needs Human"].checkbox, false);
});

test("Resolving from the Inbox works and stale resolves are refused", async (t) => {
  const ctx = await town(
    t,
    script(needsHuman, (body) => body.includes("Approved")),
  );
  const id = await ctx.ask("Rotate the deploy key and update the script");
  await ctx.ticks(3);
  waiting(ctx.find(id));
  const res = await ctx.post("human/resolve", {
    id,
    note: "Approved",
    dismiss: false,
  });
  assert.equal(res.statusCode, 200);
  assert.equal(ctx.find(id).status, "Todo");
  assert.equal(ctx.find(id).owner, "coder");
  const again = await ctx.post("human/resolve", {
    id,
    note: "Approved",
    dismiss: false,
  });
  assert.equal(again.statusCode, 409);
  assert.equal(again.json().error, "This task is no longer waiting for you.");
  await ctx.ticks(1);
  assert.equal(ctx.find(id).status, "Done");
  assert.equal(
    (await ctx.post("human/resolve", { id, dismiss: true })).statusCode,
    409,
  );
});

test("The Notion token never reaches state, the journal or status", async (t) => {
  const ctx = await town(
    t,
    script(needsHuman, () => true),
  );
  await ctx.connect();
  await ctx.ask("Write a hello world script");
  await ctx.ticks(2);
  await ctx.post("notion/sync", {});
  assert.ok(
    ctx.fake.log.some((r) => r.path === "/pages"),
    "rows were pushed with the token",
  );
  const state = (await ctx.app.inject({ url: "/api/state" })).body;
  const status = (await ctx.post("notion/status", {})).body;
  assert.ok(state.includes('"connected":true'));
  for (const raw of [state, JSON.stringify(ctx.store.state.events), status])
    assert.ok(!raw.includes(token));
});
test("Notion changes queue priority and assignee without overwriting active work", async (t) => {
  const ctx = await town(t, () => openReply(file));
  await ctx.connect();
  await ctx.post("notion/sync", {});
  const row = ctx.row("sample");
  ctx.fake.edit(row.id, {
    Title: title("Make a document"),
    Status: select("Todo"),
    Assignee: text("Primary Coder"),
    Priority: select("High"),
  });
  await ctx.post("notion/sync", {});
  const task = ctx.find("sample");
  assert.equal(task.priority, "High");
  assert.equal(task.owner, "coder");
  assert.equal(task.source, "notion");
  await ctx.ticks(1);
  assert.equal(ctx.find("sample").status, "Done");
  ctx.fake.edit(row.id, { Status: select("Todo") });
  await ctx.post("notion/sync", {});
  assert.equal(ctx.find("sample").status, "Done");
});
