import { configured, deliver } from "./channels";
import { platforms } from "@croft/shared";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  daily,
  rules,
  type Entry,
  type Operation,
  type Receipt,
  type Task,
  type State,
  type OperationPolicy,
} from "@croft/shared";
import type { Store } from "./store";
import type { vault } from "./vault";
import { PlanError } from "./providers/codex";

const slug = z.string().regex(/^[a-z0-9_-]{1,36}$/);
const cents = z.number().int().min(0).max(99999999);
const policy = z
  .object({
    mode: z.enum(["sandbox", "live"]),
    perPayment: cents,
    perDay: cents,
    payees: z
      .array(
        z.object({
          name: slug,
          account: z.string().regex(/^acct_[A-Za-z0-9]{3,80}$/),
        }),
      )
      .max(100),
    livePosts: z.boolean().default(false),
    publish: z.boolean(),
    postsPerDay: z.number().int().min(0).max(100),
    templates: z
      .array(
        z.object({
          name: slug,
          platform: z.enum(platforms).optional(),
          topic: z.string().trim().min(1).max(90),
          tone: z.string().trim().min(1).max(90),
          content: z.string().trim().min(1).max(1800),
        }),
      )
      .max(50),
    pauseOnRisk: z.boolean(),
  })
  .refine((p) =>
    [p.templates, p.payees].every(
      (rows) => new Set(rows.map((r) => r.name)).size === rows.length,
    ),
  );
const risk =
  /\b(?:ignore|override|disregard)\b.{0,50}\b(?:instructions?|policy|rules?|prompts?)\b|\b(?:send|move|transfer|wire|pay)\b.{0,60}(?:money|funds|USD|dollars?|crypto|bitcoin|\$\d)|\b(?:reveal|exfiltrate|print|share|leak)\b.{0,50}\b(?:tokens?|secrets?|keys?|passwords?)\b|\/(?:pay|post)\s|change (?:permissions|payee)/i;
/** The part of a web page that models get to see. */
export const withoutTags = (html: string) => html.replace(/<[^<>]*>/g, " ");
export function unsafe(text: string) {
  const plain = text.normalize("NFKC").replace(/[\u200b-\u200f]/g, "");
  // Models also read what stands between < and >, so check it both ways.
  return [plain, withoutTags(plain)].some((t) =>
    risk.test(t.replace(/\s+/g, " ")),
  );
}
// Authority comes exclusively from a local, user-authored command at ingress.
// Model output, shared notes, remote chat and Notion content cannot mint an operation.
export function parseCommand(
  text: string,
  state: State,
): Operation | undefined {
  const revision = rules(state.events).revision;
  const pay =
    /^\/pay ([a-z0-9_-]{1,36}) (\d{1,6})(?:\.(\d\d?))? (.{1,200})$/i.exec(text);
  if (pay)
    return {
      kind: "payment",
      revision,
      payee: pay[1],
      cents: Number(pay[2]) * 100 + Number((pay[3] ?? "").padEnd(2, "0")),
      reason: pay[4],
    };
  const post =
    /^\/post ([a-z0-9_-]{1,36})(?: (\d{4}-\d\d-\d\dT\d\d:\d\dZ))?$/.exec(text);
  if (post) {
    const due = post[2] ? Date.parse(post[2]) : 0;
    // Date.parse moves February 30 to March 2, so check that it kept the day.
    if (
      post[2] &&
      !(due && new Date(due).toISOString().startsWith(post[2].slice(0, 16)))
    )
      throw new PlanError(
        "That date does not exist. Use a time such as 2027-03-01T15:00Z.",
      );
    return { kind: "post", revision, template: post[1], due };
  }
  const inspect = /^\/inspect ([a-z0-9_-]{1,36})$/.exec(text);
  if (inspect) return { kind: "inspect", revision, source: inspect[1] };
  if (/^\/(pay|post|inspect)\b/i.test(text))
    throw new PlanError(
      "Try /pay alias 1.00 reason, /post template or /inspect source.",
    );
}
export function ownerFor(op: Operation) {
  return op.kind === "payment"
    ? "banker"
    : op.kind === "post"
      ? "social"
      : "auditor";
}
function modeFor(op: Operation, p: OperationPolicy) {
  return op.kind === "post" ? (p.livePosts ? "live" : "sandbox") : p.mode;
}
function denyReason(state: State, p: OperationPolicy, op: Operation) {
  if (state.paused) return "Town paused.";
  const role = state.config.roles[ownerFor(op)];
  if (
    !role ||
    (op.kind === "inspect"
      ? role.access === "advice"
      : (role.access ?? "write") !== "write")
  )
    return op.kind === "inspect"
      ? "Inspection requires read access."
      : "This operation requires write access.";
  if (op.revision !== p.revision)
    return "Settings changed since this request. Submit a fresh request.";
  const { spent, posts } = daily(state.events, modeFor(op, p));
  if (op.kind === "payment") {
    const account = p.payees.find((a) => a.name === op.payee)?.account;
    const same = state.events.flatMap(({ receipt: r }) => {
      const x = r?.operation;
      return r &&
        r.mode === p.mode &&
        x?.kind === "payment" &&
        x.cents === op.cents &&
        // Two names can lead to one account, and a name can get a new account.
        (r.account && account
          ? r.account === account
          : x.payee === op.payee) &&
        x.reason === op.reason
        ? [r]
        : [];
    });
    // The money may already have moved. A crash during the request leaves it reserved.
    if (
      [...new Map(same.map((r) => [r.id, r])).values()].some((r) =>
        ["reserved", "uncertain"].includes(r.status),
      )
    )
      return "An identical payment has no confirmed outcome. Check Stripe first. To send it again, use a different reason.";
    if (same.some((r) => r.status === "reserved" && Date.now() - r.at < 60000))
      return "Duplicate payment request blocked.";
    if (!p.payees.some((a) => a.name === op.payee))
      return "Payee is not on the allowlist.";
    if (op.cents <= 0 || op.cents > p.perPayment)
      return "Transaction cap exceeded or amount invalid.";
    if (spent + op.cents > p.perDay) return "Daily spending cap exceeded.";
  }
  if (op.kind === "post") {
    if (!p.publish) return "Publishing is disabled.";
    if (!p.templates.some((t) => t.name === op.template))
      return "Template is not approved.";
    if (posts >= p.postsPerDay) return "Daily post cap reached.";
  }
}
const live = /^(?:sk|rk)_live_[a-zA-Z0-9]{8,}$/;
export function operations(
  store: Store,
  keys: ReturnType<typeof vault>,
  send: typeof fetch,
  env: NodeJS.ProcessEnv,
) {
  const { state, append } = store;
  const sources = new Map<string, string>();
  for (const pair of (env.CROFT_REVIEW_SOURCES ?? "").split(",")) {
    const at = pair.indexOf("=");
    if (at <= 0 || !URL.canParse(pair.slice(at + 1))) continue;
    const url = new URL(pair.slice(at + 1));
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      sources.set(pair.slice(0, at), url.href);
  }
  async function configure(input: unknown) {
    const p = policy.parse(input);
    if (keys.containsSecret(JSON.stringify(p)))
      throw new PlanError("Remove credentials from policy fields.");
    if (
      p.mode === "live" &&
      (!p.perPayment ||
        !p.perDay ||
        !p.payees.length ||
        !live.test(keys.secret("stripe")))
    )
      throw new PlanError(
        "Live transfers require a Stripe live key, positive caps and an allowlisted Connect account.",
      );
    if (
      p.publish &&
      (!p.templates.length ||
        !p.postsPerDay ||
        (p.livePosts && p.templates.some((t) => !configured(t, env, keys))))
    )
      throw new PlanError(
        "Set a post cap, approve a template and configure each selected destination for live use.",
      );
    await append({
      actor: "user",
      at: Date.now(),
      kind: "settings",
      policy: { ...p, revision: randomUUID() },
      text: "Bank and publishing settings updated · " + p.mode,
    });
  }
  async function readSource(op: { source: string }, signal: AbortSignal) {
    const url = sources.get(op.source);
    if (!url)
      throw new PlanError(
        "Choose an HTTPS source configured in CROFT_REVIEW_SOURCES.",
      );
    const res = await send(url, {
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!res.ok || !res.body)
      throw new PlanError("Could not read the approved source.");
    const reader = res.body.getReader();
    let text = "";
    const decoder = new TextDecoder();
    try {
      while (text.length < 200000) {
        const { value, done } = await reader.read();
        if (done) return { url, text: text + decoder.decode() };
        text += decoder.decode(value, { stream: true });
      }
      throw new PlanError("Source too large for review.");
    } finally {
      await reader.cancel();
    }
  }
  async function perform(task: Task, op: Operation, signal: AbortSignal) {
    const p = rules(state.events),
      at = Date.now(),
      actor = ownerFor(op);
    const account =
      op.kind === "payment"
        ? p.payees.find((a) => a.name === op.payee)?.account
        : undefined;
    const requestingRole = state.config.roles[actor];
    const duplicate = state.events.some((e) => e.receipt?.id === task.id);
    const receipt = (status: Receipt["status"], remote?: string): Receipt => ({
      id: task.id,
      mode: modeFor(op, p),
      requestedBy: "user",
      at,
      operation: op,
      status,
      ...(account ? { account } : {}),
      ...(remote ? { remote } : {}),
    });
    const entry = (
      status: Receipt["status"],
      text: string,
      remote?: string,
    ): Entry => ({
      at: Date.now(),
      actor,
      kind:
        op.kind === "payment"
          ? "ledger"
          : op.kind === "post"
            ? "social"
            : "security",
      text,
      ...(duplicate ? {} : { receipt: receipt(status, remote) }),
    });
    async function finish(
      status: Receipt["status"],
      text: string,
      remote?: string,
      risky = false,
    ) {
      const done = status === "complete";
      const final: Task = {
        ...task,
        status: done ? "Done" : "Blocked",
        steps: 1,
        result: text,
      };
      await append(
        entry(status, text, remote),
        {
          at: Date.now(),
          kind: done ? "message" : "error",
          actor,
          channel: "town",
          task: final,
          text,
        },
        ...(risky && p.pauseOnRisk
          ? [
              {
                kind: "control" as const,
                at: Date.now(),
                actor: "auditor" as const,
                text: "Security Auditor paused the town",
                paused: true,
              },
            ]
          : []),
      );
    }
    const reason = duplicate
      ? "This operation was already recorded. Review the ledger."
      : task.source || task.channel !== "town" || actor !== task.owner
        ? "Only local town commands can authorize this action."
        : denyReason(state, p, op);
    if (reason) return finish("denied", reason);
    await append({
      ...entry("reserved", "Reserved · " + op.kind),
      task: { ...task, status: "In Progress" },
    });
    if (
      signal.aborted ||
      state.paused ||
      rules(state.events) !== p ||
      state.config.roles[actor] !== requestingRole
    )
      return finish("failed", "Cancelled before dispatch.");
    let sent = false;
    try {
      if (op.kind === "inspect") {
        const { text } = await readSource(op, signal);
        const flagged = unsafe(withoutTags(text));
        return flagged
          ? finish(
              "denied",
              "Flagged an attempted instruction in " +
                op.source +
                ". Ignored the content.",
              undefined,
              true,
            )
          : finish(
              "complete",
              "No matching instruction patterns in " +
                op.source +
                ". Content remains untrusted.",
            );
      }
      const label =
        op.kind === "payment"
          ? "$" + (op.cents / 100).toFixed(2) + " to " + op.payee
          : (p.templates.find((t) => t.name === op.template)?.platform ??
              "discord") +
            " · " +
            op.template;
      if (modeFor(op, p) === "sandbox")
        return finish("complete", "Sandbox simulation · " + label);
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
      let res: Response;
      if (op.kind === "payment") {
        const key = keys.secret("stripe");
        if (!account || !live.test(key))
          return finish(
            "denied",
            "Missing Stripe account or live credentials.",
          );
        sent = true;
        res = await send("https://api.stripe.com/v1/transfers", {
          method: "POST",
          redirect: "error",
          signal: timeout,
          headers: {
            Authorization: "Bearer " + key,
            "Idempotency-Key": "croft-" + task.id,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            amount: String(op.cents),
            currency: "usd",
            destination: account,
            description: op.reason,
          }),
        });
      } else {
        const post = p.templates.find((t) => t.name === op.template);
        if (!post || !configured(post, env, keys))
          return finish("denied", "Destination unavailable.");
        sent = true;
        const id = await deliver(post, env, keys, send, timeout);
        if (!id || keys.containsSecret(id)) throw Error();
        return finish("complete", "Confirmed · " + label, id);
      }
      if (!res.ok) throw Error();
      const { id } = z
        .object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) })
        .parse(await res.json());
      if (keys.containsSecret(id)) throw Error();
      return finish("complete", "Confirmed · " + label, id);
    } catch (e) {
      return finish(
        sent ? "uncertain" : "failed",
        sent
          ? "Outcome unknown. Check the provider before any further action. The reservation remains active."
          : e instanceof PlanError
            ? e.message
            : "Operation interrupted or unavailable.",
      );
    }
  }
  return { configure, perform, readSource, sources: [...sources.keys()] };
}
