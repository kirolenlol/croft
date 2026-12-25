import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults } from "@croft/shared";
import { setup, openReply, fakeKey } from "./helpers";
const draft = {
  html: '<title>Travel</title><link href="style.css"><script src="script.js"></script>',
  css: "body{color:red}",
  js: "console.log(1)",
};
test("Website team corrects a broken draft and exposes only the QA-approved files", async (t) => {
  const replies = [
    {},
    {},
    { ...draft, js: "(" },
    { approved: true },
    draft,
    { approved: true },
  ];
  const { loop, app, store, post } = await setup(t, async (url) =>
    String(url).endsWith("/models")
      ? Response.json({ data: [] })
      : openReply({ message: "Review stage", ...replies.shift() }),
  );
  await post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  for (const model of Object.values(config.models)) {
    model.provider = "openai";
    model.model = "fixture";
  }
  await post("settings", config);
  const id = await loop.enqueue("town", "Build a website about travel");
  for (const role of [
    "mayor",
    "designer",
    "coder",
    "debugger",
    "coder",
    "qa",
  ]) {
    assert.equal(store.state.tasks[0].owner, role, store.state.tasks[0].result);
    await loop.tick();
  }
  const task = store.state.tasks[0];
  assert.equal(task.status, "Done", task.result);
  assert.equal(
    (await app.inject("/api/files/" + id + "?name=script.js")).body,
    draft.js,
  );
  assert.equal(
    (await app.inject("/api/files/" + id + "?name=other.js")).statusCode,
    404,
  );
});
test("One daily goal waits for idle and respects Pause", async (t) => {
  const { build } = await import("../src/app");
  const { temp } = await import("./helpers");
  const { app, loop, store } = await build(temp(t), {
    CROFT_DAILY_GOAL: "Write a hello-world Python script",
  });
  t.after(() => app.close());
  await loop.pause(true);
  await loop.tick();
  assert.equal(store.state.tasks.filter((t) => t.daily).length, 0);
  await loop.pause(false);
  for (let i = 0; i < 6; i++) await loop.tick();
  assert.equal(store.state.tasks.filter((t) => t.daily).length, 1);
});
test("Approved local website opens a draft and submits a preview without secrets in state", async (t) => {
  const { build } = await import("../src/app");
  const { temp } = await import("./helpers");
  const sha = "a".repeat(40);
  const replies = [
    { object: { sha } },
    { sha, tree: { sha } },
    { sha },
    { sha },
    {},
    { number: 9 },
    { url: "croft-site.vercel.app" },
  ];
  const inputs: unknown[] = [];
  const steps = [{}, {}, draft, { approved: true }, { approved: true }];
  const { loop, store, app } = await build(
    temp(t),
    {
      CROFT_GITHUB_TOKEN: "github-fixture",
      CROFT_VERCEL_TOKEN: "vercel-fixture",
      CROFT_GITHUB_REPO: "demo/site",
      CROFT_VERCEL_PROJECT: "prj_fixture",
      OPENAI_API_KEY: fakeKey,
    },
    async (url, init) => {
      if (String(url).includes("openai.com"))
        return openReply({ message: "Ready", ...steps.shift() });
      inputs.push(JSON.parse(String(init?.body ?? "null")));
      return Response.json(replies.shift());
    },
  );
  t.after(() => app.close());
  const config = defaults();
  for (const m of Object.values(config.models)) {
    m.provider = "openai";
    m.model = "test";
  }
  await app.inject({
    method: "POST",
    url: "/api/settings",
    headers: { "x-croft": "1" },
    payload: config,
  });
  await loop.enqueue("town", "/site --both Build a website");
  for (let i = 0; i < 5; i++) await loop.tick();
  assert.equal(inputs.length, 7, store.state.events.at(-1)?.text);
  assert.equal((inputs[5] as { draft: boolean }).draft, true);
  assert.ok(!JSON.stringify(store.state).includes("github-fixture"));
  await loop.enqueue("town", "/site --both Build a website", {
    source: "telegram",
  });
  assert.ok(!store.state.tasks[0].project);
});
test("A website build by API key fits the default limits, even with a long request and a second round", async (t) => {
  const site = {
    html: draft.html + "Plan a trip. ".repeat(160),
    css: ".card{color:red;margin:0}\n".repeat(75),
    js: 'console.log("planned trip");\n'.repeat(290),
  };
  const message = "One clear finding about the page. ".repeat(43);
  const replies: object[] = [
    {},
    {},
    { ...site, js: site.js + "(" },
    { approved: true },
    site,
    { approved: true },
  ];
  const { loop, store, post } = await setup(t, async (url, init) => {
    if (String(url).endsWith("/models")) return Response.json({ data: [] });
    const args = JSON.stringify({ message, ...replies.shift() });
    return Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: { tool_calls: [{ function: { arguments: args } }] },
        },
      ],
      // Four characters a token in, three out, plus hidden thinking.
      usage: {
        prompt_tokens: Math.ceil(String(init?.body).length / 4),
        completion_tokens: Math.ceil(args.length / 3) + 1500,
      },
    });
  });
  await post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  for (const model of Object.values(config.models)) {
    model.provider = "openai";
    model.model = "fixture";
  }
  await post("settings", config);
  await loop.enqueue(
    "town",
    "Build a website about travel. " + "It should help. ".repeat(150),
  );
  for (let i = 0; i < 6; i++) await loop.tick();
  assert.equal(
    store.state.tasks[0].status,
    "Done",
    store.state.tasks[0].result,
  );
});
