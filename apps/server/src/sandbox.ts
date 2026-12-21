import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PlanError } from "./providers/codex";
export function smoke(files: Record<string, string>, signal: AbortSignal) {
  signal.throwIfAborted();
  const name = "croft-" + randomUUID();
  const child = spawn(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "--name",
      name,
      "--pull=never",
      "--network=none",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--user=10001",
      "--memory=512m",
      "--cpus=1",
      // Chromium threads count toward this limit; 128 starved it on a read-only root.
      "--pids-limit=512",
      "--tmpfs=/tmp:rw,noexec,nosuid,size=96m",
      "croft-check:local",
    ],
    { windowsHide: true, stdio: ["pipe", "ignore", "ignore"] },
  );
  return new Promise<boolean>((resolve, reject) => {
    const abort = () => {
      child.kill();
      spawn("docker", ["rm", "-f", name], {
        windowsHide: true,
        stdio: "ignore",
      }).on("error", () =>
        reject(new PlanError("Check Docker for an interrupted container.")),
      );
    };
    const timer = setTimeout(abort, 30000);
    signal.addEventListener("abort", abort, { once: true });
    child.stdin.on("error", () => child.kill());
    child.once("error", () =>
      reject(new PlanError("Docker unavailable. Website checks stopped.")),
    );
    child.once("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (code === 0 || code === 1) resolve(code === 0);
      else
        reject(
          new PlanError(
            "Website sandbox unavailable. Build croft-check:local and retry.",
          ),
        );
    });
    child.stdin.end(JSON.stringify(files));
  });
}
