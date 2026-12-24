import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright";
import { setup, fakeKey, file, route, openReply } from "./helpers";

test("Town UI, one-key setup, Pause, board delivery and direct messages", async (t) => {
  const { app, loop, store } = await setup(t, async (url, init) => {
    if (String(url).endsWith("/models"))
      return Response.json({
        data: String(url).includes("opencode.ai")
          ? [
              { id: "gemini-embedding-test", type: "embedding" },
              { id: "gemini-chat-test", type: "chat" },
            ]
          : [{ id: "fixture-chat" }],
      });
    if (String(init?.body).includes("website_stage"))
      return openReply({
        message: "Bakery draft reviewed",
        html: '<title>Bakery</title><link href="style.css"><main>Bakery</main><script src="script.js"></script>',
        css: "main{color:brown}",
        js: "console.log('ready')",
        approved: true,
      });
    if (String(init?.body).includes('"stream":true')) {
      const frames = [
        {
          choices: [
            { delta: { content: "Ready to help!" }, finish_reason: "stop" },
          ],
        },
        { choices: [], usage: { prompt_tokens: 17, completion_tokens: 4 } },
      ];
      return new Response(
        frames.map((f) => "data: " + JSON.stringify(f) + "\n\n").join(""),
      );
    }
    return openReply(
      String(init?.body).includes("route_request") ? route : file,
    );
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  loop.start();
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    // GPU-less Linux runners: route WebGL through ANGLE on SwiftShader so headless
    // Chrome keeps producing frames (clicks and screenshots wait for one).
    args: process.env.CI
      ? [
          "--enable-unsafe-swiftshader",
          "--use-gl=angle",
          "--use-angle=swiftshader",
          "--ignore-gpu-blocklist",
        ]
      : ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
      // CI runners have no GPU; continuous software rendering starves the page.
      reducedMotion: process.env.CI ? "reduce" : "no-preference",
    });
    const errors: string[] = [];
    page.on("pageerror", (err) => {
      errors.push(err.message);
      console.error("pageerror:", err.message);
    });
    // Software WebGL on GPU-less CI runners draws frames slowly.
    page.setDefaultTimeout(process.env.CI ? 60000 : 15000);
    // Keep the scene independent of the runner clock: night mode adds lights and
    // particles that starve the main thread under software rendering on CI.
    await page.addInitScript(() =>
      localStorage.setItem(
        "croft.look",
        JSON.stringify({ light: "sunset", weather: "clear", sound: false }),
      ),
    );
    const click = (title: string) =>
      page.getByTitle(title, { exact: true }).click();
    await page.goto(url);
    await page.waitForFunction(
      () =>
        (document.getElementById("tag-mayor")?.getBoundingClientRect().x ?? 0) >
        0,
    );
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (process.env.CROFT_SCREENSHOT === "1")
      await page.screenshot({ path: "docs/town.png" });
    await click("Getting started");
    await page.getByText("Explore the town", { exact: true }).click();
    await page.locator("#tag-postmaster").waitFor();
    await page.waitForFunction(() =>
      document.getElementById("tag-qa")?.style.transform.includes("translate"),
    );
    assert.equal(await page.locator(".tag.mini").count(), 13);
    if (process.env.CROFT_SCREENSHOT === "1")
      await page.screenshot({ path: ".local/map.png" });
    await click("Return to district");
    await click("Next district");
    await page.locator("#tag-banker").click();
    await page
      .getByLabel("Private note for this villager")
      .fill("Copper pencils");
    await page.getByText("Save note", { exact: true }).click();
    await page
      .locator("section")
      .getByText("Copper pencils", { exact: true })
      .waitFor();
    await click("Close");
    await click("Previous district");
    await click("Settings");
    await page.getByText("Subscription", { exact: true }).click();
    await page.getByText("Sign in with ChatGPT", { exact: true }).waitFor();
    await page.route("**/api/copilot/status", (route) =>
      route.fulfill({
        json: {
          connected: true,
          pending: false,
          models: ["other-model", "claude-test"],
        },
      }),
    );
    await page.getByLabel("Subscription provider").selectOption("gemini");
    await page.getByText("Use OpenCode Go", { exact: true }).click();
    await page.getByLabel("Plan key").fill(fakeKey);
    await page.getByText("Connect & load models").click();
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLInputElement>('input[list="model-options"]')
          ?.value === "gemini-chat-test",
    );
    await page.getByLabel("Subscription provider").selectOption("claude");
    await page.getByText("Use Claude for selection").click();
    assert.equal(await page.getByLabel("Model ID").inputValue(), "claude-test");
    await page.getByText("Anthropic API", { exact: true }).click();
    assert.equal(
      await page.getByLabel("Provider", { exact: true }).inputValue(),
      "anthropic",
    );
    await page.getByLabel("Provider", { exact: true }).selectOption("openai");
    await page.getByLabel("Use for").selectOption("all");
    await page.getByLabel("API key").fill(fakeKey);
    await page.getByText("Connect & load models").click();
    // The field is a <select> until the connection switches the provider to an API source.
    const models = page.getByLabel("Model ID").and(page.locator("input"));
    await models.first().waitFor();
    await models.first().fill("fixture-chat");
    assert.equal(await models.last().inputValue(), "fixture-chat");
    await page.getByText("Save settings").click();
    await page.locator(".demo").waitFor({ state: "detached" });
    await click("Pause");
    await page.locator(".suggest").click();
    await click("Send message");
    await page.getByText("Queued while paused").waitFor();
    await click("Resume");
    await page.getByText("hello.py", { exact: true }).waitFor();
    await click("Board");
    await page
      .locator("section")
      .filter({ hasText: "hello.py" })
      .getByText("Done", { exact: true })
      .first()
      .waitFor();
    const [result] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".modal a").first().click(),
    ]);
    assert.equal(result.suggestedFilename(), "hello.py");
    assert.equal(await readFile(await result.path(), "utf8"), file.contents);
    await click("Close");
    await click("Bank");
    await page.getByLabel("Per payment ($)").fill("1");
    await page.getByLabel("Per day ($)").fill("2");
    await page.getByText("Add payee", { exact: true }).click();
    await page.getByLabel("Alias", { exact: true }).fill("studio");
    await page.getByLabel("Connect account").fill("acct_1234");
    await page.getByText("Save bank and publishing settings").click();
    await page.getByText("$2.00 remaining").waitFor();
    await click("Close");
    await page.locator("textarea").fill("/pay studio 1.00 test");
    await click("Send message");
    await page
      .getByText("Sandbox simulation · $1.00 to studio", { exact: true })
      .first()
      .waitFor();
    await click("Activity");
    await page
      .getByText(/260 tok/)
      .first()
      .waitFor();
    await click("Close");
    for (const id of ["coder", "mayor"]) {
      await page.locator("#tag-" + id).click();
      await page.locator(".modal .primary").click();
      await page.locator("textarea").fill("Hi");
      await click("Send message");
      await page
        .locator("article .speech")
        .filter({ hasText: "Ready to help!" })
        .waitFor();
    }
    assert.equal(
      store.state.events.filter((e) => e.kind === "usage").length,
      4,
    );
    await click("Villagers");
    assert.equal(await page.locator(".member").count(), 13);
    await click("Clone Researcher");
    await page.getByLabel("Role title").fill("Bookkeeper");
    await page.getByText("Create villager", { exact: true }).click();
    await click("Chat with Bookkeeper");
    await page
      .locator(
        "#tag-" +
          Object.keys(store.state.config.roles).find((id) =>
            id.startsWith("custom-"),
          ),
      )
      .waitFor();
    await page.locator("textarea").fill("Hello");
    await click("Send message");
    await page
      .locator("article .speech")
      .filter({ hasText: "Ready to help!" })
      .waitFor();
    const custom = Object.keys(store.state.config.roles).find((id) =>
      id.startsWith("custom-"),
    );
    assert.equal(
      store.state.events.findLast((e) => e.kind === "message")?.actor,
      custom,
    );
    await click("Villagers");
    await page.getByText("Town Archive", { exact: true }).click();
    await page.locator(".modal a").first().waitFor();
    assert.equal(await page.getByText("Copper pencils").count(), 0);
    await page.getByLabel("Shared note").fill("Town colours");
    await page.getByText("Save note", { exact: true }).click();
    await page
      .locator("section")
      .getByText("Town colours", { exact: true })
      .waitFor();
    await click("Close");
    await page.route("**/api/plan/status", (route) =>
      route.fulfill({
        json: {
          connected: true,
          plan: "plus",
          models: ["plan-choice"],
          pending: false,
        },
      }),
    );
    await click("Settings");
    await page.getByText("Subscription", { exact: true }).click();
    await page.getByText("Use ChatGPT for selection", { exact: true }).click();
    assert.equal(await page.getByLabel("Model ID").inputValue(), "plan-choice");
    assert.equal(await page.getByLabel("API key").count(), 0);
    await click("Close");
    await store.append({
      actor: "postmaster",
      at: Date.now(),
      kind: "human",
      text: "Needs human",
      task: {
        id: "inbox-fixture",
        channel: "town",
        title: "Check build",
        owner: "postmaster",
        status: "Needs Human",
        steps: 2,
        human: {
          need: "Confirm test environment",
          why: "Requires a human account",
          at: Date.now(),
          resumeOwner: "mayor",
        },
      },
    });
    await click("Inbox");
    await page.getByText("Confirm test environment", { exact: true }).waitFor();
    await page.getByLabel("Note for the town").fill("Checked");
    await page.getByText("Mark done", { exact: true }).click();
    await page.getByText("Nothing needs you right now.").waitFor();
    await click("Close");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTitle("Pause").waitFor();
    await page.getByText("Everyone", { exact: true }).click();
    await page
      .locator(".composer textarea")
      .fill("Write a hello-world Python script");
    await click("Send message");
    await page.waitForFunction(
      () => document.querySelectorAll("article a").length >= 2,
    );
    await click("Settings");
    await page.getByLabel("Lighting").selectOption("night");
    await page.getByLabel("Weather").selectOption("snow");
    await click("Close");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    if (process.env.CROFT_SCREENSHOT === "1")
      await page.screenshot({ path: ".local/mobile.png" });
    await page
      .locator(".composer textarea")
      .fill("Build a website for a bakery");
    await click("Send message");
    for (const name of ["index.html", "style.css", "script.js"])
      await page
        .locator("article")
        .getByText(name, { exact: true })
        .waitFor({ timeout: 30000 });
    await click("Board");
    await page
      .locator(".modal")
      .getByText("script.js", { exact: true })
      .waitFor();
    assert.deepEqual(errors, []);
  } catch (error) {
    // Diagnostics for CI, where the browser cannot be watched.
    const page = browser.contexts()[0]?.pages()[0];
    if (page && !page.isClosed()) {
      const text = await page
        .evaluate(() => document.body.innerText)
        .catch(() => "");
      console.error("Visible text:", text.slice(0, 1500));
      console.error(
        "Titles:",
        await page
          .evaluate(() =>
            JSON.stringify({
              url: location.href,
              titles: [...document.querySelectorAll("[title]")].map((e) =>
                e.getAttribute("title"),
              ),
              controls:
                document
                  .querySelector(".mapControls")
                  ?.outerHTML.slice(0, 800) ?? "missing",
            }),
          )
          .catch((e: Error) => e.message),
      );
      await page
        .screenshot({ path: "test-results/ui-failure.png" })
        .catch((e: Error) => console.error("Screenshot failed:", e.message));
    }
    throw error;
  } finally {
    await browser.close();
  }
});
