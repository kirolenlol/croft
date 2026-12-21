import { useState, useEffect } from "react";
import { ExternalLink, CheckCircle2 } from "lucide-react";
import { providerNames, type Runtime } from "@croft/shared";
import { post, type Notify } from "./api";
type Plan = {
  connected: boolean;
  models: string[];
  plan?: string;
  pending: boolean;
  code?: string;
  url?: string;
};
export function SignIn({
  id,
  family,
  apply,
  onModels,
  notify,
}: {
  id: Runtime;
  family?: string;
  apply: (models: string[]) => void;
  onModels: (models: string[]) => void;
  notify: Notify;
}) {
  const name = id === "codex" ? "ChatGPT" : providerNames[id],
    path = id === "codex" ? "plan" : id;
  const [info, set] = useState<Plan>(),
    [issue, error] = useState(""),
    [busy, wait] = useState(false),
    [link, offer] = useState("");
  useEffect(() => {
    let stopped = false,
      timer: number;
    async function poll() {
      try {
        const next = await post<Plan>(path + "/status", {});
        if (stopped) return;
        set(next);
        onModels(next.models);
        if (next.pending) timer = window.setTimeout(poll, 2100);
        else if (link && !next.connected)
          error(
            "Sign-in ended without available models. Check your account and try again.",
          );
      } catch (e) {
        if (!stopped) error((e as Error).message);
      }
    }
    if (!busy) void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [path, link, busy, onModels]);
  async function action(what: "start" | "cancel" | "logout") {
    wait(true);
    error("");
    const popup =
      what === "start" && id !== "copilot"
        ? window.open("about:blank", "_blank")
        : null;
    if (popup) popup.opener = null;
    try {
      const res = await post<{ url: string; code?: string }>(
        path + "/" + what,
        {},
      );
      if (what === "start") {
        offer(res.url);
        set({ connected: false, models: [], pending: true, ...res });
        popup?.location.replace(res.url);
      } else {
        set(undefined);
        offer("");
        onModels([]);
        if (what === "logout")
          notify(
            "Signed out of " + name + ". Assignments will wait for sign-in.",
          );
      }
    } catch (e) {
      popup?.close();
      error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const display = family
    ? (
        {
          claude: "Claude",
          gemini: "Gemini",
          grok: "Grok",
          kimi: "Kimi",
          deepseek: "DeepSeek",
        } as Record<string, string>
      )[family]
    : undefined;
  const models =
    info?.models.filter((m) => !family || m.toLowerCase().includes(family)) ??
    [];
  return (
    <section>
      <strong>
        {id === "codex"
          ? "ChatGPT via Codex"
          : display
            ? display + " via GitHub Copilot"
            : name}
      </strong>
      <p>
        {id === "codex"
          ? "Use ChatGPT Plus or another eligible plan. Codex limits and credits apply."
          : id === "qwenCode"
            ? "Sign in with a Qwen Plus or Pro account. Qwen Code uses your subscription quota."
            : "Use the models enabled on your GitHub account. Copilot credits and any overage settings apply."}
      </p>
      {info?.connected ? (
        <>
          <div className="row">
            <CheckCircle2 size={18} />
            Connected · {info.plan || name}
            <button
              type="button"
              className="textBtn"
              disabled={busy}
              onClick={() => action("logout")}
            >
              Sign out
            </button>
          </div>
          {models.length ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                apply(models);
                notify(name + " selected. Save settings to apply.");
              }}
            >
              Use {display ?? name} for selection
            </button>
          ) : (
            <p>No matching models are available on this account.</p>
          )}
        </>
      ) : info?.pending ? (
        <>
          {info.code ? (
            <p>
              Enter this code on GitHub <strong>{info.code}</strong>
            </p>
          ) : (
            <p>
              Complete sign-in in your browser. This page updates automatically.
            </p>
          )}
          {(info.url || link) && (
            <a href={info.url || link} target="_blank" rel="noreferrer">
              Open {name} sign-in <ExternalLink size={16} />
            </a>
          )}
          <button
            type="button"
            className="textBtn"
            onClick={() => action("cancel")}
          >
            Cancel sign-in
          </button>
        </>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => action("start")}
        >
          Sign in with {name} <ExternalLink size={16} />
        </button>
      )}
      {issue && (
        <p role="alert" className="error">
          {issue}
        </p>
      )}
    </section>
  );
}
export function RouterLogin({
  saved,
  notify,
}: {
  saved: boolean;
  notify: Notify;
}) {
  const [url, offer] = useState(""),
    [issue, error] = useState("");
  useEffect(() => {
    if (!url) return;
    let stopped = false,
      timer: number;
    async function poll() {
      try {
        const { result } = await post<{ result: string }>(
          "openrouter/status",
          {},
        );
        if (stopped) return;
        if (result === "pending") {
          timer = window.setTimeout(poll, 1600);
          return;
        }
        offer("");
        if (result === "connected")
          notify("Connected to OpenRouter. Load models below.");
        else error("Sign-in expired or cancelled.");
      } catch (e) {
        if (!stopped) error((e as Error).message);
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [url, notify]);
  async function action(name: "start" | "cancel" | "logout") {
    error("");
    const popup =
      name === "start" ? window.open("about:blank", "_blank") : null;
    if (popup) popup.opener = null;
    try {
      const res = await post<{ url?: string; connected?: boolean }>(
        "openrouter/" + name,
        {},
      );
      offer(res.url ?? "");
      if (res.url) popup?.location.replace(res.url);
      if (name === "logout")
        notify(
          res.connected
            ? "Saved key removed. Environment key still active."
            : "Saved key removed. Revoke access in OpenRouter as needed.",
        );
    } catch (e) {
      popup?.close();
      error((e as Error).message);
    }
  }
  return (
    <section>
      <strong>OpenRouter account</strong>
      <p>
        Browser sign-in creates a key billed to your OpenRouter credits.{" "}
        {saved && "Connecting again replaces your saved key."}
      </p>
      {url ? (
        <>
          <a href={url} target="_blank" rel="noreferrer">
            Continue sign-in
          </a>
          <button type="button" onClick={() => action("cancel")}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="primary"
            onClick={() => action("start")}
          >
            Sign in with OpenRouter
          </button>
          {saved && (
            <button
              type="button"
              className="textBtn"
              onClick={() => action("logout")}
            >
              Forget saved key
            </button>
          )}
        </>
      )}
      {issue && <p className="error">{issue}</p>}
    </section>
  );
}
