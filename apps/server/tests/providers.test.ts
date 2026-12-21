import { test } from "node:test";
import assert from "node:assert/strict";
import { providers } from "@croft/shared";
import { adapter } from "../src/providers";
import { fakeKey } from "./helpers";
const req = {
  user: "Hi",
  system: "Reply",
  model: "test",
  max: 100,
  signal: new AbortController().signal,
};
for (const id of providers) {
  test(id + " streaming normalizes deltas and totals", async () => {
    const frames =
      id !== "anthropic" && id !== "minimax"
        ? [
            { choices: [{ delta: { content: "Hi" } }] },
            { choices: [{ finish_reason: "stop", delta: {} }] },
            { choices: [], usage: { prompt_tokens: 20, completion_tokens: 1 } },
          ]
        : [
            {
              type: "message_start",
              message: { usage: { input_tokens: 20, output_tokens: 0 } },
            },
            { type: "content_block_delta", delta: { text: "Hi" } },
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { output_tokens: 1 },
            },
          ];
    const api = adapter(
      id,
      fakeKey,
      async () =>
        new Response(
          frames.map((f) => "data: " + JSON.stringify(f) + "\r\n\r\n").join(""),
        ),
      "https://example.com/v1",
    );
    let seen = "";
    const result = await api.stream(req, (chunk) => {
      seen += chunk;
    });
    assert.equal(seen, "Hi");
    assert.deepEqual(result, { text: "Hi", usage: { input: 20, output: 1 } });
  });
  test(id + " retries a rejected tool with JSON output", async () => {
    let count = 0;
    const api = adapter(
      id,
      fakeKey,
      async (_, init) => {
        if (count++ === 0) return new Response(null, { status: 400 });
        assert.match(String(init?.body), /JSON schema/);
        return Response.json(
          id !== "anthropic" && id !== "minimax"
            ? {
                choices: [
                  { message: { content: "{}" }, finish_reason: "stop" },
                ],
              }
            : {
                type: "message",
                content: [{ type: "text", text: "{}" }],
                stop_reason: "end_turn",
              },
        );
      },
      "https://example.com/v1",
    );
    assert.equal(
      (
        await api.toolCall(
          req,
          { name: "test", schema: {}, description: "test" },
          false,
        )
      ).text,
      "{}",
    );
    assert.equal(count, 2);
  });
}
test("Discovery paginates and deduplicates", async () => {
  const api = adapter("anthropic", fakeKey, async (url) =>
    Response.json(
      String(url).includes("after_id")
        ? { data: [{ id: "a" }, { id: "b" }] }
        : { data: [{ id: "b" }], has_more: true, last_id: "b" },
    ),
  );
  assert.deepEqual(await api.listModels(), ["a", "b"]);
});
test("Provider errors never include the raw error body", async () => {
  const api = adapter(
    "openai",
    fakeKey,
    async () => new Response(fakeKey, { status: 401 }),
  );
  await assert.rejects(
    api.chat(req),
    (e) => e instanceof Error && !e.message.includes(fakeKey),
  );
});
test("NanoGPT uses only plan endpoints and custom subscription endpoints reject insecure hosts", async () => {
  const urls: string[] = [];
  const api = adapter("nanogpt", fakeKey, async (url) => {
    urls.push(String(url));
    return Response.json(
      String(url).endsWith("models")
        ? { data: [{ id: "available" }] }
        : {
            choices: [{ message: { content: "Hello" }, finish_reason: "stop" }],
          },
    );
  });
  assert.deepEqual(await api.listModels(), ["available"]);
  await api.chat(req);
  assert.deepEqual(
    urls.map((url) => new URL(url).pathname),
    ["/api/subscription/v1/models", "/api/subscription/v1/chat/completions"],
  );
  assert.throws(() =>
    adapter("planEndpoint", fakeKey, fetch, "http://untrusted.example/v1"),
  );
});
test("Go identifies Croft and keeps its session across model discovery and chat", async () => {
  const urls: string[] = [];
  const api = adapter(
    "opencode",
    fakeKey,
    async (url, init) => {
      urls.push(String(url));
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("x-opencode-session"), "test-session");
      assert.match(headers.get("user-agent")!, /^Croft\//);
      return Response.json(
        urls.length === 1
          ? {
              data: [
                { id: "chat", type: "chat" },
                { id: "other", type: "decision" },
              ],
            }
          : {
              choices: [{ message: { content: "Hi" }, finish_reason: "stop" }],
            },
      );
    },
    undefined,
    "test-session",
  );
  assert.deepEqual(await api.listModels(), ["chat"]);
  await api.chat(req);
  assert.deepEqual(urls, [
    "https://opencode.ai/inference/go/v1/models",
    "https://opencode.ai/inference/go/openai/v1/chat/completions",
  ]);
});
