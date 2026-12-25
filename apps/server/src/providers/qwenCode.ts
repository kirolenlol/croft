import { spawn } from "node:child_process";
import { runtimeRequire } from "../runtimes";
import { existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { z } from "zod";
import {
  accountAdapter,
  environment,
  prompt,
  unavailable,
  type Account,
} from "./accounts";
import { rpcConnection, PlanError, type Connection } from "./codex";
import { replyMs } from "./index";

const failure = () =>
  new PlanError(
    "Qwen Code failed. Check your Plus or Pro sign-in, model access and quota.",
  );
const session = z.object({
  sessionId: z.string(),
  models: z.object({
    currentModelId: z.string(),
    availableModels: z.array(
      z.object({
        modelId: z.string(),
        _meta: z.object({ authType: z.string().optional() }).optional(),
      }),
    ),
  }),
});
export function qwenLaunch(home: string) {
  const { env, cwd, root } = environment(home, "qwen");
  env.QWEN_HOME = join(root, ".qwen");
  env.QWEN_CODE_NO_RELAUNCH = "1";
  env.QWEN_CODE_DISABLE_CRON = "1";
  const cli = join(
    dirname(runtimeRequire("qwen").resolve("@qwen-code/qwen-code")),
    "cli-entry.js",
  );
  return rpcConnection(
    spawn(
      process.execPath,
      [
        cli,
        "--acp",
        "--safe-mode",
        "--max-tool-calls",
        "0",
        "--max-session-turns",
        "1",
        "--core-tools",
        "croft_no_tools",
      ],
      { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
    ),
    failure,
    true,
  );
}
export const initialize = (rpc: Connection) =>
  rpc.call("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo: { name: "Croft", version: "1" },
  });
export function qwenCode(home: string, launch = qwenLaunch): Account {
  const dir = join(home, "qwen"),
    creds = join(dir, ".qwen", "oauth_creds.json");
  let login: Connection | undefined,
    failed = false;
  const clients = new Set<Connection>();
  async function connect<T>(
    fn: (rpc: Connection) => Promise<T>,
    signal?: AbortSignal,
    timeout = 25000,
  ) {
    let rpc: Connection;
    try {
      rpc = launch(home);
    } catch (e) {
      if (e instanceof PlanError) throw e;
      throw new PlanError(
        "Install Qwen Code with pnpm install on a supported computer.",
        true,
      );
    }
    clients.add(rpc);
    const stop = () => rpc.stop();
    const timer = setTimeout(stop, timeout);
    signal?.addEventListener("abort", stop, { once: true });
    try {
      signal?.throwIfAborted();
      await initialize(rpc);
      return await fn(rpc);
    } catch (e) {
      throw e instanceof PlanError ? e : failure();
    } finally {
      clearTimeout(timer);
      clients.delete(rpc);
      signal?.removeEventListener("abort", stop);
      stop();
    }
  }
  async function open(rpc: Connection) {
    const info = session.parse(
      await rpc.call("session/new", {
        cwd: join(dir, "empty"),
        mcpServers: [],
      }),
    );
    const models = info.models.availableModels
      .filter((m) => m._meta?.authType === "qwen-oauth")
      .map((m) => m.modelId);
    return {
      models,
      sessionId: info.sessionId,
      current: info.models.currentModelId,
    };
  }
  const list = async () =>
    existsSync(creds) ? connect(async (rpc) => (await open(rpc)).models) : [];
  function cancel() {
    login?.stop();
    login = undefined;
    failed = false;
  }
  return {
    async status() {
      if (failed) {
        failed = false;
        throw failure();
      }
      const models = login ? [] : await list();
      return { connected: !!models.length, pending: !!login, models };
    },
    start() {
      cancel();
      return new Promise((resolve, reject) => {
        void connect(
          async (rpc) => {
            login = rpc;
            rpc.listen((method, v) => {
              if (method.replace(/^_/, "") !== "authenticate/update") return;
              const url = new URL(
                z.object({ _meta: z.object({ authUri: z.string() }) }).parse(v)
                  ._meta.authUri,
              );
              if (
                ![
                  "https://chat.qwen.ai",
                  "https://auth.qwen.ai",
                  "https://qwen.ai",
                ].includes(url.origin)
              )
                throw failure();
              resolve({ url: url.href });
            });
            try {
              await rpc.call("authenticate", { methodId: "qwen-oauth" });
              if (login === rpc) login = undefined;
              reject(failure());
            } catch (e) {
              if (login === rpc) {
                login = undefined;
                failed = true;
              }
              throw e;
            }
          },
          undefined,
          600000,
        ).catch(reject);
      });
    },
    cancel,
    async logout() {
      cancel();
      rmSync(creds, { force: true });
    },
    close() {
      cancel();
      for (const rpc of clients) rpc.stop();
    },
    adapter: accountAdapter(list, async (req, emit, tool) => {
      if (!existsSync(creds)) throw unavailable("Qwen Code");
      return connect(
        async (rpc) => {
          const { sessionId, models, current } = await open(rpc);
          if (!models.includes(req.model)) throw unavailable("Qwen Code");
          if (current !== req.model)
            await rpc.call("session/set_model", {
              sessionId,
              modelId: req.model,
            });
          let text = "";
          rpc.listen((method, v) => {
            if (method !== "session/update") return;
            const chunk = z
              .object({
                update: z.object({
                  sessionUpdate: z.literal("agent_message_chunk"),
                  content: z.object({
                    type: z.literal("text"),
                    text: z.string(),
                  }),
                }),
              })
              .safeParse(v);
            if (chunk.success) {
              const part = chunk.data.update.content.text;
              text += part;
              if (text.length > 100000) throw failure();
              emit?.(part);
            }
          });
          req.signal.throwIfAborted();
          const answer = z
            .object({
              stopReason: z.literal("end_turn"),
              usage: z
                .object({ inputTokens: z.number(), outputTokens: z.number() })
                .nullish(),
            })
            .parse(
              await rpc.call("session/prompt", {
                sessionId,
                prompt: [{ type: "text", text: prompt(req, tool) }],
              }),
            );
          if (!text) throw failure();
          return {
            text,
            usage: answer.usage
              ? {
                  input: answer.usage.inputTokens,
                  output: answer.usage.outputTokens,
                }
              : null,
          };
        },
        req.signal,
        replyMs,
      );
    }),
  };
}
