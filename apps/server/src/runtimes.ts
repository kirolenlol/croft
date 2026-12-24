import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { PlanError } from "./providers/codex";

/** Large official sign-in tools. The npm package leaves them out until someone wants one. */
export const runtimePackages = {
  chatgpt: "@openai/codex",
  copilot: "@microsoft/copilot-sdk",
  qwen: "@qwen-code/qwen-code",
} as const;
export type RuntimeName = keyof typeof runtimePackages;

/** Resolves a sign-in tool from the source checkout, or from the folder `croft-town add` fills. */
export function runtimeRequire(name: RuntimeName) {
  const dir = process.env.CROFT_RUNTIMES;
  if (!dir) return createRequire(import.meta.url);
  if (!existsSync(join(dir, "node_modules", runtimePackages[name])))
    throw new PlanError(
      "This sign-in needs one extra download. In a new terminal run: npx croft-town add " +
        name +
        ". Then try again here.",
      true,
    );
  return createRequire(join(dir, "package.json"));
}
