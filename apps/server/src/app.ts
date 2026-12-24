import { telegram } from "./telegram";
import { copilot } from "./providers/copilot";
import { qwenCode } from "./providers/qwenCode";
import { openRouterLogin, callback } from "./providers/openrouter";
import { isRuntime, type Runtime } from "@croft/shared";
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { providers, needsKey, roster } from "@croft/shared";
import { subscription, PlanError } from "./providers/codex";
import { ApiFailure, adapter } from "./providers";
import { openStore } from "./store";
import { vault } from "./vault";
import { workspace } from "./workspace";
import { scheduler } from "./scheduler";
import { notion } from "./notion";
import {
  configSchema,
  keySchema,
  messageSchema,
  maxSteps,
  resolveSchema,
} from "./policy";

export async function build(
  home: string,
  env: NodeJS.ProcessEnv = {},
  send: typeof fetch = fetch,
  plan = subscription(home),
  accounts = { copilot: copilot(home), qwenCode: qwenCode(home) },
) {
  mkdirSync(home, { mode: 0o700, recursive: true });
  const app = Fastify({ bodyLimit: 350000 });
  const store = await openStore(home),
    { state, append } = store,
    keys = vault(home, env),
    files = workspace(home);
  for (const id of providers)
    state.keys[id] =
      id === "ollama" ||
      (id === "compatible" ? !!env.CROFT_COMPATIBLE_URL : !!keys.get(id));
  const router = openRouterLogin(send);
  const plans = {
    codex: plan.adapter,
    copilot: accounts.copilot.adapter,
    qwenCode: accounts.qwenCode.adapter,
  };
  const clients = new Set<(data: string) => void>();
  function broadcast(payload: object) {
    const data = JSON.stringify(payload);
    for (const send of clients) send(data);
  }
  store.listeners.add((entries) => broadcast({ entries, keys: state.keys }));
  const loop = scheduler(
    store,
    keys,
    files,
    (draft) => broadcast({ draft }),
    send,
    plans,
    env.CROFT_COMPATIBLE_URL,
    env.CROFT_PLAN_URL,
    env,
  );
  const bridge = telegram(store, loop, keys, send, env);
  await loop.recover();
  const board = notion({
    store,
    keys,
    send,
    enqueue: (channel, title, opts) => loop.enqueue(channel, title, opts),
    resolve: (id, note, dismiss) => loop.resolve(id, note, dismiss),
  });
  // Connection changes are journaled; send a fresh snapshot so clients see them.
  const snapshot = <T>(result: T) => {
    broadcast({ state });
    return result;
  };
  await app.register(websocket);
  app.addHook("onRequest", async (req, res) => {
    // The matched route, not the raw URL: the router also accepts encoded paths such as /%61pi.
    const path = req.routeOptions.url ?? "";
    const host = req.headers.host ?? "";
    const remote =
      !!env.CROFT_TAILSCALE_HOST &&
      env.CROFT_CONTAINER !== "1" &&
      host === env.CROFT_TAILSCALE_HOST &&
      /^[a-z0-9.-]+\.ts\.net$/.test(host) &&
      !!env.CROFT_TAILSCALE_USER &&
      req.headers["tailscale-user-login"] === env.CROFT_TAILSCALE_USER;
    if (req.headers["tailscale-user-login"] && !remote)
      return res
        .code(403)
        .send({ error: "Unrecognized Tailscale user or host." });
    if (
      remote &&
      path.startsWith("/api/") &&
      ![
        "/api/state",
        "/api/events",
        "/api/messages",
        "/api/pause",
        "/api/human/resolve",
      ].includes(path)
    )
      return res.code(403).send({
        error:
          "Use the host computer to manage connections, files and settings.",
      });
    const oauth = req.method === "GET" && path === callback;
    if (
      (!remote && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) ||
      (!oauth &&
        req.headers.origin &&
        req.headers.origin !== "http://" + host &&
        req.headers.origin !== "https://" + host) ||
      (!oauth && req.headers["sec-fetch-site"] === "cross-site")
    )
      return res.code(403).send({ error: "Local requests only" });
    if (path.startsWith("/api/")) {
      res.header("Cache-Control", "no-store");
      if (req.method === "POST" && req.headers["x-croft"] !== "1")
        return res.code(403).send({ error: "Missing request header" });
    }
  });
  app.setErrorHandler((err, _req, res) => {
    res.code(400).send({
      error:
        err instanceof ApiFailure || err instanceof PlanError
          ? err.message
          : err instanceof z.ZodError
            ? "Check the required fields and limits."
            : "Request failed. Check your settings and remove any secrets from your message.",
    });
  });
  app.get("/api/state", async () => state);
  app.get("/api/events", { websocket: true }, (socket) => {
    const write = (text: string) => {
      if (socket.readyState === 1) socket.send(text);
    };
    clients.add(write);
    socket.on("close", () => clients.delete(write));
    write(JSON.stringify({ state }));
  });
  app.post("/api/memory", async (req) => {
    const { channel, text } = messageSchema.parse(req.body);
    if (
      (channel !== "town" && !Object.hasOwn(state.config.roles, channel)) ||
      keys.containsSecret(text)
    )
      throw Error("Invalid note");
    await append({
      channel,
      text,
      actor: "user",
      kind: "memory",
      at: Date.now(),
    });
    return { ok: true };
  });
  app.post("/api/messages", async (req) => {
    const { channel, text } = messageSchema.parse(req.body);
    if (channel !== "town" && !Object.hasOwn(state.config.roles, channel))
      throw Error("Unknown role");
    const phone = req.headers.host === env.CROFT_TAILSCALE_HOST;
    return {
      id: await loop.enqueue(
        channel,
        text,
        phone ? { source: "phone" } : undefined,
      ),
    };
  });
  app.post("/api/operations", async (req) => {
    await loop.actions.configure(req.body);
    return { ok: true };
  });
  app.get("/api/sources", async () => loop.actions.sources);
  app.post("/api/pause", async (req) => {
    await loop.pause(z.object({ paused: z.boolean() }).parse(req.body).paused);
    return { ok: true };
  });
  app.post("/api/retry", async (req, res) => {
    const { id } = z.object({ id: z.string() }).parse(req.body);
    const task = state.tasks.find((t) => t.id === id);
    if (
      !task ||
      task.operation ||
      task.status !== "Blocked" ||
      task.steps >= maxSteps
    )
      return res.code(409).send({ error: "Task cannot be retried." });
    const retry = { ...task };
    delete retry.result;
    delete retry.blocked;
    await append({
      at: Date.now(),
      actor: "user",
      kind: "task",
      text: "Queued for retry",
      task: { ...retry, status: "Todo" },
    });
    return { ok: true };
  });
  app.post("/api/human/resolve", async (req, res) => {
    const { id, note, dismiss } = resolveSchema.parse(req.body);
    try {
      await loop.resolve(id, note, dismiss);
    } catch (e) {
      return res.code(409).send({
        error:
          e instanceof Error && e.message === "Secret"
            ? "Remove credentials from your note."
            : "This task is no longer waiting for you.",
      });
    }
    return { ok: true };
  });
  const connectSchema = z.object({
    token: z.string().trim().min(20).max(300).optional(),
    target: z.string().trim().min(32).max(2000),
    mode: z.enum(["create", "link"]),
  });
  app.post("/api/notion/connect", async (req, res) => {
    const result = await board.connect(connectSchema.parse(req.body));
    if (!result.connected)
      return res
        .code(400)
        .send({ error: result.error ?? "Could not connect to Notion." });
    return snapshot(result);
  });
  app.post("/api/notion/status", async () => board.status());
  app.post("/api/notion/sync", async () => board.syncNow());
  app.post("/api/notion/disconnect", async (req) =>
    snapshot(
      await board.disconnect(
        z.object({ forget: z.boolean().default(false) }).parse(req.body ?? {})
          .forget,
      ),
    ),
  );
  app.post("/api/plan/status", async () => plan.status());
  app.post("/api/plan/start", async () => {
    if (env.CROFT_CONTAINER === "1")
      throw new PlanError(
        "Use pnpm dev on this computer for ChatGPT sign-in. The browser callback must reach local Codex.",
      );
    return plan.start();
  });
  app.post("/api/plan/cancel", async () => {
    plan.cancel();
    return { ok: true };
  });
  app.post("/api/plan/logout", async () => {
    await plan.logout();
    await append({
      kind: "settings",
      actor: "user",
      text: "Disconnected ChatGPT plan",
      at: Date.now(),
    });
    return { ok: true };
  });
  for (const name of ["copilot", "qwenCode"] as const) {
    const service = accounts[name],
      url = "/api/" + name + "/";
    app.post(url + "status", async () => service.status());
    app.post(url + "start", async () => service.start());
    app.post(url + "cancel", async () => {
      service.cancel();
      return { ok: true };
    });
    app.post(url + "logout", async () => {
      await service.logout();
      await append({
        at: Date.now(),
        actor: "user",
        kind: "settings",
        text: "Disconnected " + name,
      });
      return { ok: true };
    });
  }
  app.post("/api/openrouter/start", async (req) =>
    router.start(req.headers.host!),
  );
  app.post("/api/openrouter/status", async () => router.status());
  app.post("/api/openrouter/cancel", async () => {
    router.cancel();
    return { ok: true };
  });
  app.post("/api/openrouter/logout", async () => {
    router.cancel();
    keys.forget("openrouter");
    state.keys.openrouter = !!keys.get("openrouter");
    await append({
      actor: "user",
      kind: "settings",
      at: Date.now(),
      text: "Removed saved OpenRouter key",
    });
    return { connected: state.keys.openrouter };
  });
  app.get(callback, async (req, res) => {
    res.header("Referrer-Policy", "no-referrer");
    await router.finish(req.headers.host!, req.query, (key) => {
      keys.set("openrouter", key);
      state.keys.openrouter = true;
    });
    await append({
      kind: "settings",
      actor: "user",
      at: Date.now(),
      text: "Connected OpenRouter",
    });
    return res
      .type("text/plain")
      .send(
        "Connected to OpenRouter. Close this tab and return to Croft to select a model.",
      );
  });
  app.post("/api/models", async (req) => {
    const { provider, key } = keySchema.parse(req.body);
    const secret = key || keys.get(provider);
    if (needsKey(provider) && !secret) throw new ApiFailure(401);
    if (provider === "planEndpoint" && !env.CROFT_PLAN_URL)
      throw new PlanError(
        "Set CROFT_PLAN_URL to a trusted subscription-only OpenAI-compatible endpoint in .env, then restart Croft.",
      );
    if (provider === "compatible" && !env.CROFT_COMPATIBLE_URL)
      throw new PlanError(
        "Set CROFT_COMPATIBLE_URL in .env to a trusted server and restart Croft.",
      );
    if (key && !needsKey(provider))
      throw new PlanError("This connection uses local server settings.");
    let models: string[];
    try {
      models = await adapter(
        provider,
        secret,
        send,
        provider === "planEndpoint"
          ? env.CROFT_PLAN_URL
          : env.CROFT_COMPATIBLE_URL,
      ).listModels();
      if (
        (secret && models.some((id) => id.includes(secret))) ||
        keys.containsSecret(JSON.stringify(models))
      )
        throw new ApiFailure(502);
    } catch (err) {
      if (err instanceof ApiFailure && [404, 405].includes(err.status)) {
        models = [];
      } else {
        await append({
          kind: "error",
          actor: "town",
          text:
            "Could not load " + provider + " models. Check key and connection.",
          at: Date.now(),
        });
        throw err instanceof ApiFailure ? err : new ApiFailure(503);
      }
    }
    if (key) {
      keys.set(provider, key);
      state.keys[provider] = true;
      await append({
        kind: "settings",
        actor: "user",
        text: provider + " key saved",
        at: Date.now(),
      });
    }
    return { models };
  });
  app.post("/api/settings", async (req) => {
    const config = configSchema.parse(req.body);
    if (keys.containsSecret(JSON.stringify(config))) throw Error("Secret");
    if (
      roster(state.config.roles).some((id) => !Object.hasOwn(config.roles, id))
    )
      throw new PlanError("The roster changed. Reopen Settings.");
    const supported: Partial<Record<Runtime, string[]>> = {};
    for (const id of roster(config.roles)) {
      const model = config.models[id];
      if (model.provider === "demo") continue;
      if (isRuntime(model.provider)) {
        const before = state.config.models[id];
        if (before?.provider === model.provider && before.model === model.model)
          continue;
        const options = (supported[model.provider] ??=
          await plans[model.provider].listModels());
        if (!options.includes(model.model))
          throw new PlanError(
            "Connect your account and select an available plan model.",
          );
      } else if (model.provider === "planEndpoint" && !env.CROFT_PLAN_URL)
        throw new PlanError(
          "Configure CROFT_PLAN_URL before using a compatible plan.",
        );
      else if (!state.keys[model.provider]) throw new ApiFailure(401);
    }
    await append({
      config,
      kind: "settings",
      actor: "user",
      text: "Town settings updated",
      at: Date.now(),
    });
    return { ok: true };
  });
  app.get("/api/files/:id", async (req, res) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const task = state.tasks.find((t) => t.id === id);
    if (!task?.file)
      return res.code(404).send({ error: "No file for this task" });
    const name =
      z.object({ name: z.string().optional() }).parse(req.query).name ??
      task.file;
    if (name !== task.file && !task.artifacts?.includes(name))
      return res.code(404).send({ error: "Unknown project file" });
    return res
      .type("application/octet-stream")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Disposition", 'attachment; filename="' + name + '"')
      .send(files.read(id, name));
  });
  const root = resolve(env.CROFT_WEB || "apps/web/dist");
  // Only register literal build outputs. Never resolve an incoming URL as a file path.
  const types: Record<string, string> = {
    html: "text/html; charset=utf-8",
    css: "text/css",
    js: "text/javascript",
    svg: "image/svg+xml",
    png: "image/png",
    woff2: "font/woff2",
    webmanifest: "application/manifest+json",
  };
  for (const sub of ["", "assets/"]) {
    const dir = resolve(root, sub);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      if (!file.isFile() || !/^[-A-Za-z0-9_.]+$/.test(file.name)) continue;
      const type = types[file.name.split(".").at(-1)!];
      if (typeof type !== "string") continue;
      const bytes = readFileSync(resolve(dir, file.name));
      const route = "/" + sub + file.name;
      for (const url of route === "/index.html" ? ["/", route] : [route])
        app.get(url, (_, res) =>
          res
            .header("X-Content-Type-Options", "nosniff")
            .header(
              "Cache-Control",
              sub ? "public, max-age=31536000, immutable" : "no-cache",
            )
            .type(type)
            .send(bytes),
        );
    }
  }
  app.addHook("onClose", async () => {
    bridge.close();
    board.stop();
    loop.stop();
    plan.close();
    accounts.copilot.close();
    accounts.qwenCode.close();
    await store.close();
  });
  return { app, loop, store, board, bridge };
}
