import { z } from "zod";
import {
  defaultIds,
  tools,
  providers,
  runtimes,
  type Agent,
  type Config,
} from "@croft/shared";
const amount = z.number().min(0).max(1e9);
const limit = z.object({
  dailyUsd: amount,
  monthlyUsd: amount,
  dailyTokens: amount.int(),
  monthlyTokens: amount.int(),
});
const model = z.object({
  provider: z.enum([...providers, ...runtimes, "demo"]),
  model: z.string().trim().min(1).max(200),
  rates: z.object({ input: amount.positive(), output: amount.positive() }),
  json: z.boolean(),
});
const roleId = z
  .string()
  .refine(
    (id): id is Agent =>
      defaultIds.includes(id as Agent) || /^custom-[a-f0-9-]{36}$/.test(id),
  );
const short = z.string().trim().min(1).max(50);
const detail = z.string().trim().min(1).max(1000);
const role = z.object({
  title: short,
  house: short,
  accessory: z.enum(["none", "glasses", "bow", "hat"]).optional(),
  access: z.enum(["advice", "read", "coordinate", "write"]).optional(),
  animal: z.enum(["fox", "rabbit", "bear"]),
  color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  goal: detail,
  methods: detail,
  limits: detail,
  persona: detail,
  tools: z.array(z.enum(tools)).max(tools.length),
});
export const configSchema = z
  .object({
    version: z.literal(3).optional(),
    tickMs: z.number().int().min(250).max(60000),
    roles: z.record(roleId, role),
    models: z.record(roleId, model),
    limits: z.record(z.union([roleId, z.literal("town")]), limit),
  })
  .refine((c) => {
    const ids = Object.keys(c.roles) as Agent[];
    return (
      ids.length <= 60 &&
      defaultIds.every((id) => ids.includes(id)) &&
      ids.every(
        (id) =>
          c.limits[id] &&
          c.models[id] &&
          (!c.roles[id].tools.includes("write_file") ||
            id === "coder" ||
            id === "secondary" ||
            id.startsWith("custom-")) &&
          (!c.roles[id].tools.includes("escalate") || id === "postmaster"),
      ) &&
      !!c.limits.town &&
      Object.keys(c.models).length === ids.length &&
      Object.keys(c.limits).length === ids.length + 1 &&
      new Set(ids.map((id) => c.roles[id].title.toLowerCase())).size ===
        ids.length
    );
  })
  .transform((c) => c as Config);
export const messageSchema = z.object({
  channel: z
    .union([z.literal("town"), roleId])
    .transform((id) => id as Agent | "town"),
  text: z.string().trim().min(1).max(4000),
});
export const keySchema = z.object({
  provider: z.enum(providers),
  key: z.string().trim().min(8).max(512).optional(),
});
export const assignment = z.object({
  action: z.enum(["reply", "assign", "archive", "read_file", "save_note"]),
  message: z.string().trim().min(1).max(4000),
  brief: z.string().max(5000),
  target: z.string().max(60).optional(),
});
/** Task Killer output: reroute to another role with a new brief, or hand to a human. */
export const triage = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reroute"),
    target: z.string().max(60),
    brief: z.string().trim().min(1).max(5000),
    message: z.string().trim().min(1).max(4000),
  }),
  z.object({
    action: z.literal("needs_human"),
    need: z.string().trim().min(1).max(1000),
    why: z.string().trim().min(1).max(1000),
    message: z.string().trim().min(1).max(4000),
  }),
]);
export const resolveSchema = z.object({
  id: z.string().min(1).max(100),
  note: z.string().trim().max(2000).default(""),
  dismiss: z.boolean().default(false),
});
export const delivery = z.object({
  name: z.string().max(90),
  contents: z.string().min(1).max(100000),
  message: z.string().trim().min(1).max(4000),
});
export { maxSteps } from "@croft/shared";
