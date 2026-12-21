import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestContext } from "node:test";
import type { Subscription } from "../src/providers/codex";
import { build } from "../src/app";

export const fakeKey = "secret-fixture-provider";
export function temp(t: TestContext, close?: () => Promise<void>) {
  const root = resolve(process.env.CROFT_TEST_DIR || tmpdir());
  const path = mkdtempSync(join(root, "croft-test-"));
  t.after(async () => {
    await close?.();
  });
  return path;
}
export async function setup(
  t: TestContext,
  send: typeof fetch = async () => {
    throw Error("Unexpected request");
  },
  plan?: Subscription,
) {
  const home = temp(t, async () => {
    await instance.app.close();
  });
  const instance = await build(home, {}, send, plan);

  const post = (route: string, payload: object) =>
    instance.app.inject({
      method: "POST",
      url: "/api/" + route,
      headers: { "x-croft": "1" },
      payload,
    });
  return { ...instance, home, post };
}
export function openReply(args: object) {
  return Response.json({
    choices: [
      {
        finish_reason: "tool_calls",
        message: {
          content: null,
          tool_calls: [{ function: { arguments: JSON.stringify(args) } }],
        },
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 30 },
  });
}
export const route = {
  action: "assign",
  message: "Primary Coder, please handle this.",
  brief: "Write a hello world Python script.",
};
export const file = {
  name: "hello.py",
  contents: 'print("Hello, world!")\n',
  message: "Ready for download.",
};
