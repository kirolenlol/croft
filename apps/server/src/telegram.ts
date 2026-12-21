import { z } from "zod";
import type { Store } from "./store";
import type { scheduler } from "./scheduler";
import type { vault } from "./vault";
const updates = z.object({
  ok: z.literal(true),
  result: z.array(
    z.object({
      update_id: z.number().int(),
      message: z
        .object({
          date: z.number(),
          chat: z.object({ type: z.string(), id: z.number() }),
          from: z.object({ id: z.number(), is_bot: z.boolean() }).optional(),
          text: z.string().optional(),
        })
        .optional(),
    }),
  ),
});
export function telegram(
  store: Store,
  loop: ReturnType<typeof scheduler>,
  keys: ReturnType<typeof vault>,
  send: typeof fetch,
  env: NodeJS.ProcessEnv,
) {
  const user = env.TELEGRAM_USER_ID,
    token = keys.secret("telegram");
  const enabled =
    env.CROFT_TELEGRAM === "1" && !!token && !!user && /^\d+$/.test(user);
  const stop = new AbortController();
  let next =
    (store.state.events.findLast((e) => e.telegramUpdate !== undefined)
      ?.telegramUpdate ?? -1) + 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const error = (text: string) =>
    store.append({ at: Date.now(), kind: "error", actor: "town", text });
  async function call(method: string, body: object) {
    if (!enabled) throw Error("Disabled");
    const res = await send(
      "https://api.telegram.org/bot" + token + "/" + method,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        redirect: "error",
        body: JSON.stringify(body),
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(35000)]),
      },
    );
    if (!res.ok) throw Error("Telegram unavailable");
    return res.json() as Promise<unknown>;
  }
  async function receive() {
    if (!enabled || stop.signal.aborted || store.state.paused) return;
    const batch = updates.parse(
      await call("getUpdates", {
        offset: next,
        timeout: 20,
        limit: 20,
        allowed_updates: ["message"],
      }),
    );
    for (const u of batch.result) {
      if (stop.signal.aborted || store.state.paused) return;
      if (u.update_id < next) continue;
      const m = u.message,
        text = m?.text?.trim();
      if (
        m?.chat.type === "private" &&
        String(m.chat.id) === user &&
        String(m.from?.id) === user &&
        !m.from?.is_bot &&
        text &&
        m.date * 1000 >= Date.now() - 300000
      ) {
        if (
          text.length > 4000 ||
          keys.containsSecret(text) ||
          /^\/(pay|post|inspect)\b/i.test(text)
        )
          await error(
            "Telegram request rejected. Use a short, non-sensitive chat message.",
          );
        else
          await loop.enqueue("town", text, {
            source: "telegram",
            update: u.update_id,
          });
      }
      next = u.update_id + 1;
    }
  }
  async function deliver() {
    if (!enabled || stop.signal.aborted || store.state.paused) return;
    const task = store.state.tasks.findLast(
      (t) =>
        t.source === "telegram" &&
        t.telegramUser === user &&
        ["Done", "Needs Human", "Blocked"].includes(t.status) &&
        !store.state.events.some(
          (e) => e.telegramDelivery === t.id + "-" + t.status + "-" + t.steps,
        ),
    );
    if (!task) return;
    const text =
      (task.status === "Needs Human" ? task.human?.need : task.result) ||
      task.status;
    // Record before sending. Do not duplicate a reply after an uncertain network result.
    await store.append({
      at: Date.now(),
      kind: "sync",
      actor: "town",
      text: "Sending Telegram reply",
      telegramDelivery: task.id + "-" + task.status + "-" + task.steps,
    });
    if (keys.containsSecret(text) || stop.signal.aborted || store.state.paused)
      return;
    const answer = await call("sendMessage", {
      chat_id: user,
      text: (
        store.state.config.roles[task.owner]?.title +
        " · " +
        task.status +
        "\n" +
        text
      ).slice(0, 4000),
      link_preview_options: { is_disabled: true },
    });
    z.object({ ok: z.literal(true) }).parse(answer);
  }
  let failing = false;
  async function run() {
    try {
      await deliver();
      await receive();
      failing = false;
    } catch {
      if (!stop.signal.aborted && !failing)
        await error(
          "Telegram bridge unavailable. Check the bot token, polling and connection.",
        );
      failing = true;
    }
    if (!stop.signal.aborted) {
      timer = setTimeout(() => void run(), failing ? 30000 : 1000);
      timer.unref();
    }
  }
  return {
    receive,
    deliver,
    start() {
      if (enabled) void run();
      else if (env.CROFT_TELEGRAM === "1")
        void error("Configure TELEGRAM_USER_ID and TELEGRAM_BOT_TOKEN.");
    },
    close() {
      stop.abort();
      clearTimeout(timer);
    },
  };
}
