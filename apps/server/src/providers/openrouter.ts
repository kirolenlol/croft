import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { PlanError } from "./codex";
export const callback = "/api/openrouter/callback";
export function openRouterLogin(send: typeof fetch) {
  let pending:
    | {
        state: string;
        host: string;
        verifier: string;
        until: number;
        exchanging?: boolean;
      }
    | undefined;
  let result: "idle" | "pending" | "failed" | "connected" = "idle";
  const fresh = () => randomBytes(32).toString("base64url");
  return {
    start(host: string) {
      const verifier = fresh(),
        state = fresh();
      pending = {
        state,
        host: new URL("http://" + host).host,
        verifier,
        until: Date.now() + 600000,
      };
      result = "pending";
      const params = new URLSearchParams({
        callback_url: "http://" + host + callback,
        state,
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      });
      return { url: "https://openrouter.ai/auth?" + params };
    },
    cancel() {
      pending = undefined;
      result = "idle";
    },
    status() {
      if (pending && !pending.exchanging && Date.now() >= pending.until) {
        pending = undefined;
        result = "failed";
      }
      return { result };
    },
    async finish(host: string, query: unknown, save: (key: string) => void) {
      const { state, code } = z
        .object({ state: z.string(), code: z.string().min(1).max(2048) })
        .parse(query);
      const attempt = pending;
      if (
        !attempt ||
        attempt.exchanging ||
        attempt.host !== new URL("http://" + host).host ||
        state !== attempt.state ||
        Date.now() >= attempt.until
      )
        throw new PlanError("Expired or invalid OpenRouter sign-in.");
      attempt.exchanging = true;
      try {
        const res = await send("https://openrouter.ai/api/v1/auth/keys", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            code,
            code_verifier: attempt.verifier,
            code_challenge_method: "S256",
          }),
        });
        if (!res.ok) throw Error();
        const { key } = z
          .object({ key: z.string().min(8).max(512) })
          .parse(await res.json());
        if (pending !== attempt) throw Error();
        save(key);
        result = "connected";
      } catch {
        if (pending === attempt) result = "failed";
        throw new PlanError(
          "OpenRouter could not complete sign-in. Try again.",
        );
      } finally {
        if (pending === attempt) pending = undefined;
      }
    },
  };
}
