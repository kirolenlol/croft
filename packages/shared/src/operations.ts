export const platforms = [
  "discord",
  "x",
  "linkedin",
  "bluesky",
  "reddit",
  "instagram",
  "gmail",
  "drive",
] as const;
export type OperationPolicy = {
  revision: string;
  mode: "sandbox" | "live";
  perPayment: number;
  perDay: number;
  payees: { name: string; account: string }[];
  livePosts?: boolean;
  publish: boolean;
  postsPerDay: number;
  templates: {
    platform?: (typeof platforms)[number];
    name: string;
    topic: string;
    tone: string;
    content: string;
  }[];
  pauseOnRisk: boolean;
};
export const initialPolicy: OperationPolicy = {
  revision: "start",
  mode: "sandbox",
  perPayment: 0,
  perDay: 0,
  payees: [],
  publish: false,
  postsPerDay: 0,
  templates: [],
  pauseOnRisk: false,
};
export type Operation = (
  | { kind: "payment"; payee: string; cents: number; reason: string }
  | { kind: "post"; template: string; due: number }
  | { kind: "inspect"; source: string }
) & { revision: string };
export type Receipt = {
  id: string;
  operation: Operation;
  mode: OperationPolicy["mode"];
  status: "reserved" | "complete" | "denied" | "uncertain" | "failed";
  remote?: string;
  account?: string;
  requestedBy: "user";
  at: number;
};
export function daily(
  entries: { receipt?: Receipt }[],
  mode: Receipt["mode"],
  now = Date.now(),
) {
  const latest = new Map<string, Receipt>();
  for (const e of entries) if (e.receipt) latest.set(e.receipt.id, e.receipt);
  let spent = 0,
    posts = 0;
  for (const r of latest.values()) {
    if (["denied", "failed"].includes(r.status) || r.mode !== mode) continue;
    if (
      Math.floor(r.at / 86400000) !== Math.floor(now / 86400000) &&
      r.status === "complete"
    )
      continue;
    if (r.operation.kind === "payment") spent += r.operation.cents;
    if (r.operation.kind === "post") posts++;
  }
  return { spent, posts };
}
export function rules(entries: { policy?: OperationPolicy }[]) {
  return entries.findLast((e) => e.policy)?.policy ?? initialPolicy;
}
