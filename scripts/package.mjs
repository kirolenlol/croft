// Builds the npm package in release/npm. Run `pnpm build` first. Publishes nothing.
import { build } from "esbuild";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const out = "release/npm";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const root = read("package.json"),
  server = read("apps/server/package.json");
if (!existsSync("apps/web/dist/index.html"))
  throw Error("Run pnpm build first.");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Exactly the dependency versions the tests ran with.
const pinned = (list = {}) =>
  Object.fromEntries(
    Object.keys(list)
      .filter((name) => !name.startsWith("@croft/"))
      .map((name) => [
        name,
        read(join("apps/server/node_modules", name, "package.json")).version,
      ]),
  );
const dependencies = pinned(server.dependencies),
  optional = pinned(server.optionalDependencies);
// Large sign-in tools are downloaded on request by `croft-town add`. Same names as runtimes.ts.
const runtimes = {
  chatgpt: dependencies["@openai/codex"],
  copilot: dependencies["@microsoft/copilot-sdk"],
  qwen: optional["@qwen-code/qwen-code"],
};
for (const [name, version] of Object.entries(runtimes))
  if (!version) throw Error("Missing version for " + name);
delete dependencies["@openai/codex"];
delete dependencies["@microsoft/copilot-sdk"];
await build({
  entryPoints: ["apps/server/src/cli.ts"],
  outfile: join(out, "cli.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: Object.keys(dependencies).flatMap((n) => [n, n + "/*"]),
});
// Checks the Node version before loading anything that needs it.
writeFileSync(
  join(out, "croft.js"),
  `#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error("Croft needs Node.js 22.13 or later. You have " + process.versions.node + ". Get it from https://nodejs.org");
  process.exit(1);
}
const { version, croftRuntimes: runtimes } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const { run } = await import("./cli.js");
run(process.argv.slice(2), { version, runtimes }, fileURLToPath(new URL("./web", import.meta.url))).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
`,
);
cpSync("apps/web/dist", join(out, "web"), { recursive: true });
cpSync("LICENSE", join(out, "LICENSE"));
// The web app is bundled, so its fonts' licenses travel with it.
const web = createRequire(join(process.cwd(), "apps/web/package.json"));
for (const font of ["fraunces", "nunito"])
  cpSync(
    web.resolve(`@fontsource-variable/${font}/LICENSE`),
    join(out, "web", `${font}-LICENSE.txt`),
  );
cpSync("docs/npm.md", join(out, "README.md"));
writeFileSync(
  join(out, "package.json"),
  JSON.stringify(
    {
      name: "croft-town",
      version: root.version,
      description: root.description,
      keywords: root.keywords,
      license: "MIT",
      homepage: "https://github.com/kirolenlol/croft#readme",
      repository: {
        type: "git",
        url: "git+https://github.com/kirolenlol/croft.git",
      },
      bugs: "https://github.com/kirolenlol/croft/issues",
      type: "module",
      bin: { "croft-town": "croft.js" },
      engines: root.engines,
      dependencies,
      croftRuntimes: runtimes,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Built croft-town ${root.version} in ${out}`);
