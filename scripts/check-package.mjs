// Installs the built package into an empty folder and uses it like a new user would.
// Run `pnpm build` and `pnpm package` first. Needs port 4310 free. Publishes nothing.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = mkdtempSync(join(tmpdir(), "croft-package-"));
const app = join(root, "app"),
  home = join(root, "home");
mkdirSync(app);
writeFileSync(join(app, "package.json"), '{"private":true}\n');
// A project's own .env must never reach Croft.
writeFileSync(join(app, ".env"), "CROFT_TELEGRAM=1\n");

function npm(args, cwd) {
  const result = spawnSync("npm " + args, {
    cwd,
    shell: true,
    encoding: "utf8",
  });
  if (result.status !== 0) throw Error("npm " + args + "\n" + result.stderr);
  return result.stdout;
}
const check = (ok, what) => {
  if (!ok) throw Error("Failed: " + what);
  console.log("✓ " + what);
};
const begun = Date.now();
npm(`pack --pack-destination "${root}"`, resolve("release/npm"));
const tarball = readdirSync(root).find((f) => f.endsWith(".tgz"));
npm(`install --no-audit --no-fund "${join(root, tarball)}"`, app);
console.log("Installed in " + Math.round((Date.now() - begun) / 1000) + " s");

const entry = join(app, "node_modules/croft-town/croft.js");
const env = { ...process.env, CROFT_HOME: home };
const launch = (...args) =>
  spawnSync(process.execPath, [entry, ...args], {
    cwd: app,
    env,
    encoding: "utf8",
    timeout: 30000,
  });
check(/^\d+\.\d+\.\d+/.test(launch("--version").stdout), "prints its version");
check(
  /^\d+\.\d+\.\d+/m.test(
    npm(
      `exec --yes --package "${join(root, tarball)}" -- croft-town --version`,
      app,
    ),
  ),
  "runs through npx",
);
check(launch("--help").stdout.includes("--no-open"), "prints help");

const town = spawn(process.execPath, [entry, "--no-open"], { cwd: app, env });
let log = "";
town.stdout.on("data", (d) => (log += d));
town.stderr.on("data", (d) => (log += d));
const base = "http://127.0.0.1:4310";
const get = (path) => fetch(base + path);
const post = (path, body) =>
  fetch(base + "/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-croft": "1" },
    body: JSON.stringify(body),
  });
async function until(test, what) {
  for (let i = 0; i < 120; i++) {
    if (town.exitCode !== null) throw Error("Croft stopped early\n" + log);
    if (await test().catch(() => false)) return check(true, what);
    await new Promise((done) => setTimeout(done, 250));
  }
  throw Error("Timed out: " + what + "\n" + log);
}
try {
  await until(async () => log.includes("Croft is ready"), "starts");
  const page = await (await get("/")).text();
  check(page.includes('id="root"'), "serves the app");
  check(
    (await get(/src="(\/assets\/[^"]+\.js)"/.exec(page)[1])).ok,
    "serves its script",
  );
  const again = launch("--no-open");
  check(
    again.status === 1 && again.stderr.includes("already in use"),
    "explains a second launch",
  );
  await post("messages", {
    channel: "town",
    text: "Write a hello-world Python script",
  });
  let task;
  await until(async () => {
    task = (await (await get("/api/state")).json()).tasks.find(
      (t) => t.status === "Done" && t.file,
    );
    return !!task;
  }, "finishes the offline demo");
  check(
    (await (await get("/api/files/" + task.id)).text()).includes("print("),
    "delivers the demo file",
  );
  const state = await (await get("/api/state")).json();
  check(
    !JSON.stringify(state.events).includes("TELEGRAM"),
    "ignores .env in the current folder",
  );
  for (const [path, name] of [
    ["plan", "chatgpt"],
    ["copilot", "copilot"],
  ]) {
    const { error } = await (await post(path + "/start", {})).json();
    check(
      error?.includes("croft-town add " + name),
      "says how to add " + name + " sign-in",
    );
  }
} finally {
  town.kill();
}
console.log("Package check passed. Test files are in " + root);
