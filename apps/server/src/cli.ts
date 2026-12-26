// Entry point of the published package. Built by scripts/package.mjs.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { config } from "dotenv";
import { snapshot } from "./backup";
import { runtimePackages, type RuntimeName } from "./runtimes";
import { address, serve } from "./serve";

const help = `Croft, a little town for AI agents on your computer.

  croft-town                        Start the town and open it in your browser
  croft-town --no-open              Start without opening a browser
  croft-town add chatgpt            Download ChatGPT sign-in (also: copilot, qwen)
  croft-town backup NEW_FOLDER      Back up a stopped town
  croft-town restore BACKUP NEW_HOME  Restore a backup into a new folder

Your town is stored in ~/.croft. Set CROFT_HOME to use another folder.
Optional settings go in the .env file inside that folder.`;

function open(url: string) {
  const [command, ...args] =
    process.platform === "win32"
      ? ["rundll32", "url.dll,FileProtocolHandler", url]
      : [process.platform === "darwin" ? "open" : "xdg-open", url];
  // The address is printed too, so a missing browser is not an error.
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}
/** Installs one exact, tested version from npm into the town's own folder. */
function add(home: string, name: RuntimeName, version: string) {
  const dir = join(home, "runtimes"),
    manifest = join(dir, "package.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(manifest)) writeFileSync(manifest, '{"private":true}\n');
  console.log("Downloading " + runtimePackages[name] + " " + version + "…");
  return new Promise<void>((done, fail) => {
    // npm is a script on Windows, so it needs a shell. Every word here is a constant.
    const child = spawn(
      "npm install --save-exact --no-audit --no-fund " +
        runtimePackages[name] +
        "@" +
        version,
      { cwd: dir, shell: true, stdio: "inherit" },
    );
    child.once("error", fail);
    child.once("close", (code) =>
      // A stopped download has no code at all.
      code === 0 ? done() : fail(Error("The download failed. Try again.")),
    );
  });
}
export async function run(
  args: string[],
  { version, runtimes }: { version: string; runtimes: Record<string, string> },
  web: string,
) {
  const home = resolve(process.env.CROFT_HOME || join(homedir(), ".croft"));
  const [mode, first, second] = args;
  if (args.includes("--help") || args.includes("-h")) return console.log(help);
  if (args.includes("--version") || args.includes("-v"))
    return console.log(version);
  if (mode === "add" && args.length === 2) {
    if (!first || !Object.hasOwn(runtimePackages, first)) throw Error(help);
    await add(home, first as RuntimeName, runtimes[first]);
    return console.log("Ready. Return to Croft and sign in.");
  }
  if (mode === "backup" && first && args.length === 2) {
    await snapshot(home, resolve(first), false);
    return console.log("Backup verified. Keep it private.");
  }
  if (mode === "restore" && first && second && args.length === 3) {
    await snapshot(resolve(first), resolve(second), true);
    return console.log(
      "Restored paused. Set CROFT_HOME to the new folder and review integrations.",
    );
  }
  if (args.some((a) => a !== "--no-open")) throw Error(help);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  // Read settings only from the town's own folder, never from wherever the command was run.
  config({ path: join(home, ".env"), quiet: true });
  process.env.CROFT_RUNTIMES = join(home, "runtimes");
  await serve(home, { ...process.env, CROFT_WEB: web });
  console.log(
    "Croft is ready at " + address + "\nPress Ctrl+C to stop the town.",
  );
  if (!args.includes("--no-open")) open(address);
}
