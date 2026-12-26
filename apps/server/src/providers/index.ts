import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Provider, Rates } from "@croft/shared";
import { openai } from "./openai";
import { anthropic } from "./anthropic";
export type Request = {
  system: string;
  user: string;
  model: string;
  /** Most tokens to ask for. Most models count hidden thinking toward it. */
  max: number;
  /** Asks a thinking model to keep it short. */
  effort?: "low";
  signal: AbortSignal;
};
export type Tool = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
};
/** Why a finished request has no usable text. */
export type Stop = "length" | "declined" | "no-tool";
export type Reply = { text: string; usage: Rates | null; stop?: Stop };
export type Emit = (text: string) => void;
export interface Adapter {
  chat(req: Request): Promise<Reply>;
  stream(req: Request, emit: Emit): Promise<Reply>;
  toolCall(req: Request, tool: Tool, json: boolean): Promise<Reply>;
  listModels(): Promise<string[]>;
  estimateCost(tokens: Rates, rates: Rates): number;
}
/** How long one reply may take. Fetch itself gives up after 300 seconds. */
export const replyMs = 280000;
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message?: string,
    /** The setting the model refused. The request may work without it. */
    readonly refused?: "effort" | "max",
  ) {
    super(
      message ??
        (status === 401 || status === 403
          ? "Check your provider key and model access."
          : status === 402
            ? "Your provider account needs credit or a payment method."
            : status === 429
              ? "Provider quota or rate limit reached."
              : status === 400 || status === 404
                ? "Check the model ID or try JSON tools in Settings."
                : status === 504
                  ? "Provider did not answer in time. Try again or pick a faster model."
                  : status >= 500
                    ? "Provider is having trouble. Try again in a few minutes."
                    : "Provider request failed. Check your connection."),
    );
  }
}
/** These list their models to anyone, so a mistyped key would look connected. */
const keyChecks: Partial<Record<Provider, string>> = {
  openrouter: "https://openrouter.ai/api/v1/key",
  nanogpt: "https://api.nano-gpt.com/api/subscription/v1/usage",
  synthetic: "https://api.synthetic.new/v2/quotas",
};
/** Documented to accept a thinking level. The others keep their own default. */
const effortSetting: Provider[] = [
  "openai",
  "anthropic",
  "xai",
  "gemini",
  "deepseek",
  "kimi",
  "openrouter",
  "nanogpt",
  "synthetic",
];
export function estimateCost(tokens: Rates, rates: Rates) {
  return (tokens.input * rates.input + tokens.output * rates.output) / 1e6;
}
export function adapter(
  id: Provider,
  key: string,
  send: typeof fetch = fetch,
  customBase?: string,
  conversation?: string,
): Adapter {
  const endpoints = {
    nanogpt: "https://api.nano-gpt.com/api/subscription/v1",
    planEndpoint: customBase,
    synthetic: "https://api.synthetic.new/openai/v1",
    opencode: "https://opencode.ai/inference/go",
    minimax: "https://api.minimax.io/anthropic/v1",
    openai: "https://api.openai.com/v1",
    anthropic: "https://api.anthropic.com/v1",
    xai: "https://api.x.ai/v1",
    gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
    deepseek: "https://api.deepseek.com",
    qwen: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    kimi: "https://api.moonshot.ai/v1",
    openrouter: "https://openrouter.ai/api/v1",
    ollama: "http://127.0.0.1:11434/v1",
    compatible: customBase,
  };
  const base = endpoints[id]?.replace(/\/+$/, "");
  if (!base) throw new ApiFailure(400);
  if (id === "compatible" || id === "planEndpoint") {
    const u = new URL(base);
    if (
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !(
        u.protocol === "https:" ||
        (u.protocol === "http:" &&
          ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname))
      )
    )
      throw new ApiFailure(400);
  }
  const messages = id === "anthropic" || id === "minimax";
  const headers: Record<string, string> = messages
    ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
    : key
      ? { authorization: "Bearer " + key }
      : {};
  if (id === "opencode") {
    headers["user-agent"] = "Croft/1.0";
    headers["x-opencode-session"] = conversation ?? randomUUID();
  }
  const request: Transport = async (route, body, signal) => {
    const path =
      id === "opencode" ? (body ? "/openai/v1" : "/v1") + route : route;
    let response: Response;
    try {
      response = await send(route.startsWith("https:") ? route : base + path, {
        redirect: "error",
        headers: { ...headers, "content-type": "application/json" },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(replyMs)])
          : AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (signal?.aborted || timedOut(error)) throw error;
      throw new ApiFailure(
        0,
        id === "ollama"
          ? "Ollama is not running on this computer. Start it and try again."
          : undefined,
      );
    }
    if (response.ok) return response;
    // Only used to tell failures apart. It can repeat the key, so it is never shown.
    const why = await response.text().catch(() => "");
    // Some services say 422 for a setting they refuse.
    if (response.status === 400 || response.status === 422) {
      // xAI and Gemini answer a wrong key with 400 instead of 401.
      if ((id === "xai" || id === "gemini") && /api key/i.test(why))
        throw new ApiFailure(401);
      // Anthropic does the same for an empty balance and a spend limit.
      if (id === "anthropic" && /credit balance/i.test(why))
        throw new ApiFailure(402);
      if (id === "anthropic" && /usage limits/i.test(why))
        throw new ApiFailure(429);
      throw new ApiFailure(
        400,
        undefined,
        /tool|function/i.test(why)
          ? undefined
          : /effort|reasoning/i.test(why)
            ? "effort"
            : /max_(completion_)?tokens/i.test(why)
              ? "max"
              : undefined,
      );
    }
    throw new ApiFailure(
      response.status,
      id === "ollama" && response.status === 404
        ? "Ollama does not have this model. Download it with ollama pull, or pick another one in Settings."
        : undefined,
    );
  };
  const transport = messages
    ? anthropic(request)
    : openai(request, id !== "openai");
  const run: Run = async (...args) => {
    try {
      return await transport(...args);
    } catch (error) {
      throw timedOut(error) ? new ApiFailure(504) : error;
    }
  };
  /** Some models refuse the thinking level or the size of the limit. They get the plain request. */
  const ask: Run = async (req, tool, emit, json) => {
    try {
      return await run(
        effortSetting.includes(id) ? { ...req, effort: "low" } : req,
        tool,
        emit,
        json,
      );
    } catch (error) {
      if (
        !(error instanceof ApiFailure && error.status === 400) ||
        (tool && !error.refused)
      )
        throw error;
      const max = error.refused === "effort" ? req.max : Math.ceil(req.max / 2);
      return run({ ...req, max }, tool, emit, json);
    }
  };
  return {
    estimateCost,
    async listModels() {
      const check = keyChecks[id];
      if (check)
        await request(check).catch((error: unknown) => {
          if (error instanceof ApiFailure && [401, 403].includes(error.status))
            throw error;
        });
      const models: string[] = [];
      let route = "/models";
      // Some lists promise more pages forever, or repeat one.
      const asked = new Set<string>();
      while (route && !asked.has(route) && asked.size < 500) {
        asked.add(route);
        const result = z
          .object({
            data: z.array(
              z.object({ id: z.string(), type: z.string().optional() }),
            ),
            has_more: z.boolean().optional(),
            last_id: z.string().nullish(),
          })
          .parse(await (await request(route)).json());
        models.push(
          ...result.data
            .filter((m) => id !== "opencode" || !m.type || m.type === "chat")
            .map((m) => m.id),
        );
        if (!messages) break;
        route =
          result.has_more && result.last_id && models.length < 5000
            ? "/models?after_id=" + encodeURIComponent(result.last_id)
            : "";
      }
      return [...new Set(models)].sort();
    },
    chat: (req) => ask(req),
    stream: (req, emit) => ask(req, undefined, emit),
    async toolCall(req, tool, json) {
      const asJson = (max: number) =>
        ask(
          {
            ...req,
            max,
            system:
              req.system +
              " Return ONLY a JSON object with the arguments of " +
              tool.name +
              " matching this JSON schema: " +
              JSON.stringify(tool.schema),
          },
          undefined,
          undefined,
          true,
        );
      // MiniMax lets the model decide whether to use a tool, so Croft asks for JSON.
      if (json || id === "minimax") return asJson(req.max);
      let first: Reply;
      try {
        first = await ask(req, tool);
      } catch (error) {
        if (!(error instanceof ApiFailure && error.status === 400)) throw error;
        return asJson(req.max);
      }
      // Some services accept the tool and then ignore it. Ask again with what is left of the same limit.
      const left = req.max - (first.usage?.output ?? req.max);
      if (first.stop !== "no-tool" || left < 1024) return first;
      const second = await asJson(left).catch(() => null);
      return second
        ? {
            ...second,
            usage: first.usage &&
              second.usage && {
                input: first.usage.input + second.usage.input,
                output: first.usage.output + second.usage.output,
              },
          }
        : first;
    },
  };
}
const timedOut = (error: unknown) =>
  error instanceof Error && error.name === "TimeoutError";
export type Transport = (
  route: string,
  body?: object,
  signal?: AbortSignal,
) => Promise<Response>;
export type Run = (
  req: Request,
  tool?: Tool,
  emit?: Emit,
  json?: boolean,
) => Promise<Reply>;
export async function* chunks(response: Response) {
  if (!response.body) throw Error("Missing stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  while (true) {
    const { value, done } = await reader.read();
    pending += (value ?? "") + (done ? "\n" : "");
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      if (data) yield JSON.parse(data) as unknown;
    }
    if (done) return;
  }
}
