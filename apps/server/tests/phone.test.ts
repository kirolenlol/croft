import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "../src/app";
import { temp } from "./helpers";
import { sample } from "@croft/shared";
test("Telegram accepts only the configured private user, delivers the answer once, and discards privileged commands", async (t) => {
  const replies: unknown[] = [];
  const msg = (id: number, user: number, text: string) => ({
    update_id: id,
    message: {
      date: Math.floor(Date.now() / 1000),
      chat: { type: "private", id: user },
      from: { id: user, is_bot: false },
      text,
    },
  });
  const { app, bridge, loop, store } = await build(
    temp(t),
    {
      CROFT_TELEGRAM: "1",
      TELEGRAM_USER_ID: "123",
      TELEGRAM_BOT_TOKEN: "bot-fixture",
    },
    async (url, init) => {
      if (String(url).endsWith("getUpdates"))
        return Response.json({
          ok: true,
          result: [
            msg(1, 222, sample),
            msg(2, 123, "/pay shop 1.00 supplies"),
            msg(3, 123, sample),
          ],
        });
      replies.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true });
    },
  );
  t.after(() => app.close());
  await bridge.receive();
  await bridge.receive();
  await loop.tick();
  await loop.tick();
  assert.equal(store.state.tasks.length, 1);
  assert.equal(store.state.tasks[0].status, "Done");
  assert.equal(store.state.tasks[0].source, "telegram");
  await bridge.deliver();
  await bridge.deliver();
  assert.equal(replies.length, 1);
  assert.match(JSON.stringify(replies), /hello.py/);
  assert.ok(!JSON.stringify(store.state).includes("bot-fixture"));
});
test("Phone access requires the configured Tailscale user and does not grant administrative routes or payment authority", async (t) => {
  const host = "croft.example.ts.net",
    user = "test@example.org";
  const { app, store } = await build(temp(t), {
    CROFT_TAILSCALE_HOST: host,
    CROFT_TAILSCALE_USER: user,
  });
  t.after(() => app.close());
  const post = (path: string, who: string) =>
    app.inject({
      url: "/api/" + path,
      method: "POST",
      headers: {
        host,
        origin: "https://" + host,
        "tailscale-user-login": who,
        "x-croft": "1",
      },
      payload: { channel: "town", text: "/pay shop 1.00 supplies" },
    });
  assert.equal((await post("messages", "bad")).statusCode, 403);
  assert.equal((await post("settings", user)).statusCode, 403);
  // Encoded paths reach the same routes, so they must meet the same rules.
  const encoded = (url: string, headers: Record<string, string>) =>
    app.inject({ url, method: "POST", headers, payload: { paused: true } });
  assert.equal(
    (
      await encoded("/%61pi/operations", {
        host,
        "tailscale-user-login": user,
        "x-croft": "1",
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (await encoded("/%61pi/pause", { host: "127.0.0.1:4310" })).statusCode,
    403,
  );
  assert.equal(store.state.paused, false);
  assert.equal((await post("messages", user)).statusCode, 200);
  assert.equal(store.state.tasks[0].source, "phone");
  assert.equal(store.state.tasks[0].operation, undefined);
});
