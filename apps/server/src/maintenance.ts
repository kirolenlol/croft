import "dotenv/config";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { snapshot } from "./backup";
const [mode, first, second] = process.argv.slice(2);
const home = resolve(process.env.CROFT_HOME || resolve(homedir(), ".croft"));
if (mode === "backup" && first) await snapshot(home, first, false);
else if (mode === "restore" && first && second)
  await snapshot(first, second, true);
else throw Error("Use pnpm backup NEW_FOLDER or pnpm restore BACKUP NEW_HOME");
console.log(
  mode === "backup"
    ? "Backup verified. Keep it private."
    : "Restored paused. Set CROFT_HOME to the new folder and review integrations.",
);
