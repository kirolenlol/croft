import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Adapter, Request, Emit, Reply, Tool } from "./index";
import { PlanError } from "./codex";

export type Account = {
  adapter: Adapter;
  status(): Promise<{
    connected: boolean;
    models: string[];
    pending: boolean;
    code?: string;
    url?: string;
  }>;
  start(): Promise<{ url: string; code?: string }>;
  logout(): Promise<void>;
  cancel(): void;
  close(): void;
};
export function environment(home: string, name: string) {
  const root = join(home, name),
    cwd = join(root, "empty");
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  const env: NodeJS.ProcessEnv = {
    HOME: root,
    USERPROFILE: root,
    XDG_CONFIG_HOME: root,
    APPDATA: root,
    LOCALAPPDATA: root,
    COPILOT_HOME: join(root, ".copilot"),
  };
  for (const key of [
    "PATH",
    "SystemRoot",
    "WINDIR",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "ComSpec",
    "PATHEXT",
  ])
    if (process.env[key]) env[key] = process.env[key];
  return { env, cwd, root };
}
export function prompt(req: Request, tool?: Tool) {
  return [
    req.system,
    tool
      ? "Respond with ONLY a JSON object for " +
        tool.name +
        " following this schema: " +
        JSON.stringify(tool.schema)
      : "",
    "Limit your answer to " +
      req.max +
      " tokens. Do not invoke external tools.",
    req.user,
  ].join("\n");
}
export function accountAdapter(
  models: () => Promise<string[]>,
  run: (req: Request, emit?: Emit, tool?: Tool) => Promise<Reply>,
): Adapter {
  return {
    listModels: models,
    estimateCost: () => 0,
    chat: (req) => run(req),
    stream: (req, emit) => run(req, emit),
    toolCall: (req, tool) => run(req, undefined, tool),
  };
}
export const unavailable = (name: string) =>
  new PlanError(
    "Connect " + name + " in Settings and check your plan and model access.",
    true,
  );
