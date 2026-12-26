import { test } from "node:test";
import assert from "node:assert/strict";
import { providers } from "@croft/shared";
import { adapter, ApiFailure, replyMs } from "../src/providers";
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
test("An empty page does not hide later models, and a list without an end stops", async () => {
  const list = [
    { data: [{ id: "a" }], has_more: true, last_id: "a" },
    { data: [], has_more: true, last_id: "b" },
    { data: [{ id: "c" }] },
  ];
  const gap = adapter("anthropic", fakeKey, async () =>
    Response.json(list.shift()),
  );
  assert.deepEqual(await gap.listModels(), ["a", "c"]);
  let pages = 0;
  const long = adapter("anthropic", fakeKey, async () =>
    Response.json({
      data: [{ id: "m" + ++pages }],
      has_more: pages < 60,
      last_id: "m" + pages,
    }),
  );
  assert.equal((await long.listModels()).length, 60);
  // Asking twice for the same page brings nothing new.
  pages = 0;
  const stuck = adapter("anthropic", fakeKey, async () => {
    if (++pages > 2) return new Response("Too many requests", { status: 429 });
    return Response.json({
      data: pages === 1 ? [{ id: "a" }] : [],
      has_more: true,
      last_id: "a",
    });
  });
  assert.deepEqual(await stuck.listModels(), ["a"]);
  pages = 0;
  const endless = adapter("anthropic", fakeKey, async () => {
    if (++pages > 1000) throw Error("Endless list");
    return Response.json({ data: [], has_more: true, last_id: "p" + pages });
  });
  assert.deepEqual(await endless.listModels(), []);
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
    [
      "/api/subscription/v1/usage",
      "/api/subscription/v1/models",
      "/api/subscription/v1/chat/completions",
    ],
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
const tool = { name: "test", schema: {}, description: "test" };
type Body = {
  model: string;
  tools?: unknown;
  max_tokens?: number;
  max_completion_tokens?: number;
  reasoning_effort?: string;
  output_config?: { effort: string };
  response_format?: unknown;
};
/** Answers each request in turn and keeps what was sent. */
function script(...answers: ((body: Body) => Response)[]) {
  const sent: Body[] = [];
  const send: typeof fetch = async (_, init) => {
    sent.push(JSON.parse(String(init?.body)) as Body);
    return answers[sent.length - 1](sent.at(-1)!);
  };
  return { sent, send };
}
const refuse =
  (message: string, status = 400) =>
  () =>
    Response.json({ error: { message } }, { status });
const say =
  (content: string | null, finish_reason = "stop") =>
  () =>
    Response.json({
      choices: [{ message: { content }, finish_reason }],
      usage: { prompt_tokens: 50, completion_tokens: 30 },
    });
test("Thinking models are asked for little of it, and models that refuse the setting get the plain request", async () => {
  const older = script(
    refuse("Unsupported parameter: 'reasoning_effort'"),
    () =>
      Response.json({
        choices: [
          {
            message: { tool_calls: [{ function: { arguments: "{}" } }] },
            finish_reason: "tool_calls",
          },
        ],
      }),
  );
  const full = { ...req, max: 8192 };
  const used = await adapter("openai", fakeKey, older.send).toolCall(
    full,
    tool,
    false,
  );
  assert.equal(used.text, "{}");
  assert.deepEqual(
    older.sent.map((b) => [
      b.reasoning_effort,
      b.max_completion_tokens,
      !!b.tools,
    ]),
    [
      ["low", 8192, true],
      [undefined, 8192, true],
    ],
  );
  // The same refusal with the other status code some services use.
  const strict = script(refuse("reasoning_effort: invalid", 422), say("Hi"));
  assert.equal(
    (await adapter("kimi", fakeKey, strict.send).chat(full)).text,
    "Hi",
  );
  assert.deepEqual(
    strict.sent.map((b) => [b.reasoning_effort, b.max_tokens]),
    [
      ["low", 8192],
      [undefined, 8192],
    ],
  );
  // A smaller limit is the only other thing worth changing.
  const small = script(
    refuse("max_tokens: 8192 > 4096, the maximum for this model"),
    say("Hi"),
  );
  await adapter("deepseek", fakeKey, small.send).chat(full);
  assert.deepEqual(
    small.sent.map((b) => [b.reasoning_effort, b.max_tokens]),
    [
      ["low", 8192],
      [undefined, 4096],
    ],
  );
  // Claude 5.5 and later refuse a forced tool, whatever the thinking level.
  const claude = script(
    refuse('tool_choice: type "tool" and "any" are not supported'),
    () =>
      Response.json({
        type: "message",
        content: [
          { type: "thinking", thinking: "" },
          { type: "text", text: "{}" },
        ],
        stop_reason: "end_turn",
      }),
  );
  await adapter("anthropic", fakeKey, claude.send).toolCall(full, tool, false);
  assert.deepEqual(
    claude.sent.map((b) => [b.output_config?.effort, b.max_tokens, !!b.tools]),
    [
      ["low", 8192, true],
      ["low", 8192, false],
    ],
  );
  // Croft cannot know what a custom server accepts, so it adds nothing.
  const custom = script(say("Hi"));
  await adapter("compatible", "", custom.send, "http://127.0.0.1:1234/v1").chat(
    full,
  );
  assert.equal(custom.sent[0].reasoning_effort, undefined);
});
test("A service that ignores the tool is asked for JSON within the same limit", async () => {
  const s = script(say("I would assign the Coder."), say("{}"));
  const reply = await adapter("qwen", fakeKey, s.send).toolCall(
    { ...req, max: 8192 },
    tool,
    false,
  );
  assert.deepEqual(reply, { text: "{}", usage: { input: 100, output: 60 } });
  assert.deepEqual(
    s.sent.map((b) => [b.max_tokens, !!b.tools, !!b.response_format]),
    [
      [8192, true, false],
      [8162, false, true],
    ],
  );
  const stuck = script(say("No."), refuse("", 500));
  const first = await adapter("qwen", fakeKey, stuck.send).toolCall(
    { ...req, max: 8192 },
    tool,
    false,
  );
  assert.deepEqual(first, {
    text: "",
    usage: { input: 50, output: 30 },
    stop: "no-tool",
  });
});
test("Cut-off and declined replies keep their usage and say why", async () => {
  const usage = { input: 50, output: 30 };
  for (const [reason, stop] of [
    ["length", "length"],
    ["content_filter", "declined"],
  ])
    assert.deepEqual(
      await adapter("deepseek", fakeKey, script(say("Half", reason)).send).chat(
        req,
      ),
      { text: "", usage, stop },
    );
  for (const [reason, stop] of [
    ["max_tokens", "length"],
    ["refusal", "declined"],
  ])
    assert.deepEqual(
      await adapter("anthropic", fakeKey, async () =>
        Response.json({
          type: "message",
          content: [{ type: "text", text: "Half" }],
          stop_reason: reason,
          usage: { input_tokens: 50, output_tokens: 30 },
        }),
      ).chat(req),
      { text: "", usage, stop },
    );
});
test("A wrong key is called a wrong key, even where the service hides it", async () => {
  // xAI and Gemini answer 400 instead of 401.
  for (const id of ["xai", "gemini"] as const) {
    const s = script(refuse("Incorrect API key provided: " + fakeKey));
    await assert.rejects(
      adapter(id, fakeKey, s.send).toolCall(req, tool, false),
      (e) =>
        e instanceof ApiFailure &&
        e.status === 401 &&
        !e.message.includes(fakeKey),
    );
    assert.equal(s.sent.length, 1);
  }
  // These show their model list to anyone, so the key is checked first.
  for (const [id, check] of [
    ["openrouter", "https://openrouter.ai/api/v1/key"],
    ["nanogpt", "https://api.nano-gpt.com/api/subscription/v1/usage"],
    ["synthetic", "https://api.synthetic.new/v2/quotas"],
  ] as const) {
    let status = 401;
    const api = adapter(id, fakeKey, async (url, init) => {
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer " + fakeKey,
      );
      return String(url) === check
        ? new Response(null, { status })
        : Response.json({ data: [{ id: "model" }] });
    });
    await assert.rejects(api.listModels(), /Check your provider key/);
    // Any other trouble with the check never blocks a good key.
    for (status of [200, 404, 500])
      assert.deepEqual(await api.listModels(), ["model"]);
  }
});
test("Anthropic's empty balance and spend limit are not mistaken for a wrong model", async () => {
  for (const [said, shown] of [
    ["Your credit balance is too low to access the Anthropic API.", /credit/],
    ["You have reached your specified API usage limits.", /quota/],
  ] as const) {
    const s = script(refuse(said));
    await assert.rejects(
      adapter("anthropic", fakeKey, s.send).toolCall(req, tool, false),
      shown,
    );
    assert.equal(s.sent.length, 1);
  }
});
test("Slow, unreachable and unpaid services each get their own message", async () => {
  const down = async () => {
    throw new TypeError("fetch failed");
  };
  const slow = async () => {
    throw new DOMException("Timed out", "TimeoutError");
  };
  await assert.rejects(adapter("openai", fakeKey, slow).chat(req), /in time/);
  await assert.rejects(
    adapter("openai", fakeKey, down).chat(req),
    /Check your connection/,
  );
  await assert.rejects(
    adapter("deepseek", fakeKey, script(refuse("", 402)).send).chat(req),
    /credit/,
  );
  await assert.rejects(adapter("ollama", "", down).listModels(), /Start it/);
  await assert.rejects(
    adapter("ollama", "", script(refuse("", 404)).send).chat(req),
    /ollama pull/,
  );
  // Pause must stay a Pause.
  const paused = new AbortController();
  paused.abort();
  await assert.rejects(
    adapter("openai", fakeKey, async (_, init) => {
      init?.signal?.throwIfAborted();
      return new Response();
    }).chat({ ...req, signal: paused.signal }),
    (e) => !(e instanceof ApiFailure),
  );
  assert.ok(replyMs < 300000, "fetch gives up on its own after 300 seconds");
});
