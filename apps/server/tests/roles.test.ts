import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaults,
  roster,
  type Agent,
  type State,
  type Task,
} from "@croft/shared";
import { randomUUID } from "node:crypto";
import { setup, fakeKey, openReply, route, file } from "./helpers";
import { recall } from "../src/memory";
import { delegate, instruction } from "../src/registry";
import { build } from "../src/app";
test("A cloned role can receive and delegate work across three providers, without cycles", async (t) => {
  const custom: Agent = `custom-${randomUUID()}`;
  const urls: string[] = [];
  const { post, loop, store, app, home } = await setup(t, async (url) => {
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "model" }] });
    urls.push(String(url));
    if (urls.length === 1) return openReply({ ...route, target: custom });
    if (urls.length === 2) return openReply({ ...route, target: "coder" });
    return openReply(file);
  });
  const config = defaults();
  assert.equal(roster(config.roles).length, 13);
  config.roles[custom] = { ...config.roles.researcher, title: "Bookkeeper" };
  config.limits[custom] = config.limits.researcher;
  config.models[custom] = {
    ...config.models.researcher,
    provider: "gemini",
    model: "available",
  };
  config.models.mayor.provider = "openai";
  config.models.coder.provider = "ollama";
  for (const provider of ["openai", "gemini"])
    await post("models", { provider, key: fakeKey });
  assert.equal((await post("settings", config)).statusCode, 200);
  await loop.enqueue("town", "Write a Python example");
  await loop.tick();
  assert.equal(store.state.tasks[0].owner, custom);
  assert.throws(() => delegate(store.state.tasks[0], store.state, "mayor"));
  await loop.tick();
  await loop.tick();
  assert.deepEqual(
    urls.map((u) => new URL(u).hostname),
    ["api.openai.com", "generativelanguage.googleapis.com", "127.0.0.1"],
  );
  assert.equal(store.state.tasks[0].status, "Done");
  assert.deepEqual(store.state.tasks[0].trail, ["mayor", custom]);
  assert.equal(
    store.state.events.findLast((e) => e.kind === "usage")?.usage?.usd,
    0,
  );
  await app.close();
  const reopened = await build(home);
  try {
    assert.equal(reopened.store.state.config.roles[custom].title, "Bookkeeper");
  } finally {
    await reopened.app.close();
  }
});
test("The Mayor hands over work to keep as a file, but only to a villager who can deliver it", () => {
  const task: Task = {
    id: "x",
    title: "Write a hello-world Python script",
    channel: "town",
    owner: "mayor",
    status: "Todo",
    steps: 0,
  };
  const ask = (...connected: Agent[]) => {
    const config = defaults();
    for (const id of connected) config.models[id].provider = "openai";
    const { system, tool } = instruction(task, { config } as State);
    return {
      system,
      assigns: JSON.stringify(tool?.schema).includes('"assign"'),
    };
  };
  const both = ask("mayor", "coder", "secondary");
  assert.match(both.system, /choose action assign with target coder\./);
  assert.match(both.system, /hand it over even when it is tiny/);
  assert.ok(both.assigns);
  assert.match(
    ask("mayor", "secondary").system,
    /assign with target secondary\./,
  );
  // The Banker can take questions, but has no way to deliver a file.
  const banker = ask("mayor", "banker");
  assert.ok(banker.assigns);
  assert.doesNotMatch(banker.system, /only download/);
  // Alone, the Mayor finishes the work instead of choosing a villager who is still on the demo.
  const alone = ask("mayor");
  assert.equal(alone.assigns, false);
  assert.match(alone.system, /if you can finish/);
});
test("Roles cannot impersonate a default role or grant the Banker file permissions", async (t) => {
  const { post } = await setup(t);
  const config = defaults();
  config.roles.banker.tools.push("write_file");
  assert.equal((await post("settings", config)).statusCode, 400);
  config.roles.banker.tools = [];
  config.roles.banker.title = "Mayor";
  assert.equal((await post("settings", config)).statusCode, 400);
  assert.equal(
    (
      await post("messages", {
        channel: "custom-" + randomUUID(),
        text: "hello",
      })
    ).statusCode,
    400,
  );
});
test("Archive recall respects role access and private channels", async (t) => {
  const { store } = await setup(t);
  const task: Task = {
    title: "guide to mushrooms",
    owner: "mayor",
    status: "Done",
    channel: "town",
    id: "a",
    steps: 1,
    result: "public",
  };
  await store.append(
    { actor: "mayor", task, kind: "message", text: "public", at: Date.now() },
    {
      actor: "mayor",
      task: { ...task, id: "b", channel: "mayor", result: "private" },
      kind: "message",
      text: "private",
      at: Date.now(),
    },
  );
  assert.deepEqual(
    recall(store.state, { ...task, id: "public query" }).map((r) => r.answer),
    ["public"],
  );
  const query: Task = { ...task, id: "query", owner: "researcher" };
  assert.deepEqual(
    recall(store.state, query).map((r) => r.answer),
    ["public"],
  );
  store.state.config.roles.researcher.tools = [];
  assert.deepEqual(recall(store.state, query), []);
});
