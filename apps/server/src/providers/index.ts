import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Provider, Rates } from "@croft/shared";
import { openai } from "./openai";
import { anthropic } from "./anthropic";
export type Request = {
  system: string;
  user: string;
  model: string;
  max: number;
  signal: AbortSignal;
};
export type Tool = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
};
export type Reply = { text: string; usage: Rates | null };
export type Emit = (text: string) => void;
export interface Adapter {
  chat(req: Request): Promise<Reply>;
  stream(req: Request, emit: Emit): Promise<Reply>;
  toolCall(req: Request, tool: Tool, json: boolean): Promise<Reply>;
  listModels(): Promise<string[]>;
  estimateCost(tokens: Rates, rates: Rates): number;
}
export class ApiFailure extends Error {
  constructor(readonly status: number) {
    super(
      status === 401 || status === 403
        ? "Check your provider key and model access."
        : status === 429
          ? "Provider quota or rate limit reached."
          : status === 400 || status === 404
            ? "Check the model ID or try JSON tools in Settings."
            : "Provider request failed. Check your connection.",
    );
  }
}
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
    const response = await send(base + path, {
      redirect: "error",
      headers: { ...headers, "content-type": "application/json" },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
        : AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new ApiFailure(response.status);
    return response;
  };
  const run = messages ? anthropic(request) : openai(request, id !== "openai");
  return {
    estimateCost,
    async listModels() {
      const models: string[] = [];
      let route = "/models";
      while (route) {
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
    chat: (req) => run(req),
    stream: (req, emit) => run(req, undefined, emit),
    async toolCall(req, tool, json) {
      if (!json) {
        try {
          return await run(req, tool);
        } catch (error) {
          if (!(error instanceof ApiFailure && error.status === 400))
            throw error;
        }
      }
      return run(
        {
          ...req,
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
    },
  };
}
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
