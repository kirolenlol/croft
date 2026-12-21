import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaults, sample, totals, type Provider } from "@croft/shared";
import { fakeKey, file, openReply, route, setup } from "./helpers";
import { build } from "../src/app";
import { vault } from "../src/vault";

for (const provider of ["openai", "anthropic"] as Provider[]) {
  test(
    "One " + provider + " key powers a complete Mayor → Coder delivery",
    async (t) => {
      let calls = 0;
      const { post, app, home, store, loop } = await setup(
        t,
        async (url, init) => {
          const headers = new Headers(init?.headers);
          assert.ok(
            headers.get("authorization")?.includes(fakeKey) ||
              headers.get("x-api-key") === fakeKey,
          );
          if (String(url).endsWith("/models"))
            return Response.json({ data: [{ id: "test-model" }] });
          const body = String(init?.body);
          assert.ok(!body.includes(fakeKey));
          assert.ok(body.includes(calls ? "write_file" : "route_request"));
          assert.ok(body.includes(sample));
          const input = calls++ ? file : route;
          return provider === "openai"
            ? openReply(input)
            : Response.json({
                type: "message",
                stop_reason: "tool_use",
                content: [{ type: "tool_use", input }],
                usage: { input_tokens: 100, output_tokens: 30 },
              });
        },
      );
      const r = await post("models", { provider, key: fakeKey });
      assert.deepEqual(r.json(), { models: ["test-model"] });
      assert.equal(vault(home, {}).get(provider), fakeKey);
      assert.ok(!readFileSync(join(home, provider + ".enc")).includes(fakeKey));
      const config = defaults();
      for (const m of Object.values(config.models)) {
        m.provider = provider;
        m.model = "test-model";
      }
      assert.equal((await post("settings", config)).statusCode, 200);
      const { id } = (
        await post("messages", { channel: "town", text: sample })
      ).json<{ id: string }>();
      await loop.tick();
      const { state } = store;
      assert.equal(state.tasks[0].owner, "coder");
      assert.equal(state.tasks[0].status, "Todo");
      await loop.tick();
      await loop.tick();
      assert.equal(calls, 2);
      assert.equal(state.tasks[0].status, "Done");
      assert.equal(state.tasks[0].file, "hello.py");
      assert.deepEqual(totals(state.events, "town"), {
        tokens: 260,
        usd: 0.0015,
      });
      assert.equal(totals(state.events, "coder").usd, 0.00075);
      assert.equal(
        readFileSync(join(home, "workspace", id, "hello.py"), "utf8"),
        file.contents,
      );
      const download = await app.inject({ url: "/api/files/" + id });
      assert.equal(download.body, file.contents);
      assert.match(
        download.headers["content-disposition"] as string,
        /attachment/,
      );
      assert.equal(
        (await app.inject({ url: "/api/state" })).body.includes(fakeKey),
        false,
      );
      assert.equal(
        (await post("messages", { text: fakeKey, channel: "town" })).statusCode,
        400,
      );
      await app.close();
      const reopened = await build(home);
      try {
        assert.equal(reopened.store.state.tasks[0].status, "Done");
        assert.deepEqual(reopened.store.state.events, state.events);
      } finally {
        await reopened.app.close();
      }
    },
  );
}
test("Untrusted origins, hosts and simple form posts cannot control the town", async (t) => {
  const { app } = await setup(t);
  for (const headers of [
    { origin: "https://example.org", "x-croft": "1" },
    { host: "evil.test", "x-croft": "1" },
    {},
  ]) {
    const res = await app.inject({
      method: "POST",
      url: "/api/pause",
      headers,
      payload: { paused: true },
    });
    assert.equal(res.statusCode, 403);
  }
});
