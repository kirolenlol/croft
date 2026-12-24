import { createServer } from "node:net";
import { build } from "./app";

export const port = 4310;
export const address = "http://127.0.0.1:" + port;
/** Checked before the town opens, so a second launch never touches a running town's journal. */
function portFree(host: string) {
  return new Promise<boolean>((done, fail) => {
    const probe = createServer();
    probe.once("error", (e: NodeJS.ErrnoException) =>
      e.code === "EADDRINUSE" ? done(false) : fail(e),
    );
    probe.listen({ host, port }, () => probe.close(() => done(true)));
  });
}
export async function serve(home: string, env: NodeJS.ProcessEnv) {
  const host = env.CROFT_CONTAINER === "1" ? "0.0.0.0" : "127.0.0.1";
  if (!(await portFree(host)))
    throw Error(
      "Port " +
        port +
        " is already in use. If Croft is running, open " +
        address +
        ". Otherwise close the program using that port and try again.",
    );
  const { app, loop, board, bridge } = await build(home, env);
  await app.listen({ host, port });
  loop.start();
  board.start();
  bridge.start();
  return app;
}
