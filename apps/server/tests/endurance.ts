import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { defaults } from "@croft/shared";
import { snapshot } from "../src/backup";
import { build } from "../src/app";
import { fakeKey, file, openReply, route, temp } from "./helpers";

test("Recovery after outages, quota errors, restarts and restore", async (t) => {
  const home = temp(t);
  const seconds = Number(process.env.CROFT_SOAK_SECONDS ?? 120);
  assert.ok(Number.isFinite(seconds) && seconds >= 1);
  let attempts = 0,
    outages = 0,
    quotas = 0,
    restarts = 0;
  // The test runner holds messages until the end, so a long run also writes to a file.
  const report = (counts: object) => {
    const line = JSON.stringify({ at: new Date().toISOString(), ...counts });
    t.diagnostic(line);
    if (process.env.CROFT_SOAK_LOG)
      appendFileSync(process.env.CROFT_SOAK_LOG, line + "\n");
  };
  const start = () =>
    build(home, { OPENAI_API_KEY: fakeKey }, async (_, init) => {
      attempts++;
      if (attempts % 17 === 0) {
        outages++;
        throw new TypeError("offline");
      }
      if (attempts % 13 === 0) {
        quotas++;
        return new Response(null, { status: 429 });
      }
      return openReply(
        String(init?.body).includes("route_request") ? route : file,
      );
    });
  let town = await start();
  t.after(() => town.app.close());
  const config = defaults();
  for (const id of ["mayor", "coder"] as const) {
    config.models[id].provider = "openai";
    config.models[id].model = "fixture";
  }
  for (const limit of Object.values(config.limits))
    Object.assign(limit, {
      dailyTokens: 1e9,
      monthlyTokens: 1e9,
      dailyUsd: 10000,
      monthlyUsd: 10000,
    });
  assert.equal(
    (
      await town.app.inject({
        method: "POST",
        url: "/api/settings",
        headers: { "x-croft": "1" },
        payload: config,
      })
    ).statusCode,
    200,
  );
  const ids = new Set<string>();
  const began = Date.now();
  do {
    const id = await town.loop.enqueue(
      "town",
      "Write hello-world Python example " + ids.size,
    );
    ids.add(id);
    for (let j = 0; j < 6; j++) {
      await town.loop.tick();
      const task = town.store.state.tasks.find((t) => t.id === id)!;
      if (task.status === "Done") break;
      if (task.status === "Needs Human")
        await town.loop.resolve(id, "Network restored", false);
    }
    assert.equal(
      town.store.state.tasks.find((t) => t.id === id)?.status,
      "Done",
    );
    if (ids.size % 20 === 0) {
      await town.app.close();
      town = await start();
      restarts++;
      assert.equal(
        town.store.state.tasks.filter((t) => ids.has(t.id)).length,
        ids.size,
      );
    }
    // Bound storage and replay work on multi-day runs while exercising idle ticks.
    const wake =
      Date.now() + Math.max(350, Math.floor((seconds * 1000) / 1440));
    do {
      await sleep(Math.min(10000, Math.max(0, wake - Date.now())));
      await town.loop.tick();
    } while (Date.now() < wake);
    if (ids.size % 20 === 0)
      report({
        tasks: ids.size,
        attempts,
        outages,
        quotas,
        restarts,
        memoryMb: Math.round(process.memoryUsage().rss / 1e6),
      });
  } while (Date.now() - began < seconds * 1000 || ids.size < 20);
  await town.loop.pause(true);
  const backup = join(home, "saved"),
    restore = join(home, "recovered");
  await snapshot(home, backup, false);
  await snapshot(backup, restore, true);
  const recovered = await build(restore);
  t.after(() => recovered.app.close());
  assert.ok(recovered.store.state.paused);
  for (const id of ids)
    assert.equal(
      (await recovered.app.inject("/api/files/" + id)).body,
      file.contents,
    );
  assert.equal(
    recovered.store.state.events.filter((e) => e.kind === "usage").length,
    attempts,
  );
  assert.ok(quotas && outages && restarts);
  report({
    passed: true,
    tasks: ids.size,
    attempts,
    outages,
    quotas,
    restarts,
    seconds: (Date.now() - began) / 1000,
  });
});
