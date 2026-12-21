import "dotenv/config";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { build } from "./app";
const { app, loop, board, bridge } = await build(
  resolve(process.env.CROFT_HOME || resolve(homedir(), ".croft")),
  process.env,
);
const url = await app.listen({
  host: process.env.CROFT_CONTAINER === "1" ? "0.0.0.0" : "127.0.0.1",
  port: 4310,
});
loop.start();
board.start();
bridge.start();
console.log("Croft API listening at " + url);
