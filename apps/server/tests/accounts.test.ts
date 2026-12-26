import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  defaults,
  totals,
  sample,
  providers,
  roster,
  needsKey,
  type Model,
} from "@croft/shared";
import { build } from "../src/app";
import { setup, temp, fakeKey, route, file } from "./helpers";
import { vault } from "../src/vault";
import { accountAdapter, type Account } from "../src/providers/accounts";
import { copilot } from "../src/providers/copilot";
import { qwenCode } from "../src/providers/qwenCode";
import type { Connection } from "../src/providers/codex";

test("OpenRouter browser sign-in uses S256, binds host and state, consumes each code once and keeps credentials out of events", async (t) => {
  let calls = 0,
    challenge: string | null = null;
  const { app, post, store, home } = await setup(t, async (url, init) => {
    assert.equal(String(url), "https://openrouter.ai/api/v1/auth/keys");
    const data = JSON.parse(String(init?.body));
    assert.equal(data.code, "fixture-code");
    assert.equal(data.code_challenge_method, "S256");
    assert.equal(
      createHash("sha256").update(data.code_verifier).digest("base64url"),
      challenge,
    );
    calls++;
    return Response.json({ key: fakeKey });
  });
  const info = await post("openrouter/start", {});
  const params = new URL(info.json().url).searchParams,
    callback = new URL(params.get("callback_url")!);
  challenge = params.get("code_challenge");
  const finish = (state: string, host = callback.host) =>
    app.inject({
      url: callback.pathname + "?code=fixture-code&state=" + state,
      headers: { host, "sec-fetch-site": "cross-site" },
    });
  const state = params.get("state")!;
  assert.equal((await finish("bad")).statusCode, 400);
  assert.equal((await finish(state, "localhost:8064")).statusCode, 400);
  assert.equal((await finish(state)).statusCode, 200);
  assert.equal((await finish(state)).statusCode, 400);
  assert.equal(calls, 1);
  assert.equal(JSON.stringify(store.state).includes(fakeKey), false);
  assert.equal(vault(home, {}).get("openrouter"), fakeKey);
  await post("openrouter/logout", {});
  assert.equal(vault(home, {}).get("openrouter"), "");
});
test("Copilot Claude hands off to Qwen Code with plan accounting and no paid fallback", async (t) => {
  const home = temp(t),
    calls: string[] = [];
  function account(id: string): Account {
    let connected = true;
    const list = async () => (connected ? [id] : []);
    return {
      adapter: accountAdapter(list, async (req, _emit, tool) => {
        if (!connected) throw new Error("disconnected");
        assert.equal(req.model, id);
        calls.push(id);
        return {
          text: JSON.stringify(tool?.name === "route_request" ? route : file),
          usage: { input: 15, output: 5 },
        };
      }),
      status: async () => ({ connected, models: await list(), pending: false }),
      start: async () => ({ url: "" }),
      cancel() {},
      close() {},
      logout: async () => {
        connected = false;
      },
    };
  }
  const accounts = {
    copilot: account("claude-fixture"),
    qwenCode: account("qwen-fixture"),
  };
  let paid = 0;
  const { app, loop, store } = await build(
    home,
    { OPENAI_API_KEY: fakeKey },
    async () => {
      paid++;
      throw Error();
    },
    undefined,
    accounts,
  );
  t.after(() => app.close());
  const cfg = defaults();
  const post = (path: string, payload: object) =>
    app.inject({
      method: "POST",
      url: "/api/" + path,
      headers: { "x-croft": "1" },
      payload,
    });
  cfg.models.mayor.provider = "copilot";
  cfg.models.coder.provider = "qwenCode";
  assert.equal((await post("settings", cfg)).statusCode, 400);
  cfg.models.mayor.model = (await post("copilot/status", {})).json().models[0];
  cfg.models.coder.model = (await post("qwenCode/status", {})).json().models[0];
  assert.equal((await post("settings", cfg)).statusCode, 200);
  await loop.enqueue("town", sample);
  await loop.tick();
  await loop.tick();
  assert.deepEqual(calls, ["claude-fixture", "qwen-fixture"]);
  assert.equal(store.state.tasks[0].status, "Done");
  assert.deepEqual(totals(store.state.events, "town"), { tokens: 40, usd: 0 });
  await post("copilot/logout", {});
  await loop.enqueue("town", sample);
  await loop.tick();
  // Phase 3: a provider failure with no Task Killer model goes to Needs Human.
  assert.equal(store.state.tasks[0].status as string, "Needs Human");
  assert.equal(paid, 0);
});
test("Copilot sign-in uses secure storage, keeps one account, explains a refusal and stays locked down", async (t) => {
  const home = temp(t),
    runtimes = temp(t),
    sdk = join(runtimes, "node_modules", "@microsoft", "copilot-sdk"),
    before = process.env.CROFT_RUNTIMES;
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(runtimes, "package.json"), "{}");
  writeFileSync(
    join(sdk, "package.json"),
    JSON.stringify({ type: "module", exports: "./index.js" }),
  );
  writeFileSync(
    join(sdk, "index.js"),
    "export const CopilotClient = globalThis.croftFakeCopilot;",
  );
  const account = (login: string) => ({
    accountId: login,
    login,
    supportsInference: true,
  });
  let saved: ReturnType<typeof account>[] = [],
    end: object = {},
    waitForCode: Promise<void> | undefined,
    waitForList: Promise<void> | undefined;
  const modes: string[] = [],
    sessions: object[] = [],
    updates: object[] = [];
  const scope = globalThis as { croftFakeCopilot?: unknown };
  scope.croftFakeCopilot = class {
    constructor(options: { mode: string }) {
      modes.push(options.mode);
    }
    async start() {}
    async forceStop() {}
    // Like the real runtime, a new process picks the account saved first.
    async getAuthStatus() {
      return {
        isAuthenticated: !!saved.length,
        login: saved[0]?.login,
        authType: "user",
      };
    }
    async listModels() {
      return [{ id: "fixture-model" }];
    }
    async createSession(config: object) {
      sessions.push(config);
      return {
        rpc: { options: { update: async (o: object) => updates.push(o) } },
        on() {},
        sendAndWait: async () => ({ data: { content: "HELLO" } }),
      };
    }
    rpc = {
      account: {
        list: async () => {
          await waitForList;
          return [...saved];
        },
        logout: async ({ accountId }: { accountId: string }) => {
          saved = saved.filter((a) => a.accountId !== accountId);
        },
        authenticate: {
          steps: 0,
          begin: async () => ({ flowId: "flow" }),
          async advance() {
            if (!this.steps++) {
              await waitForCode;
              return {
                kind: "device-code",
                userCode: "TEST-1234",
                verificationUri: "https://github.com/login/device",
              };
            }
            if ("account" in end) saved.push(end.account as (typeof saved)[0]);
            return end;
          },
        },
      },
    };
  };
  process.env.CROFT_RUNTIMES = runtimes;
  const town = copilot(home);
  t.after(() => {
    town.close();
    delete scope.croftFakeCopilot;
    if (before === undefined) delete process.env.CROFT_RUNTIMES;
    else process.env.CROFT_RUNTIMES = before;
  });
  async function signIn(result: object) {
    end = result;
    assert.equal((await town.start()).code, "TEST-1234");
    for (;;) {
      const status = await town.status();
      if (!status.pending) return status;
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  await assert.rejects(
    signIn({ kind: "plaintext-consent-required" }),
    /no secure place to keep it/,
  );
  await assert.rejects(
    signIn({ kind: "failed", reason: "tenant-denied", message: "raw" }),
    /organization does not allow/,
  );
  await assert.rejects(
    signIn({ kind: "failed", reason: "other", message: "raw" }),
    /expired, was declined/,
  );
  for (const login of ["first", "second"]) {
    const status = await signIn({ kind: "completed", account: account(login) });
    assert.deepEqual(status.models, ["fixture-model"]);
    assert.deepEqual(saved, [account(login)]);
  }
  // Two tabs can ask for a code at the same moment. Only the newest one counts.
  end = { kind: "completed", account: account("third") };
  const [older, newer] = await Promise.allSettled([town.start(), town.start()]);
  assert.equal(older.status, "rejected");
  assert.equal(newer.status, "fulfilled");
  while ((await town.status()).pending)
    await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(saved, [account("third")]);
  const soon = () => new Promise((r) => setTimeout(r, 20));
  let release = () => {};
  // A replaced sign-in gets its code late. It must not wait for GitHub again.
  waitForCode = new Promise((done) => (release = done));
  const late = assert.rejects(town.start(), /Could not sign in/);
  await soon();
  waitForCode = undefined;
  await signIn({ kind: "completed", account: account("fourth") });
  await late;
  release();
  await soon();
  assert.equal((await town.status()).pending, false);
  // Cancelled while the older accounts are being removed.
  waitForList = new Promise((done) => (release = done));
  end = { kind: "completed", account: account("fifth") };
  await town.start();
  await soon();
  town.cancel();
  waitForList = undefined;
  release();
  await soon();
  assert.equal((await town.status()).connected, false);
  await signIn({ kind: "completed", account: account("third") });
  await town.adapter.chat({
    model: "fixture-model",
    system: "s",
    user: "u",
    max: 10,
    signal: AbortSignal.timeout(5000),
  } as Parameters<typeof town.adapter.chat>[0]);
  // "empty" mode turns off the system credential store, so nothing could be saved.
  assert.deepEqual([...new Set(modes)], ["coding-agent"]);
  const { permissions } = sessions[0] as {
    permissions: { onRequest(): Promise<{ kind: string }> };
  };
  assert.equal((await permissions.onRequest()).kind, "denied-by-rules");
  const session = JSON.parse(JSON.stringify(sessions[0]));
  assert.deepEqual(session.tools.availableTools, []);
  for (const off of [
    session.enableConfigDiscovery,
    session.github.telemetryEnabled,
    session.hooks.enableHostHooks,
    session.hooks.enableRepositoryHooks,
    session.git.enableHostGitOperations,
    session.skills.enabled,
    session.state.memory.enabled,
    session.state.enableCrossSessionStore,
    session.experiments.enableExperimentalMode,
  ])
    assert.equal(off, false);
  assert.deepEqual(session.systemMessage.sections, {
    environment_context: { action: "remove" },
  });
  assert.deepEqual(updates, [{ plugins: { installed: [] } }]);
  await town.logout();
  assert.deepEqual(saved, []);
  assert.equal((await town.status()).connected, false);
});
test("Qwen ACP restricts model selection to OAuth sessions and streams the reply", async (t) => {
  const home = temp(t),
    dir = join(home, "qwen", ".qwen");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "oauth_creds.json"), "{}");
  let prompted = false;
  const account = qwenCode(home, (): Connection => {
    let update: (name: string, data: unknown) => void = () => {};
    return {
      listen(handler) {
        update = handler;
      },
      notify() {},
      closed: Promise.resolve(),
      stop() {},
      async call(method) {
        if (method === "initialize") return {};
        if (method === "session/new")
          return {
            sessionId: "1",
            models: {
              currentModelId: "plan",
              availableModels: [
                { modelId: "plan", _meta: { authType: "qwen-oauth" } },
                { modelId: "api", _meta: { authType: "openai" } },
              ],
            },
          };
        assert.equal(method, "session/prompt");
        prompted = true;
        update("session/update", {
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "Hello" },
          },
        });
        return {
          stopReason: "end_turn",
          usage: { inputTokens: 3, outputTokens: 1 },
        };
      },
    };
  });
  assert.deepEqual((await account.status()).models, ["plan"]);
  const r = {
    model: "api",
    system: "",
    user: "Hi",
    max: 500,
    signal: new AbortController().signal,
  };
  await assert.rejects(account.adapter.chat(r));
  assert.equal(prompted, false);
  let seen = "";
  const reply = await account.adapter.stream(
    { ...r, model: "plan" },
    (s) => (seen += s),
  );
  assert.equal(seen, "Hello");
  assert.deepEqual(reply.usage, { input: 3, output: 1 });
  await account.logout();
  assert.equal((await account.status()).connected, false);
});
test("Each of the 13 default roles can use a distinct connection", async (t) => {
  const home = temp(t),
    cfg = defaults(),
    ids = roster(cfg.roles);
  const sources: Model["provider"][] = [...providers];
  assert.ok(ids.length <= sources.length);
  const env: NodeJS.ProcessEnv = {
    CROFT_COMPATIBLE_URL: "https://fixture.test/v1",
  };
  for (const provider of providers)
    if (needsKey(provider)) env[provider.toUpperCase() + "_API_KEY"] = fakeKey;
  function account(): Account {
    return {
      start: async () => ({ url: "" }),
      cancel() {},
      close() {},
      logout: async () => {},
      status: async () => ({
        connected: true,
        pending: false,
        models: ["plan"],
      }),
      adapter: accountAdapter(
        async () => ["plan"],
        async () => ({ text: "hi", usage: { input: 1, output: 1 } }),
      ),
    };
  }
  const { app, store, loop } = await build(
    home,
    env,
    async (url) => {
      const chunks = String(url).includes("anthropic")
        ? [
            { type: "content_block_delta", delta: { text: "hi" } },
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { input_tokens: 1, output_tokens: 1 },
            },
          ]
        : [
            {
              choices: [{ delta: { content: "hi" }, finish_reason: "stop" }],
              usage: { prompt_tokens: 1, completion_tokens: 1 },
            },
          ];
      return new Response(
        chunks.map((v) => "data: " + JSON.stringify(v) + "\n\n").join(""),
      );
    },
    undefined,
    { copilot: account(), qwenCode: account() },
  );
  t.after(() => app.close());
  ids.forEach((id, i) => {
    cfg.models[id].provider = sources[i];
    cfg.models[id].model = "plan";
  });
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/settings",
        headers: { "x-croft": "1" },
        payload: cfg,
      })
    ).statusCode,
    200,
  );
  for (const id of ids) {
    await loop.enqueue(id, "Hi");
    await loop.tick();
    assert.equal(store.state.tasks[0].status, "Done", id);
  }
  assert.deepEqual(
    store.state.events.flatMap((e) => (e.usage ? [e.usage.provider] : [])),
    sources.slice(0, ids.length),
  );
});
test("A catalog echoing the new provider key cannot expose or save that key", async (t) => {
  const { post, home, store } = await setup(t, async () =>
    Response.json({ data: [{ id: "echo-" + fakeKey }] }),
  );
  const result = await post("models", { provider: "openai", key: fakeKey });
  assert.ok(result.statusCode >= 400);
  assert.ok(!result.body.includes(fakeKey));
  assert.ok(!JSON.stringify(store.state).includes(fakeKey));
  assert.equal(vault(home, {}).get("openai"), "");
});
test("The secret filter covers the key that opens the vault", (t) => {
  const master = randomBytes(32);
  for (const typed of [
    master.toString("base64"),
    master.toString("base64url"),
  ]) {
    const keys = vault(temp(t), { CROFT_MASTER_KEY: typed });
    assert.ok(keys.containsSecret("Save this: " + typed));
  }
  // Typed in one form and shared in another.
  const padded = Buffer.alloc(32, 255).toString("base64url") + "=";
  assert.ok(
    vault(temp(t), { CROFT_MASTER_KEY: padded }).containsSecret(
      "Save this: " + padded.slice(0, -1),
    ),
  );
  const home = temp(t),
    keys = vault(home, {}),
    own = readFileSync(join(home, "master.key")).toString("base64");
  assert.ok(keys.containsSecret("Save this: " + own));
  assert.equal(keys.containsSecret("Save this: my shopping list"), false);
});
test("The secret filter still covers a key from .env after another one was saved", (t) => {
  const keys = vault(temp(t), {
    GEMINI_API_KEY: "example-first-model-key",
    TELEGRAM_BOT_TOKEN: "example-first-bot-token",
  });
  keys.set("gemini", "example-second-model-key");
  keys.setSecret("telegram", "example-second-bot-token");
  assert.equal(keys.get("gemini"), "example-second-model-key");
  for (const key of ["first-model-key", "second-model-key"])
    assert.ok(keys.containsSecret("Save example-" + key));
  for (const token of ["first-bot-token", "second-bot-token"])
    assert.ok(keys.containsSecret("Save example-" + token));
});
