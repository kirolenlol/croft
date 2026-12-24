import "dotenv/config";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { address, serve } from "./serve";
try {
  await serve(
    resolve(process.env.CROFT_HOME || resolve(homedir(), ".croft")),
    process.env,
  );
  console.log("Croft is ready at " + address);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
