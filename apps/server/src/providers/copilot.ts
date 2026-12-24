import { readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { CopilotClient } from "@microsoft/copilot-sdk";
import { runtimeRequire } from "../runtimes";
import {
  accountAdapter,
  environment,
  prompt,
  unavailable,
  type Account,
} from "./accounts";
import { PlanError } from "./codex";

/** Loaded on first use, so Croft starts without it. */
async function sdk() {
  const path = runtimeRequire("copilot").resolve("@microsoft/copilot-sdk");
  return (await import(
    pathToFileURL(path).href
  )) as typeof import("@microsoft/copilot-sdk");
}
export function copilot(home: string): Account {
  const { env, cwd, root } = environment(home, "copilot");
  const binding = join(root, "account-id");
  const selected = () =>
    existsSync(binding) ? readFileSync(binding, "utf8") : "";
  const failure = () => unavailable("GitHub Copilot");
  let login: { code: string; url: string; stop: () => void } | undefined;
  let failed = false;
  const active = new Set<AbortController>();
  async function withClient<T>(
    fn: (client: CopilotClient) => Promise<T>,
    signal?: AbortSignal,
    timeout = 30000,
  ) {
    const { CopilotClient } = await sdk();
    const client = new CopilotClient({
      mode: "empty",
      runtime: {
        kind: "spawned-stdio",
        env,
        baseDirectory: root,
        workingDirectory: cwd,
      },
      github: { useLoggedInUser: true },
    });
    const stop = new AbortController();
    active.add(stop);
    const abort = AbortSignal.any([
      stop.signal,
      AbortSignal.timeout(timeout),
      ...(signal ? [signal] : []),
    ]);
    let started = false;
    try {
      abort.throwIfAborted();
      return await Promise.race([
        new Promise<never>((_, reject) =>
          abort.addEventListener("abort", () => reject(failure()), {
            once: true,
          }),
        ),
        (async () => {
          await client.start();
          abort.throwIfAborted();
          started = true;
          return fn(client);
        })(),
      ]);
    } catch (e) {
      if (e instanceof PlanError && !abort.aborted) throw e;
      if (!started || !signal) throw failure();
      throw new PlanError(
        "Copilot did not complete the turn. Check account access, quota and connectivity.",
      );
    } finally {
      active.delete(stop);
      await client
        .forceStop()
        .catch(() => console.error("Copilot runtime shutdown failed"));
    }
  }
  async function models(client: CopilotClient) {
    const saved = selected();
    if (!saved) return [];
    const account = (await client.rpc.account.list()).find(
      (a) => a.accountId === saved,
    );
    if (!account || !account.supportsInference) return [];
    const status = await client.getAuthStatus();
    if (
      !status.isAuthenticated ||
      status.login !== account.login ||
      !["account", "user"].includes(status.authType ?? "")
    )
      return [];
    return (await client.listModels()).map((m) => m.id).sort();
  }
  const list = () => withClient(models);
  function cancel() {
    login?.stop();
    login = undefined;
    failed = false;
  }
  return {
    async start() {
      cancel();
      const stop = new AbortController();
      return new Promise((resolve, reject) => {
        void withClient(
          async (client) => {
            const auth = client.rpc.account.authenticate;
            const flow = await auth.begin({
              kind: "gitHub",
              method: "device-code",
            });
            const step = await auth.advance(flow);
            if (
              step.kind !== "device-code" ||
              new URL(step.verificationUri).origin !== "https://github.com"
            )
              throw failure();
            const info = { url: step.verificationUri, code: step.userCode };
            login = { ...info, stop: () => stop.abort() };
            resolve(info);
            const end = await auth.advance(flow);
            if (end.kind !== "completed") throw failure();
            if (!stop.signal.aborted) {
              writeFileSync(binding, end.account.accountId, { mode: 0o600 });
              login = undefined;
            }
          },
          stop.signal,
          960000,
        ).catch((e) => {
          if (!stop.signal.aborted) {
            failed = !!login;
            login = undefined;
          }
          reject(
            e instanceof PlanError && /extra download/.test(e.message)
              ? e
              : new PlanError(
                  "Could not sign in to GitHub Copilot. Check connectivity and secure credential storage.",
                ),
          );
        });
      });
    },
    async status() {
      if (login)
        return {
          connected: false,
          pending: true,
          models: [],
          url: login.url,
          code: login.code,
        };
      if (failed) {
        failed = false;
        throw new PlanError(
          "GitHub sign-in failed or expired. Try again with secure credential storage enabled.",
        );
      }
      const models = await list();
      return { connected: !!models.length, pending: false, models };
    },
    async logout() {
      cancel();
      await withClient(async (c) => {
        const accountId = selected();
        if (
          accountId &&
          (await c.rpc.account.list()).some((a) => a.accountId === accountId)
        )
          await c.rpc.account.logout({ accountId });
        rmSync(binding, { force: true });
      });
    },
    cancel,
    close() {
      cancel();
      for (const c of active) c.abort();
    },
    adapter: accountAdapter(list, (req, emit, tool) =>
      withClient(
        async (c) => {
          if (!(await models(c)).includes(req.model)) throw failure();
          req.signal.throwIfAborted();
          const session = await c.createSession({
            model: req.model,
            workingDirectory: cwd,
            enableConfigDiscovery: false,
            tools: { availableTools: [] },
            hooks: { enableHostHooks: false, enableRepositoryHooks: false },
            instructions: { skipCustomInstructions: true },
            permissions: {
              onRequest: async () => ({ kind: "denied-by-rules", rules: [] }),
            },
            state: {
              enableCrossSessionStore: false,
              skipEmbeddingRetrieval: true,
              infiniteSessions: { enabled: false },
            },
            events: { streaming: !!emit },
          });
          let input = 0,
            output = 0,
            seen = "";
          session.on((event) => {
            if (event.type === "assistant.usage") {
              input += event.data.inputTokens ?? 0;
              output += event.data.outputTokens ?? 0;
            }
            if (
              event.type === "assistant.message_delta" &&
              emit &&
              !req.signal.aborted
            ) {
              seen += event.data.deltaContent;
              if (seen.length <= 100000) emit(event.data.deltaContent);
            }
          });
          req.signal.throwIfAborted();
          const message = await session.sendAndWait(prompt(req, tool), 110000);
          const text = message?.data.content || seen;
          if (!text || text.length > 100000)
            throw new PlanError("Copilot returned no usable answer.");
          return { text, usage: input + output ? { input, output } : null };
        },
        req.signal,
        120000,
      ),
    ),
  };
}
