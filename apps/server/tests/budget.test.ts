import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, type State, type Usage } from "@croft/shared";
import { budgetError } from "../src/budget";
import { fakeKey, setup } from "./helpers";
const cost: Usage = {
  model: "test",
  provider: "openai",
  usd: 1,
  input: 7000,
  output: 3000,
  estimated: false,
};
for (const who of ["mayor", "town"] as const)
  for (const key of [
    "dailyUsd",
    "monthlyUsd",
    "dailyTokens",
    "monthlyTokens",
  ] as const) {
    test(
      who +
        " " +
        key +
        " checks existing spend plus reservations and resets in UTC",
      () => {
        const now = Date.UTC(2025, 1, 1);
        const config = defaults();
        config.limits[who][key] = key.endsWith("Usd") ? 1.5 : 15000;
        const state: State = {
          config,
          paused: false,
          tasks: [],
          keys: { anthropic: false, openai: true },
          notion: { connected: false },
          events: [
            { kind: "usage", actor: "mayor", text: "", at: now, usage: cost },
          ],
        };
        assert.ok(budgetError(state, "mayor", cost, now));
        assert.equal(
          budgetError(state, "mayor", cost, Date.UTC(2025, 2, 1)),
          undefined,
        );
        if (who === "town") assert.ok(budgetError(state, "coder", cost, now));
      },
    );
  }
test("Refuse before sending any paid request", async (t) => {
  let calls = 0;
  const { store, loop, post } = await setup(t, async () => {
    calls++;
    return Response.json({ data: [] });
  });
  await post("models", { provider: "openai", key: fakeKey });
  const config = defaults();
  config.models.mayor.provider = "openai";
  config.limits.town.dailyUsd = 0.000001;
  await post("settings", config);
  await loop.enqueue("town", "Hi");
  await loop.tick();
  await loop.tick();
  assert.equal(calls, 1);
  assert.equal(store.state.tasks[0].status, "Blocked");
  assert.match(store.state.events.at(-1)!.text, /daily budget/);
});
