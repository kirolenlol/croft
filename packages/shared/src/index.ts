import type { Agent, Role } from "./roles";
export * from "./roles";
export * from "./operations";
import type { OperationPolicy, Operation, Receipt } from "./operations";
export const planKeys = [
  "minimax",
  "synthetic",
  "opencode",
  "nanogpt",
  "planEndpoint",
] as const;
export type PlanKey = (typeof planKeys)[number];
export function isPlanKey(id: string): id is PlanKey {
  return planKeys.some((p) => p === id);
}
export const providers = [
  "openai",
  "anthropic",
  "xai",
  "gemini",
  "deepseek",
  "qwen",
  "kimi",
  "openrouter",
  "ollama",
  "compatible",
  ...planKeys,
] as const;
export const providerNames = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  xai: "xAI · Grok",
  gemini: "Google Gemini",
  deepseek: "DeepSeek",
  qwen: "Qwen",
  kimi: "Moonshot · Kimi",
  openrouter: "OpenRouter",
  ollama: "Ollama",
  compatible: "OpenAI-compatible",
  nanogpt: "NanoGPT Pro",
  planEndpoint: "Other compatible plan",
  synthetic: "Synthetic",
  opencode: "OpenCode Go",
  minimax: "MiniMax M Plan",
  copilot: "GitHub Copilot",
  qwenCode: "Qwen Code",
  codex: "ChatGPT plan",
  demo: "Offline demo",
};
export function needsKey(id: Provider) {
  return id !== "ollama" && id !== "compatible";
}
export const runtimes = ["codex", "copilot", "qwenCode"] as const;
export type Runtime = (typeof runtimes)[number];
export function isRuntime(id: string): id is Runtime {
  return runtimes.some((p) => p === id);
}
export function isPlan(id: string) {
  return isRuntime(id) || isPlanKey(id);
}
export function hasRates(id: Model["provider"]) {
  return id !== "demo" && !isPlan(id) && id !== "ollama";
}
export type Provider = (typeof providers)[number];
export type Channel = "town" | Agent;
export type Rates = { input: number; output: number };
export type Model = {
  provider: Provider | "demo" | Runtime;
  model: string;
  rates: Rates;
  json: boolean;
};
export type Limits = {
  dailyUsd: number;
  monthlyUsd: number;
  dailyTokens: number;
  monthlyTokens: number;
};
export type Config = {
  roles: Record<Agent, Role>;
  version?: 3;
  tickMs: number;
  models: Record<Agent, Model>;
  limits: Record<Channel, Limits>;
};
export type Task = {
  id: string;
  title: string;
  channel: Channel;
  owner: Agent;
  priority?: "Low" | "Normal" | "High";
  status: TaskStatus;
  steps: number;
  /** Why the task is Blocked. Drives Task Killer routing. */
  blocked?: BlockReason;
  operation?: Operation;
  /** Set once the Task Killer has looked at this task. It never triages twice. */
  triaged?: boolean;
  /** Present while the task waits for, or after, a human action. */
  human?: HumanNeed;
  /** Follow-up of an earlier task (for example a resume past the step ceiling). */
  parent?: string;
  /** Where the request came from. Notion text is untrusted user-workspace data. */
  source?: "notion" | "telegram" | "phone";
  telegramUser?: string;
  trail?: Agent[];
  observations?: { action: string; query: string; data: string }[];
  brief?: string;
  result?: string;
  file?: string;
  daily?: string;
  research?: string;
  artifacts?: string[];
  project?: {
    dest?: { github?: string; vercel?: string };
    reports: { actor: Agent; message: string }[];
    draft?: Record<string, string>;
    check?: string;
  };
};
export const taskStatuses = [
  "Backlog",
  "Todo",
  "In Progress",
  "Review",
  "Blocked",
  "Needs Human",
  "Done",
] as const;
export type TaskStatus = (typeof taskStatuses)[number];
/**
 * budget, paused, restart: stay Blocked until the user retries.
 * key, steps: go straight to Needs Human without a model call.
 * tool, provider: the Task Killer triages once.
 */
export type BlockReason =
  "budget" | "paused" | "restart" | "key" | "steps" | "tool" | "provider";
export type HumanNeed = {
  /** The exact action the human must take. */
  need: string;
  /** Why no agent could do it. */
  why: string;
  at: number;
  /** The human's note when they mark it done (untrusted data for the agents). */
  note?: string;
  resolvedAt?: number;
  /** Owner to resume with once resolved. */
  resumeOwner?: Agent;
};
/** Public projection of the Notion connection. Never contains the token. */
export type NotionStatus = {
  connected: boolean;
  databaseId?: string;
  url?: string;
  lastSync?: number;
  error?: string;
};
export type Usage = Rates & {
  usd: number;
  provider: Model["provider"];
  model: string;
  estimated: boolean;
};
export type Entry = {
  at: number;
  policy?: OperationPolicy;
  receipt?: Receipt;
  kind:
    | "ledger"
    | "security"
    | "social"
    | "memory"
    | "tool"
    | "message"
    | "task"
    | "settings"
    | "control"
    | "usage"
    | "error"
    | "file"
    | "call"
    | "human"
    | "sync";
  text: string;
  actor: Channel | "user";
  task?: Task;
  channel?: Channel;
  usage?: Usage;
  config?: Config;
  paused?: boolean;
  telegramUpdate?: number;
  telegramDelivery?: string;
  callId?: string;
  reservation?: Usage;
  /** kind "sync": links a task to its Notion page. */
  link?: { task: string; page: string };
  /** kind "sync": connection change. null disconnects. Ids only, never a token. */
  notion?: { databaseId: string; dataSourceId: string; url?: string } | null;
};
export type State = {
  config: Config;
  paused: boolean;
  tasks: Task[];
  events: Entry[];
  keys: Partial<Record<Provider, boolean>>;
  notion: NotionStatus;
};
export type Draft = { actor: Agent; channel: Channel; text: string };
export const maxSteps = 6;
export const sample = "Write a hello-world Python script";
export function totals(
  events: Entry[],
  who: Channel,
  month = false,
  now = Date.now(),
  provider?: Model["provider"],
) {
  const date = new Date(now);
  const start = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    month ? 1 : date.getUTCDate(),
  );
  return events.reduce(
    (sum, e) => {
      if (
        e.at >= start &&
        e.usage &&
        (who === "town" || who === e.actor) &&
        (!provider || e.usage.provider === provider)
      ) {
        sum.tokens += e.usage.input + e.usage.output;
        sum.usd += e.usage.usd;
      }
      return sum;
    },
    { usd: 0, tokens: 0 },
  );
}
export { defaults, seed } from "./seed";
