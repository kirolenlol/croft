import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { replyMs } from "./index";
import type { Adapter, Request, Emit, Tool } from "./index";
import type { Rates } from "@croft/shared";
import { runtimeRequire } from "../runtimes";

export class PlanError extends Error {
  constructor(
    message: string,
    readonly beforeTurn = false,
  ) {
    super(message);
  }
}
export type Connection = {
  call(method: string, params: object): Promise<unknown>;
  notify(method: string): void;
  listen(fn: (method: string, value: unknown) => void): void;
  closed: Promise<void>;
  stop(): void;
};
const failure = () =>
  new PlanError(
    "Codex could not complete the request. Check your ChatGPT connection, model and plan limits.",
  );
/** Codex names why a turn failed. Its own message is never shown, because it can quote the request. */
const refusals: Record<string, string> = {
  usageLimitExceeded:
    "Your ChatGPT plan limit is reached. Wait for it to reset or pick a lighter model.",
  rateLimitExceeded:
    "ChatGPT is limiting requests. Try again in a few minutes.",
  serverOverloaded:
    "This ChatGPT model is busy. Try again soon or pick another one.",
  modelNotFound:
    "Your ChatGPT plan does not include this model. Pick another one in Settings.",
  unauthorized:
    "Your ChatGPT sign-in has expired. Sign in again under Settings → Subscription.",
  contextWindowExceeded: "This request is too long for the ChatGPT model.",
};
// Resolve the native executable supplied by the pinned official npm package.
// Owning the process directly lets Pause stop it on Windows as well as POSIX.
function native() {
  const require = runtimeRequire("chatgpt");
  const local = createRequire(require.resolve("@openai/codex/package.json"));
  const pkg = local.resolve(
    "@openai/codex-" + process.platform + "-" + process.arch + "/package.json",
  );
  const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
  const suffix =
    process.platform === "win32"
      ? "pc-windows-msvc"
      : process.platform === "darwin"
        ? "apple-darwin"
        : "unknown-linux-musl";
  return join(
    dirname(pkg),
    "vendor",
    arch + "-" + suffix,
    "bin",
    process.platform === "win32" ? "codex.exe" : "codex",
  );
}
function launch(home: string): Connection {
  const cwd = join(home, "empty"),
    dir = join(home, "codex");
  for (const path of [cwd, dir])
    mkdirSync(path, { recursive: true, mode: 0o700 });
  const env: NodeJS.ProcessEnv = { CODEX_HOME: dir };
  for (const key of [
    "PATH",
    "HOME",
    "USERPROFILE",
    "LOCALAPPDATA",
    "APPDATA",
    "TEMP",
    "TMP",
    "SYSTEMROOT",
    "WINDIR",
    "LANG",
    "SSL_CERT_FILE",
  ])
    if (process.env[key]) env[key] = process.env[key];
  const args = [
    "app-server",
    "--listen",
    "stdio://",
    "-c",
    'forced_login_method="chatgpt"',
    "-c",
    'cli_auth_credentials_store="file"',
    "-c",
    'web_search="disabled"',
    "-c",
    "analytics.enabled=false",
  ];
  for (const feature of [
    "shell_tool",
    "apps",
    "plugins",
    "image_generation",
    "view_image",
    "multi_agent",
  ])
    args.push("--disable", feature);
  const child = spawn(native(), args, {
    cwd,
    windowsHide: true,
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  return rpcConnection(child, failure);
}
export function rpcConnection(
  child: import("node:child_process").ChildProcessByStdio<
    import("node:stream").Writable,
    import("node:stream").Readable,
    null
  >,
  failure: () => PlanError,
  acp = false,
): Connection {
  let seq = 0,
    handler: (method: string, value: unknown) => void = () => {};
  const pending = new Map<
    number,
    { ok: (v: unknown) => void; fail: (e: Error) => void }
  >();
  const send = (data: object) =>
    child.stdin.write(
      JSON.stringify(acp ? { jsonrpc: "2.0", ...data } : data) + "\n",
    );
  const stop = () => {
    child.stdin.end();
    child.kill();
    // macOS and Linux let a stuck process ignore that, and Pause waits for it to end.
    setTimeout(() => child.kill("SIGKILL"), 5000).unref();
  };
  child.stdin.on("error", () => child.kill());
  const closed = new Promise<void>((done) => {
    const exit = () => {
      for (const p of pending.values()) p.fail(failure());
      pending.clear();
      done();
    };
    child.once("error", exit);
    child.once("close", exit);
  });
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    try {
      const msg = z
        .object({
          id: z.union([z.number(), z.string()]).optional(),
          method: z.string().optional(),
          params: z.unknown().optional(),
          error: z.unknown().optional(),
          result: z.unknown().optional(),
        })
        .parse(JSON.parse(line));
      if (msg.method && msg.id !== undefined) {
        send({
          id: msg.id,
          error: {
            code: -32601,
            message: "Croft does not permit external tools",
          },
        });
      } else if (msg.method) handler(msg.method, msg.params);
      else if (typeof msg.id === "number") {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p?.fail(failure());
        else p?.ok(msg.result);
      }
    } catch {
      stop();
    }
  });
  return {
    closed,
    stop,
    notify(method) {
      send({ method });
    },
    listen(fn) {
      handler = fn;
    },
    call(method, params) {
      if (child.exitCode !== null || child.killed)
        return Promise.reject(failure());
      return new Promise((ok, fail) => {
        const id = ++seq;
        pending.set(id, { ok, fail });
        send({ method, id, params });
      });
    },
  };
}
const account = z.object({
  account: z
    .object({ type: z.string(), planType: z.string().optional() })
    .nullable(),
});
const page = z.object({
  data: z.array(
    z.object({ model: z.string(), isDefault: z.boolean().optional() }),
  ),
  nextCursor: z.string().nullish(),
});
export function subscription(home: string, spawnClient = launch) {
  let login: Connection | undefined;
  let attempt = 0;
  const running = new Set<Connection>();
  async function use<T>(
    work: (rpc: Connection) => Promise<T>,
    signal?: AbortSignal,
    ms = 20000,
  ) {
    signal?.throwIfAborted();
    let rpc: Connection;
    try {
      rpc = spawnClient(home);
    } catch (e) {
      if (e instanceof PlanError) throw e;
      throw new PlanError(
        "Install Croft with the optional Codex platform package on a supported computer.",
      );
    }
    running.add(rpc);
    const close = () => rpc.stop();
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      close();
    }, ms);
    signal?.addEventListener("abort", close, { once: true });
    try {
      return await Promise.race([
        rpc.closed.then(() => {
          throw late
            ? new PlanError(
                "ChatGPT did not answer in time. Try again or pick a faster model.",
              )
            : failure();
        }),
        (async () => {
          await rpc.call("initialize", {
            clientInfo: { name: "croft", title: "Croft", version: "0.2.0" },
            capabilities: { experimentalApi: true },
          });
          rpc.notify("initialized");
          return work(rpc);
        })(),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", close);
      if (login !== rpc) {
        running.delete(rpc);
        rpc.stop();
      }
    }
  }
  async function read(rpc: Connection) {
    const info = account.parse(
      await rpc.call("account/read", { refreshToken: false }),
    ).account;
    return info?.type === "chatgpt" ? info : null;
  }
  async function models(rpc: Connection) {
    const ids: string[] = [];
    const visited = new Set<string>();
    let cursor: string | null = null;
    do {
      const batch = page.parse(
        await rpc.call("model/list", {
          limit: 100,
          includeHidden: false,
          cursor,
        }),
      );
      for (const m of batch.data)
        if (m.isDefault) ids.unshift(m.model);
        else ids.push(m.model);
      cursor = batch.nextCursor ?? null;
      if (cursor && visited.has(cursor)) throw failure();
      if (cursor) visited.add(cursor);
    } while (cursor && ids.length < 500);
    return [...new Set(ids)];
  }
  async function status() {
    if (login)
      return { connected: false, plan: undefined, models: [], pending: true };
    return use(async (rpc) => {
      const info = await read(rpc);
      return {
        connected: !!info,
        plan: info?.planType,
        models: info ? await models(rpc) : [],
        pending: !!login,
      };
    });
  }
  async function start() {
    cancel();
    const mine = attempt;
    return use(async (rpc) => {
      const result = z
        .object({ authUrl: z.string().url() })
        .parse(await rpc.call("account/login/start", { type: "chatgpt" }));
      const url = new URL(result.authUrl);
      if (
        url.protocol !== "https:" ||
        !["auth.openai.com", "chatgpt.com", "auth.chatgpt.com"].includes(
          url.hostname,
        )
      )
        throw failure();
      // It may have been cancelled or replaced while ChatGPT answered.
      if (mine !== attempt) throw failure();
      login = rpc;
      const timeout = setTimeout(() => rpc.stop(), 300000);
      rpc.listen((method) => {
        if (method === "account/login/completed") rpc.stop();
      });
      void rpc.closed.then(() => {
        clearTimeout(timeout);
        running.delete(rpc);
        if (login === rpc) login = undefined;
      });
      return { url: url.href };
    });
  }
  function cancel() {
    attempt++;
    login?.stop();
    login = undefined;
  }
  async function logout() {
    cancel();
    await use((rpc) => rpc.call("account/logout", {}));
  }
  const run = (req: Request, emit?: Emit, tool?: Tool) =>
    use(
      async (rpc) => {
        if (!(await read(rpc)))
          throw new PlanError(
            "Sign in with ChatGPT under Settings → Subscription.",
            true,
          );
        const start = z.object({ thread: z.object({ id: z.string() }) }).parse(
          await rpc.call("thread/start", {
            ephemeral: true,
            environments: [],
            model: req.model,
            modelProvider: "openai",
            approvalPolicy: "never",
            sandbox: "read-only",
            baseInstructions:
              "Work only with the supplied text. Do not run commands, use tools or access files. " +
              req.system +
              (tool
                ? " Respond with one JSON object for " +
                  tool.name +
                  " conforming to " +
                  JSON.stringify(tool.schema)
                : ""),
          }),
        );
        const threadId = start.thread.id;
        let text = "",
          final = "",
          usage: Rates | null = null;
        const completed = new Promise<void>((resolve, reject) => {
          rpc.listen((method, payload) => {
            try {
              const p = z.record(z.string(), z.unknown()).parse(payload);
              if (p.threadId !== threadId) return;
              if (method === "item/started") {
                const item = z.object({ type: z.string() }).parse(p.item);
                if (
                  [
                    "commandExecution",
                    "fileChange",
                    "mcpToolCall",
                    "webSearch",
                    "dynamicToolCall",
                    "collabAgentToolCall",
                    "imageGeneration",
                  ].includes(item.type)
                )
                  throw failure();
              }
              if (
                method === "item/agentMessage/delta" &&
                typeof p.delta === "string"
              ) {
                text += p.delta;
                emit?.(p.delta);
                if (text.length > 100000) throw failure();
              }
              if (method === "item/completed") {
                const item = z
                  .object({ type: z.string(), text: z.string().optional() })
                  .parse(p.item);
                if (item.type === "agentMessage" && item.text)
                  final = item.text;
              }
              if (method === "thread/tokenUsage/updated") {
                const counts = z
                  .object({
                    total: z.object({
                      inputTokens: z.number().nonnegative(),
                      outputTokens: z.number().nonnegative(),
                    }),
                  })
                  .parse(p.tokenUsage).total;
                usage = {
                  input: counts.inputTokens,
                  output: counts.outputTokens,
                };
              }
              if (method === "turn/completed") {
                const turn = z
                  .object({
                    status: z.string(),
                    error: z.object({ codexErrorInfo: z.unknown() }).nullish(),
                  })
                  .parse(p.turn);
                if (turn.status !== "completed") {
                  const reason = refusals[String(turn.error?.codexErrorInfo)];
                  // Nothing ran, so the budget is not charged.
                  throw reason
                    ? new PlanError(reason, !text && !usage)
                    : failure();
                }
                resolve();
              }
            } catch (error) {
              reject(error instanceof PlanError ? error : failure());
            }
          });
        });
        await Promise.all([
          completed,
          rpc.call("turn/start", {
            threadId,
            input: [{ type: "text", text: req.user, text_elements: [] }],
          }),
        ]);
        return { text: final || text, usage };
      },
      req.signal,
      replyMs,
    );
  const adapter: Adapter = {
    chat: (req) => run(req),
    stream: (req, emit) => run(req, emit),
    toolCall: (req, tool) => run(req, undefined, tool),
    listModels: async () => (await status()).models,
    estimateCost: () => 0,
  };
  return {
    status,
    start,
    cancel,
    logout,
    adapter,
    close() {
      for (const rpc of running) rpc.stop();
    },
  };
}
export type Subscription = ReturnType<typeof subscription>;
