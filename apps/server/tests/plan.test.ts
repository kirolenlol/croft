import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, totals, sample } from "@croft/shared";
import { subscription, type Connection } from "../src/providers/codex";
import { file, route, setup, temp } from "./helpers";
function fakePlan() {
  let signedIn = true;
  let turns = 0;
  const spawn = (): Connection => {
    let close!: () => void;
    const closed = new Promise<void>((done) => {
      close = done;
    });
    let next: (method: string, payload: unknown) => void = () => {};
    return {
      closed,
      stop: close,
      notify() {},
      listen(fn) {
        next = fn;
      },
      async call(method, params) {
        if (method === "initialize") return {};
        if (method === "account/read")
          return {
            account: signedIn
              ? {
                  type: "chatgpt",
                  email: "private@test.invalid",
                  planType: "plus",
                }
              : { type: "apiKey" },
          };
        if (method === "account/logout") {
          signedIn = false;
          return {};
        }
        if (method === "model/list")
          return { data: [{ model: "available-plan-model", isDefault: true }] };
        if (method === "thread/start") {
          assert.deepEqual(
            (params as { environments: unknown }).environments,
            [],
          );
          assert.equal((params as { sandbox: string }).sandbox, "read-only");
          assert.equal(
            (params as { approvalPolicy: string }).approvalPolicy,
            "never",
          );
          return { thread: { id: "fixture" } };
        }
        if (method === "turn/start") {
          const threadId = "fixture",
            text = JSON.stringify(turns++ ? file : route);
          next("item/agentMessage/delta", { threadId, delta: text });
          next("thread/tokenUsage/updated", {
            threadId,
            tokenUsage: { total: { inputTokens: 15, outputTokens: 9 } },
          });
          next("turn/completed", { threadId, turn: { status: "completed" } });
          return {};
        }
        throw Error("Unexpected method " + method);
      },
    };
  };
  return subscription("", spawn);
}
test("Plan-only delivery uses no API, hides account details and never falls back on sign-out", async (t) => {
  let paid = 0;
  const { loop, post, store } = await setup(
    t,
    async () => {
      paid++;
      throw Error("Unexpected API spend");
    },
    fakePlan(),
  );
  const status = await post("plan/status", {});
  assert.deepEqual(status.json(), {
    connected: true,
    plan: "plus",
    pending: false,
    models: ["available-plan-model"],
  });
  const config = defaults();
  for (const id of ["mayor", "coder"] as const) {
    config.models[id].provider = "codex";
    config.models[id].model = "available-plan-model";
  }
  assert.equal((await post("settings", config)).statusCode, 200);
  await loop.enqueue("town", sample);
  await loop.tick();
  await loop.tick();
  assert.equal(store.state.tasks[0].file, "hello.py");
  assert.deepEqual(totals(store.state.events, "town"), { tokens: 48, usd: 0 });
  assert.equal((await post("plan/logout", {})).statusCode, 200);
  await loop.enqueue("town", "Another task");
  await loop.tick();
  // Phase 3: a provider failure with no Task Killer model goes to Needs Human.
  assert.equal(store.state.tasks[0].status, "Needs Human");
  assert.match(store.state.tasks[0].result!, /Sign in/);
  assert.equal(totals(store.state.events, "town").tokens, 48);
  assert.equal(paid, 0);
});
test("Bundled Codex starts isolated with no ambient account", async (t) => {
  const plan = subscription(temp(t));
  try {
    const info = await plan.status();
    assert.equal(info.connected, false);
    assert.deepEqual(info.models, []);
  } finally {
    plan.close();
  }
});
test("Plan login rejects redirects to untrusted hosts", async () => {
  const plan = subscription("", () => ({
    closed: new Promise<void>(() => {}),
    notify() {},
    listen() {},
    stop() {},
    async call() {
      return { authUrl: "https://example.org/login" };
    },
  }));
  await assert.rejects(plan.start());
});
