import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { defaults, totals, sample } from "@croft/shared";
import {
  PlanError,
  rpcConnection,
  subscription,
  type Connection,
} from "../src/providers/codex";
import { file, route, setup, temp } from "./helpers";
type Turn = (next: (method: string, payload: unknown) => void) => void;
function fakePlan(turn?: Turn) {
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
          if (turn) {
            turn((method, payload) =>
              next(method, { threadId: "fixture", ...(payload as object) }),
            );
            return {};
          }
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
test("A ChatGPT refusal names the real reason and costs nothing unless work was done", async (t) => {
  const usage = {
    tokenUsage: { total: { inputTokens: 15, outputTokens: 9 } },
  };
  const secret = "The private request text";
  for (const [info, text, worked] of [
    ["usageLimitExceeded", /plan limit is reached/, false],
    ["modelNotFound", /does not include this model/, false],
    ["unauthorized", /sign-in has expired/, false],
    ["usageLimitExceeded", /plan limit is reached/, true],
    [
      { httpConnectionFailed: { httpStatusCode: 502 } },
      /Codex could not/,
      true,
    ],
  ] as const) {
    const { loop, post, store } = await setup(
      t,
      undefined,
      fakePlan((next) => {
        if (worked) next("thread/tokenUsage/updated", usage);
        next("turn/completed", {
          turn: {
            status: "failed",
            error: { message: secret, codexErrorInfo: info },
          },
        });
      }),
    );
    const config = defaults();
    config.models.mayor.provider = "codex";
    config.models.mayor.model = "available-plan-model";
    assert.equal((await post("settings", config)).statusCode, 200);
    await loop.enqueue("town", "Hi");
    await loop.tick();
    assert.match(store.state.tasks[0].result!, text);
    assert.ok(!JSON.stringify(store.state).includes(secret));
    assert.equal(totals(store.state.events, "town").tokens > 0, worked);
  }
});
test("A ChatGPT turn that never ends stops with its own message", async (t) => {
  const { replyMs } = await import("../src/providers");
  const plan = fakePlan(() => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const reply = plan.adapter.chat({
    system: "",
    user: "Hi",
    model: "available-plan-model",
    max: 100,
    signal: new AbortController().signal,
  });
  const outcome = assert.rejects(reply, /did not answer in time/);
  await new Promise((done) => setImmediate(done));
  t.mock.timers.tick(replyMs);
  await outcome;
});
test("A sign-in tool that ignores the request to stop is ended after five seconds", (t) => {
  const signals: string[] = [];
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    exitCode: null,
    killed: false,
    kill: (signal = "SIGTERM") => signals.push(signal) > 0,
  });
  const rpc = rpcConnection(
    child as unknown as Parameters<typeof rpcConnection>[0],
    () => new PlanError("Stopped"),
  );
  t.mock.timers.enable({ apis: ["setTimeout"] });
  rpc.stop();
  assert.deepEqual(signals, ["SIGTERM"]);
  t.mock.timers.tick(5000);
  assert.deepEqual(signals, ["SIGTERM", "SIGKILL"]);
});
test("Only the newest ChatGPT sign-in stays open, and a cancelled one never starts", async (t) => {
  const open = new Set<number>(),
    answers: (() => void)[] = [];
  let count = 0;
  const plan = subscription(temp(t), () => {
    const id = count++;
    open.add(id);
    let stop = () => {};
    const closed = new Promise<void>((done) => {
      stop = () => {
        open.delete(id);
        done();
      };
    });
    return {
      closed,
      stop,
      notify() {},
      listen() {},
      async call(method) {
        if (method !== "account/login/start") return {};
        await new Promise<void>((done) => answers.push(done));
        return { authUrl: "https://auth.openai.com/" + id };
      },
    };
  });
  t.after(() => plan.close());
  const asked = async (n: number) => {
    while (answers.length < n) await new Promise((r) => setTimeout(r, 1));
  };
  const older = assert.rejects(plan.start()),
    newer = plan.start();
  await asked(2);
  answers[1]();
  assert.match((await newer).url, /1$/);
  answers[0]();
  await older;
  assert.deepEqual([...open], [1]);
  const cancelled = assert.rejects(plan.start());
  await asked(3);
  plan.cancel();
  answers[2]();
  await cancelled;
  assert.equal(open.size, 0);
});
