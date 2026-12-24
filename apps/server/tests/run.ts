import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
// A native SQLite handle can outlive client.close() on Windows. Remove fixtures
// only after all test workers have exited and released their handles.
const parent = resolve(tmpdir());
const root = mkdtempSync(join(parent, "croft-suite-"));
const dir = resolve("apps/server/tests");
try {
  const files = process.argv.includes("--ui")
    ? [join(dir, "browser.ts")]
    : process.argv.includes("--soak")
      ? [join(dir, "endurance.ts")]
      : readdirSync(dir)
          .filter((f) => f.endsWith(".test.ts"))
          .map((f) => join(dir, f));
  const run = spawnSync(
    process.execPath,
    ["--import", "tsx", "--test", ...files],
    { stdio: "inherit", env: { ...process.env, CROFT_TEST_DIR: root } },
  );
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
} finally {
  if (dirname(resolve(root)) === parent)
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
