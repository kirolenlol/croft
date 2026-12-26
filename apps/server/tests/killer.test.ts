import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  defaults,
  maxSteps,
  type Agent,
  type Config,
  type Task,
} from "@croft/shared";
import { fakeKey, file, openReply, route, setup } from "./helpers";
import { instruction } from "../src/registry";

type Send = (url: string, body: string) => Response | Promise<Response>;
// Builds a town where the listed roles use OpenAI with a saved key.
async function town(t: Parameters<typeof setup>[0], send: Send, ids: Agent[]) {
  const bodies: string[] = [];
  const ctx = await setup(t, async (url, init) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [] });
    bodies.push(String(init?.body));
    return send(String(url), String(init?.body));
  });
  await ctx.post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  for (const id of ids) config.models[id].provider = "openai";
  assert.equal((await ctx.post("settings", config)).statusCode, 200);
  const find = (id: string) => ctx.store.state.tasks.find((x) => x.id === id)!;
  const failure = (id: string) =>
    ctx.store.state.events.findLast(
      (e) => e.kind === "error" && e.task?.id === id,
    )?.task?.blocked;
  // Writes settings directly so a role can keep a provider whose key is missing.
  const settings = (config: Config) =>
    ctx.store.append({
      at: Date.now(),
      kind: "settings",
      actor: "user",
      text: "",
      config,
    });
  return { ...ctx, bodies, find, failure, settings };
}
const escalates = (body: string) => body.includes('"name":"escalate"');
const fail = () => new Response("{}", { status: 429 });
const reroute = (target: Agent) =>
  openReply({
    action: "reroute",
    target,
    brief: "Use a plain filename in the task folder.",
    message: "Trying a different method.",
  });

test("Budget, Pause and restart stay Blocked with a reason", async (t) => {
  const ctx = await town(t, () => openReply(route), ["mayor", "postmaster"]);
  const config = defaults();
  config.models.mayor.provider = config.models.postmaster.provider = "openai";
  config.limits.town.dailyUsd = 0.000001;
  await ctx.post("settings", config);
  const id = await ctx.loop.enqueue("town", "Hi");
  await ctx.loop.tick();
  assert.equal(ctx.find(id).status, "Blocked");
  assert.equal(ctx.find(id).blocked, "budget");
  assert.equal(ctx.bodies.length, 0);
  await ctx.store.append({
    kind: "call",
    text: "{}",
    callId: "c",
    at: Date.now(),
    actor: "mayor",
    reservation: {
      input: 1,
      output: 1,
      usd: 0,
      provider: "openai",
      model: "m",
      estimated: true,
    },
    task: { ...ctx.find(id), status: "In Progress" },
  });
  await ctx.loop.recover();
  assert.equal(ctx.find(id).status, "Blocked");
  assert.equal(ctx.find(id).blocked, "restart");
  assert.equal((await ctx.post("retry", { id })).statusCode, 200);
  config.limits.town.dailyUsd = 4;
  await ctx.post("settings", config);
  await ctx.loop.tick();
  assert.equal(ctx.find(id).blocked, undefined);
});
test("Pause blocks with reason paused", async (t) => {
  let mark!: () => void;
  const started = new Promise<void>((r) => (mark = r));
  const ctx = await setup(t, async (url, init) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [] });
    mark();
    return new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener("abort", () => reject(Error("Stopped"))),
    );
  });
  await ctx.post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  config.models.mayor.provider = config.models.postmaster.provider = "openai";
  await ctx.post("settings", config);
  const id = await ctx.loop.enqueue("town", "Hi");
  const work = ctx.loop.tick();
  await started;
  await ctx.loop.pause(true);
  await work;
  const task = ctx.store.state.tasks.find((x) => x.id === id)!;
  assert.equal(task.status, "Blocked");
  assert.equal(task.blocked, "paused");
});
test("Missing keys and the step ceiling go straight to Needs Human without a call", async (t) => {
  const ctx = await town(t, () => openReply(route), ["postmaster"]);
  const config = defaults();
  config.models.postmaster.provider = "openai";
  config.models.mayor.provider = "anthropic";
  await ctx.settings(config);
  const id = await ctx.loop.enqueue("town", "Plan a picnic");
  await ctx.loop.tick();
  let task = ctx.find(id);
  assert.equal(task.status, "Needs Human");
  assert.equal(task.blocked, "key");
  assert.equal(
    task.human?.need,
    "Connect a provider key for Mayor in Settings",
  );
  assert.equal(task.human?.resumeOwner, "mayor");
  assert.ok(
    ctx.store.state.events.some((e) => e.kind === "human" && e.task?.id === id),
  );
  const steps: Task = { ...task, id: "steps", status: "Todo", steps: maxSteps };
  delete steps.human;
  delete steps.blocked;
  config.models.mayor.provider = "openai";
  await ctx.post("settings", config);
  await ctx.store.append({
    at: Date.now(),
    kind: "task",
    actor: "user",
    text: "",
    task: steps,
  });
  await ctx.loop.tick();
  task = ctx.find("steps");
  assert.equal(task.status, "Needs Human");
  assert.equal(task.blocked, "steps");
  assert.match(task.human!.need, /6-step limit/);
  assert.equal(ctx.bodies.length, 0);
  // Coder demo case is a key problem too.
  await ctx.store.append({
    at: Date.now(),
    kind: "task",
    actor: "user",
    text: "",
    task: {
      id: "demo",
      title: "Write a Rust CLI",
      channel: "town",
      owner: "coder",
      status: "Todo",
      steps: 0,
      brief: "x",
    },
  });
  await ctx.loop.tick();
  assert.equal(ctx.find("demo").blocked, "key");
  assert.equal(ctx.find("demo").status, "Needs Human");
  assert.match(ctx.find("demo").human!.need, /Primary Coder/);
  // Needs Human never ticks.
  const before = ctx.store.state.events.length;
  await ctx.loop.tick();
  assert.equal(ctx.store.state.events.length, before);
});
test("A provider failure is triaged once, then a second failure needs a human", async (t) => {
  const ctx = await town(t, fail, ["mayor", "postmaster"]);
  const id = await ctx.loop.enqueue("town", "Plan a picnic");
  await ctx.loop.tick();
  let task = ctx.find(id);
  assert.equal(ctx.failure(id), "provider");
  assert.equal(task.status, "Todo");
  assert.equal(task.owner, "postmaster");
  assert.equal(task.triaged, true);
  assert.equal(task.blocked, undefined);
  assert.deepEqual(task.trail, ["mayor"]);
  assert.match(
    task.brief!,
    /Mayor.*failed[\s\S]*rate limit[\s\S]*Plan a picnic/,
  );
  await ctx.loop.tick();
  task = ctx.find(id);
  assert.equal(task.status, "Needs Human");
  assert.equal(task.human?.resumeOwner, "mayor");
  assert.match(task.human!.why, /Task Killer/);
  assert.equal(ctx.bodies.length, 2);
  assert.ok(escalates(ctx.bodies[1]));
});
test("Without a Task Killer model a failure needs a human and is never Done", async (t) => {
  const ctx = await town(t, fail, ["mayor"]);
  const id = await ctx.loop.enqueue("town", "Plan a picnic");
  await ctx.loop.tick();
  assert.equal(ctx.find(id).status, "Needs Human");
  assert.match(ctx.find(id).human!.why, /no connected model/);
  const config = defaults();
  config.models.mayor.provider = "openai";
  config.models.postmaster.provider = "anthropic";
  await ctx.settings(config);
  const next = await ctx.loop.enqueue("town", "Plan a party");
  await ctx.loop.tick();
  await ctx.loop.tick();
  assert.equal(ctx.find(next).status, "Needs Human");
  assert.equal(ctx.bodies.length, 2);
});
test("The Task Killer reroutes a tool failure back to its owner once", async (t) => {
  let writes = 0;
  const ctx = await town(
    t,
    (_, body) =>
      escalates(body)
        ? reroute("coder")
        : body.includes("route_request")
          ? openReply(route)
          : openReply(writes++ ? file : { ...file, name: "../x.py" }),
    ["mayor", "coder", "postmaster"],
  );
  const id = await ctx.loop.enqueue("town", "Write a hello world script");
  await ctx.loop.tick();
  await ctx.loop.tick();
  assert.equal(ctx.failure(id), "tool");
  assert.equal(ctx.find(id).owner, "postmaster");
  await ctx.loop.tick();
  let task = ctx.find(id);
  assert.equal(task.owner, "coder");
  assert.equal(task.status, "Todo");
  assert.equal(task.brief, "Use a plain filename in the task folder.");
  assert.deepEqual(task.trail, ["mayor", "coder", "postmaster"]);
  assert.ok(
    ctx.store.state.events.some(
      (e) => e.kind === "task" && /rerouted/.test(e.text),
    ),
  );
  await ctx.loop.tick();
  task = ctx.find(id);
  assert.equal(task.status, "Done");
  assert.equal(task.file, "hello.py");
});
test("needs_human, resolve with a note, and secrets are rejected", async (t) => {
  const ctx = await town(
    t,
    (_, body) =>
      escalates(body)
        ? openReply({
            action: "needs_human",
            need: "Approve the OAuth consent screen for the calendar app",
            why: "Consent must be granted by the account owner.",
            message: "A human needs to approve access.",
          })
        : body.includes("Approved, go ahead")
          ? openReply(file)
          : openReply({ ...file, name: "../x.py" }),
    ["coder", "postmaster"],
  );
  const w = randomUUID();
  await assert.rejects(ctx.loop.resolve("missing", "", false));
  await ctx.store.append({
    at: Date.now(),
    kind: "task",
    actor: "user",
    text: "",
    task: {
      id: w,
      title: "Write a calendar sync script",
      channel: "town",
      owner: "coder",
      status: "Todo",
      steps: 0,
      brief: "x",
    },
  });
  await assert.rejects(ctx.loop.resolve(w, "", false));
  await ctx.loop.tick();
  await ctx.loop.tick();
  let task = ctx.find(w);
  assert.equal(task.status, "Needs Human");
  assert.equal(
    task.human?.need,
    "Approve the OAuth consent screen for the calendar app",
  );
  assert.equal(task.human?.resumeOwner, "coder");
  assert.equal(task.result, "A human needs to approve access.");
  await assert.rejects(
    ctx.loop.resolve(w, "key sk-proj-abcdefghijklmnopqrstuvwxyz", false),
  );
  await ctx.loop.resolve(w, "Approved, go ahead", false);
  task = ctx.find(w);
  assert.equal(task.status, "Todo");
  assert.equal(task.owner, "coder");
  assert.equal(task.triaged, true);
  assert.equal(task.human?.note, "Approved, go ahead");
  assert.ok(task.human?.resolvedAt);
  assert.deepEqual(task.observations?.at(-1), {
    action: "human",
    query: "note",
    data: "Approved, go ahead",
  });
  assert.ok(
    ctx.store.state.events.some(
      (e) => e.kind === "human" && e.actor === "user",
    ),
  );
  await ctx.loop.tick();
  assert.equal(ctx.find(w).status, "Done");
  assert.equal(ctx.find(w).file, "hello.py");
});
test("Resolve at the step ceiling creates a linked follow-up; dismiss closes", async (t) => {
  const ctx = await town(t, () => openReply(route), []);
  const base: Task = {
    id: "old",
    title: "Book a venue",
    channel: "town",
    owner: "postmaster",
    status: "Needs Human",
    steps: maxSteps,
    blocked: "steps",
    trail: ["mayor"],
    human: {
      need: "Call the venue",
      why: "Phone only",
      at: 1,
      resumeOwner: "mayor",
    },
  };
  await ctx.store.append(
    {
      at: Date.now(),
      kind: "human",
      actor: "postmaster",
      text: "",
      task: base,
    },
    {
      at: Date.now(),
      kind: "human",
      actor: "postmaster",
      text: "",
      task: { ...base, id: "gone" },
    },
  );
  await ctx.loop.resolve("old", "Booked for Friday", false);
  const old = ctx.find("old");
  assert.equal(old.status, "Done");
  assert.equal(old.result, "Resumed as follow-up");
  const next = ctx.store.state.tasks.find((x) => x.parent === "old")!;
  assert.equal(next.status, "Todo");
  assert.equal(next.owner, "mayor");
  assert.equal(next.steps, 0);
  assert.equal(next.title, "Book a venue");
  assert.equal(next.observations?.[0].data, "Booked for Friday");
  await ctx.loop.resolve("gone", "", true);
  assert.equal(ctx.find("gone").status, "Done");
  assert.equal(ctx.find("gone").result, "Dismissed by user");
  assert.ok(ctx.find("gone").human?.resolvedAt);
  await assert.rejects(ctx.loop.resolve("gone", "", true));
});
test("Only the Task Killer sees escalate; Notion requests are framed as untrusted", async (t) => {
  const ctx = await town(
    t,
    () => openReply({ action: "reply", message: "ok", brief: "" }),
    ["mayor"],
  );
  const { state } = ctx.store;
  const task: Task = {
    id: "x",
    title: "t",
    channel: "town",
    owner: "mayor",
    status: "Todo",
    steps: 0,
  };
  assert.notEqual(instruction(task, state).tool?.name, "escalate");
  const killer = instruction({ ...task, owner: "postmaster" }, state);
  assert.equal(killer.tool?.name, "escalate");
  assert.match(
    killer.system,
    /Never bypass CAPTCHAs, 2FA, identity checks or terms of service/,
  );
  assert.equal(
    instruction({ ...task, owner: "postmaster", channel: "postmaster" }, state)
      .tool,
    undefined,
  );
  const id = await ctx.loop.enqueue("town", "Notion card " + "y".repeat(800), {
    source: "notion",
  });
  assert.equal(ctx.find(id).source, "notion");
  await ctx.loop.tick();
  const user = JSON.parse(JSON.parse(ctx.bodies[0]).messages.at(-1).content);
  assert.match(user.request.source, /Notion board/);
  assert.equal(user.request.text.length, 500);
  assert.ok(!escalates(ctx.bodies[0]));
  assert.equal(ctx.find(id).status, "Done");
});
test("Inherited names cannot become owners and bad owners never halt the worker", async (t) => {
  const ctx = await town(
    t,
    (_, body) =>
      escalates(body)
        ? reroute("constructor" as Agent)
        : openReply({ ...file, name: "../x.py" }),
    ["coder", "postmaster"],
  );
  const w = randomUUID();
  await ctx.store.append({
    at: Date.now(),
    kind: "task",
    actor: "user",
    text: "",
    task: {
      id: w,
      title: "Write a tool",
      channel: "town",
      owner: "coder",
      status: "Todo",
      steps: 0,
      brief: "x",
    },
  });
  await ctx.loop.tick();
  await ctx.loop.tick();
  assert.equal(ctx.find(w).status, "Needs Human");
  assert.equal(ctx.find(w).human?.resumeOwner, "coder");
  await ctx.store.append({
    at: Date.now(),
    kind: "task",
    actor: "user",
    text: "",
    task: {
      id: "bad",
      title: "x",
      channel: "town",
      owner: "toString" as Agent,
      status: "Todo",
      steps: 0,
      brief: "x",
    },
  });
  await ctx.loop.tick();
  assert.equal(ctx.failure("bad"), "tool");
  assert.equal(ctx.find("bad").owner, "postmaster");
  await ctx.loop.tick();
  const bad = ctx.find("bad");
  assert.equal(bad.status, "Needs Human");
  assert.equal(bad.human?.resumeOwner, "mayor");
  const next = await ctx.loop.enqueue(
    "town",
    "Write a hello world Python script",
  );
  await ctx.loop.tick();
  assert.equal(ctx.find(next).steps, 1);
});
test("Direct-message failures are never handed to the Task Killer", async (t) => {
  const ctx = await town(t, fail, ["mayor", "postmaster"]);
  const id = await ctx.loop.enqueue("mayor", "Hello");
  await ctx.loop.tick();
  assert.equal(ctx.find(id).status, "Needs Human");
  assert.equal(ctx.find(id).owner, "mayor");
  assert.match(ctx.find(id).human!.why, /Direct-message/);
  assert.equal(ctx.bodies.length, 1);
});
test("A Task Killer without escalate is not handed work; old settings are migrated on replay", async (t) => {
  const ctx = await town(t, fail, ["mayor", "postmaster"]);
  const config = structuredClone(ctx.store.state.config);
  delete config.version;
  config.roles.postmaster.tools = ["delegate", "archive"];
  await ctx.settings(config);
  assert.deepEqual(ctx.store.state.config.roles.postmaster.tools, [
    "escalate",
    "archive",
  ]);
  assert.deepEqual(
    ctx.store.state.events.findLast((e) => e.config)?.config?.roles.postmaster
      .tools,
    ["delegate", "archive"],
  );
  config.roles.postmaster.tools = ["archive", "save_note"];
  await ctx.settings(config);
  assert.deepEqual(ctx.store.state.config.roles.postmaster.tools, [
    "escalate",
    "archive",
    "save_note",
  ]);
  config.version = 3;
  config.roles.postmaster.access = "write";
  await ctx.settings(config);
  assert.ok(
    !ctx.store.state.config.roles.postmaster.tools.includes("escalate"),
  );
  const id = await ctx.loop.enqueue("town", "Plan a picnic");
  await ctx.loop.tick();
  assert.equal(ctx.find(id).status, "Needs Human");
  assert.match(ctx.find(id).human!.why, /escalate permission/);
  assert.equal(ctx.bodies.length, 1);
});
test("Concurrent resolves create one follow-up; held tasks at the ceiling need a human", async (t) => {
  const ctx = await town(t, () => openReply(route), []);
  const base: Task = {
    id: "old",
    title: "Book a venue",
    channel: "town",
    owner: "mayor",
    status: "Needs Human",
    steps: maxSteps,
    human: { need: "Call", why: "Phone only", at: 1, resumeOwner: "mayor" },
  };
  await ctx.store.append({
    at: Date.now(),
    kind: "human",
    actor: "mayor",
    text: "",
    task: base,
  });
  const results = await Promise.allSettled([
    ctx.loop.resolve("old", "Booked", false),
    ctx.loop.resolve("old", "Booked", false),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [
    "fulfilled",
    "rejected",
  ]);
  assert.equal(
    ctx.store.state.tasks.filter((x) => x.parent === "old").length,
    1,
  );
  const stuck: Task = { ...base, id: "stuck", status: "In Progress" };
  delete stuck.human;
  await ctx.store.append({
    at: Date.now(),
    kind: "call",
    actor: "mayor",
    text: "{}",
    task: stuck,
  });
  await ctx.loop.recover();
  const task = ctx.find("stuck");
  assert.equal(task.status, "Needs Human");
  assert.equal(task.blocked, "restart");
  assert.match(task.human!.need, /6-step limit/);
});
test("A private chat with the Task Killer never moves to the Mayor", async (t) => {
  const ctx = await town(t, fail, ["mayor", "postmaster"]);
  const id = await ctx.loop.enqueue("postmaster", "Something private");
  await ctx.loop.tick();
  const task = ctx.find(id);
  assert.equal(task.status, "Needs Human");
  assert.equal(task.human?.resumeOwner, "postmaster");
  // Towns saved before this fix can still name the Mayor.
  await ctx.store.append({
    at: Date.now(),
    kind: "human",
    actor: "postmaster",
    text: "",
    task: { ...task, human: { ...task.human!, resumeOwner: "mayor" } },
  });
  await ctx.loop.resolve(id, "", false);
  assert.equal(ctx.find(id).owner, "postmaster");
});
