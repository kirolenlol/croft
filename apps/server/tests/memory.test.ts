import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, type Task } from "@croft/shared";
import { setup, fakeKey, openReply, route } from "./helpers";
import { recall } from "../src/memory";
import { build } from "../src/app";
import { registry } from "../src/registry";
import { workspace } from "../src/workspace";
test("Saved notes survive restart and never cross from a DM into public work", async (t) => {
  const { post, app, home } = await setup(t);
  for (const channel of ["town", "coder"])
    assert.equal(
      (
        await post("memory", {
          channel,
          text: "sunflower preference " + channel,
        })
      ).statusCode,
      200,
    );
  assert.equal(
    (await post("models", { provider: "minimax", key: fakeKey })).statusCode,
    400,
  );
  await app.close();
  const reopened = await build(home);
  try {
    const state = reopened.store.state;
    const query: Task = {
      channel: "town",
      title: "sunflower",
      id: "sample",
      steps: 0,
      owner: "coder",
      status: "Todo",
    };
    assert.deepEqual(
      recall(state, query).map((r) => r.answer),
      ["sunflower preference town"],
    );
    assert.equal(recall(state, { ...query, channel: "coder" }).length, 2);
    assert.equal(
      recall(state, { ...query, channel: "mayor", owner: "mayor" }).length,
      1,
    );
    state.config.roles.coder.access = "advice";
    assert.deepEqual(recall(state, query), []);
    assert.equal(JSON.stringify(state).includes("embedding"), false);
  } finally {
    await reopened.app.close();
  }
});
test("The registry blocks cycles and restricts tools by level and original file reference", async (t) => {
  let n = 0;
  const { loop, home, store, post } = await setup(t, async (url) =>
    String(url).endsWith("/models")
      ? Response.json({ data: [] })
      : openReply(
          n++ === 0
            ? { ...route, target: "debugger" }
            : {
                action: "archive",
                brief: "sunflower",
                message: "Checking records.",
              },
        ),
  );
  const config = defaults();
  await post("models", { provider: "openai", key: fakeKey });
  assert.equal(
    (await post("memory", { channel: "town", text: fakeKey })).statusCode,
    400,
  );
  config.models.mayor.provider = config.models.debugger.provider = "openai";
  await post("settings", config);
  await loop.enqueue("town", "Look up sunflower");
  await loop.tick();
  await loop.tick();
  await loop.tick();
  const task = store.state.tasks[0];
  assert.match(task.result ?? "", /Repeated tool/);
  const files = workspace(home),
    ctx = { state: store.state, task, files, sensitive: () => false };
  files.write("sample", "report.md", "Review me");
  store.state.tasks.push({
    ...task,
    id: "sample",
    status: "Done",
    file: "report.md",
  });
  assert.throws(() => registry.read_file.execute(ctx, "report.md"));
  const read = { ...ctx, task: { ...task, title: "Review report.md" } };
  assert.equal(
    registry.read_file.execute(read, "report.md").task.observations?.at(-1)
      ?.data,
    "Review me",
  );
  store.state.config.roles.debugger.access = "advice";
  assert.throws(() => registry.read_file.execute(read, "report.md"));
  assert.throws(() => registry.save_note.execute(read, "untrusted"));
});
test("Archivist can record a requested shared note through a validated handoff", async (t) => {
  let n = 0;
  const { loop, store, post } = await setup(t, async (url) =>
    String(url).endsWith("/models")
      ? Response.json({ data: [] })
      : openReply(
          n++ === 0
            ? { ...route, target: "archivist" }
            : { action: "save_note", brief: "Ochre cover", message: "Filed." },
        ),
  );
  const config = defaults();
  await post("models", { provider: "openai", key: fakeKey });
  config.models.mayor.provider = config.models.archivist.provider = "openai";
  await post("settings", config);
  await loop.enqueue("town", "Remember the ochre cover");
  await loop.tick();
  await loop.tick();
  assert.equal(
    store.state.events.findLast((e) => e.kind === "memory")?.text,
    "Ochre cover",
  );
  assert.equal(store.state.tasks[0].status, "Done");
});
