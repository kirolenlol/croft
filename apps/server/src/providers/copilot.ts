import { readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type {
  AccountAuthenticateFailure,
  CopilotClient,
  CreateSessionOptions,
} from "@microsoft/copilot-sdk";
import { runtimeRequire } from "../runtimes";
import {
  accountAdapter,
  environment,
  prompt,
  unavailable,
  type Account,
} from "./accounts";
import { PlanError } from "./codex";
import { replyMs } from "./index";

/** Loaded on first use, so Croft starts without it. */
async function sdk() {
  const path = runtimeRequire("copilot").resolve("@microsoft/copilot-sdk");
  return (await import(
    pathToFileURL(path).href
  )) as typeof import("@microsoft/copilot-sdk");
}
/** Why GitHub refused, in words that say what to do next. */
const refusals: Partial<Record<AccountAuthenticateFailure, string>> = {
  cancelled: "The GitHub sign-in was cancelled. Sign in again for a new code.",
  "tenant-denied": "Your organization does not allow this GitHub sign-in.",
  "github-verification-unavailable":
    "GitHub could not check your account just now. Wait a minute, then sign in again.",
};
/**
 * The SDK's "empty" mode would set most of this, but it also turns off the system
 * credential store, so a sign-in could never be saved. Croft only wants text back.
 */
const locked = {
  enableConfigDiscovery: false,
  systemMessage: {
    mode: "customize",
    sections: { environment_context: { action: "remove" } },
  },
  tools: { availableTools: [], manageScheduleEnabled: false },
  hooks: { enableHostHooks: false, enableRepositoryHooks: false },
  instructions: { skipCustomInstructions: true, onDemandDiscovery: false },
  permissions: {
    onRequest: async () => ({ kind: "denied-by-rules", rules: [] }),
  },
  state: {
    enableCrossSessionStore: false,
    skipEmbeddingRetrieval: true,
    embeddingCacheStorage: "in-memory",
    infiniteSessions: { enabled: false },
    memory: { enabled: false },
  },
  github: { telemetryEnabled: false },
  mcp: { oauthTokenStorage: "in-memory" },
  git: { enableHostGitOperations: false, coauthorEnabled: false },
  skills: { enabled: false, includedBuiltinSkills: [] },
  agents: { localDiscoveryOnly: true },
  experiments: { enableExperimentalMode: false },
} satisfies Partial<CreateSessionOptions>;
export function copilot(home: string): Account {
  const { env, cwd, root } = environment(home, "copilot");
  const binding = join(root, "account-id");
  const selected = () =>
    existsSync(binding) ? readFileSync(binding, "utf8") : "";
  const failure = () => unavailable("GitHub Copilot");
  let login: { code: string; url: string } | undefined;
  let signingIn: AbortController | undefined;
  let failed = "";
  const active = new Set<AbortController>();
  async function withClient<T>(
    fn: (client: CopilotClient) => Promise<T>,
    signal?: AbortSignal,
    timeout = 30000,
  ) {
    const { CopilotClient } = await sdk();
    const client = new CopilotClient({
      mode: "coding-agent",
      runtime: {
        kind: "spawned-stdio",
        env,
        baseDirectory: root,
        workingDirectory: cwd,
      },
      github: { useLoggedInUser: true },
      observability: { logLevel: "none" },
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
  /** This private home lists only accounts signed in through Croft. */
  async function keepOnly(client: CopilotClient, accountId: string) {
    for (const a of await client.rpc.account.list())
      if (a.accountId !== accountId)
        await client.rpc.account.logout({ accountId: a.accountId });
  }
  function cancel() {
    signingIn?.abort();
    signingIn = login = undefined;
    failed = "";
  }
  return {
    async start() {
      cancel();
      const stop = (signingIn = new AbortController());
      let problem =
        "The GitHub code expired, was declined or the connection dropped. Sign in again for a new code.";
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
            // A newer sign-in may have replaced this one while GitHub answered.
            stop.signal.throwIfAborted();
            login = { url: step.verificationUri, code: step.userCode };
            resolve(login);
            const end = await auth.advance(flow);
            if (end.kind !== "completed") {
              if (end.kind === "plaintext-consent-required")
                problem =
                  "GitHub accepted the sign-in, but this computer has no secure place to keep it. Turn on Windows Credential Manager, macOS Keychain or a Linux keyring, then sign in again.";
              else if (end.kind === "failed")
                problem = refusals[end.reason] ?? problem;
              throw failure();
            }
            if (!stop.signal.aborted) {
              await keepOnly(client, end.account.accountId);
              stop.signal.throwIfAborted();
              writeFileSync(binding, end.account.accountId, { mode: 0o600 });
              login = undefined;
            }
          },
          stop.signal,
          960000,
        ).catch((e) => {
          if (!stop.signal.aborted) {
            failed = login ? problem : "";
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
        const reason = failed;
        failed = "";
        throw new PlanError(reason);
      }
      const models = await list();
      return { connected: !!models.length, pending: false, models };
    },
    async logout() {
      cancel();
      await withClient(async (c) => {
        await keepOnly(c, "");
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
            ...locked,
            events: { streaming: !!emit },
          });
          await session.rpc.options.update({ plugins: { installed: [] } });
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
          const message = await session.sendAndWait(
            prompt(req, tool),
            replyMs - 10000,
          );
          const text = message?.data.content || seen;
          if (!text || text.length > 100000)
            throw new PlanError("Copilot returned no usable answer.");
          return { text, usage: input + output ? { input, output } : null };
        },
        req.signal,
        replyMs,
      ),
    ),
  };
}
