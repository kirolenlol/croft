import { useState, useCallback, useEffect } from "react";
import { CreditCard, KeyRound, ExternalLink } from "lucide-react";
import {
  roster,
  isRuntime,
  isPlan,
  runtimes,
  planKeys,
  type PlanKey,
  isPlanKey,
  type Runtime,
  providers,
  providerNames,
  hasRates,
  needsKey,
  type Provider,
  type Agent,
  type State,
  type Limits,
  type Model,
} from "@croft/shared";
import { post, time, notifyKey, type Notify } from "./api";

import { Display, type useDisplay } from "./Display";
import { SignIn, RouterLogin } from "./Accounts";
type Source = Model["provider"];
type Options = Partial<Record<Source, string[]>>;

export function Settings({
  state,
  close,
  notify,
  display,
  bank,
  initial = "mayor",
}: {
  state: State;
  close: () => void;
  notify: Notify;
  display: ReturnType<typeof useDisplay>;
  bank: () => void;
  initial?: Agent;
}) {
  const [config, update] = useState(() => structuredClone(state.config));
  const initialSource = config.models[initial].provider;
  const [api, pick] = useState<Provider>(
      isPlanKey(initialSource) ? initialSource : "openai",
    ),
    [key, edit] = useState(""),
    [busy, wait] = useState(false);
  const [catalogs, list] = useState<Options>({});
  const [target, assign] = useState<"all" | "pair" | Agent>(
    initial === "mayor" ? "pair" : initial,
  );
  const [scope, select] = useState<"town" | Agent>("town");
  const [tab, setTab] = useState<"plan" | "key">(
    isPlan(initialSource) ? "plan" : "key",
  );
  const [selected, pickPlan] = useState<
    | Runtime
    | "claude"
    | "gemini"
    | "grok"
    | "kimi"
    | "deepseek"
    | PlanKey
    | "ollama"
  >(
    isRuntime(initialSource) || isPlanKey(initialSource)
      ? initialSource
      : "codex",
  );
  const runtime =
    isRuntime(selected) || isPlanKey(selected) || selected === "ollama"
      ? selected
      : "copilot";
  const [family, focus] = useState("");
  function matching(models: string[]) {
    const prefix = new RegExp("(^|[/:])" + family + "[-_.0-9]", "i");
    return models.filter((model) => prefix.test(model));
  }
  const choices =
    family && isPlanKey(api) && catalogs[api]
      ? { ...catalogs, [api]: matching(catalogs[api]) }
      : catalogs;
  const [issue, error] = useState("");
  const storeModels = useCallback(
    (models: string[]) => list((prev) => ({ ...prev, [runtime]: models })),
    [runtime],
  );
  function choose(p: Provider) {
    focus("");
    pick(p);
    edit("");
    error("");
    setTab("key");
  }
  const roles = config.roles,
    ids = roster(roles);
  const group =
    target === "all"
      ? ids
      : target === "pair"
        ? (["mayor", "coder"] as const)
        : [target];
  const active = group[0],
    m = config.models[active];
  const refresh = () => update(structuredClone(config));
  const limits = config.limits[scope];
  const options = ids.map((id) => (
    <option value={id} key={id}>
      {roles[id].title}
    </option>
  ));
  function change(patch: Partial<Model>) {
    for (const a of group)
      config.models[a] = { ...config.models[a], ...structuredClone(patch) };
    refresh();
  }
  function source(provider: Source, models = choices[provider] ?? []) {
    const model =
      provider === "demo"
        ? "Offline demo"
        : isRuntime(provider)
          ? (models[0] ?? "")
          : models.length === 1
            ? models[0]
            : m.provider === provider
              ? m.model
              : "";
    change({ provider, model, json: provider === "ollama" });
  }
  async function discover() {
    wait(true);
    error("");
    try {
      const { models } = await post<{ models: string[] }>("models", {
        provider: api,
        key: key.trim() || undefined,
      });
      list((prev) => ({ ...prev, [api]: models }));
      edit("");
      if (api === "ollama" && !models.length) {
        error(
          "Ollama is running but has no models yet. Download one with ollama pull, then load models again.",
        );
        return;
      }
      if (family && isPlanKey(api)) {
        const matches = matching(models);
        if (!matches.length) {
          error(
            "Key saved. This catalog has no matching chat models. Pick another family or provider.",
          );
          return;
        }
        source(api, [matches[0]]);
      } else source(api, models);
      notify(
        models.length
          ? "Connected. Check the model below and save."
          : "Enter the model ID below.",
      );
    } catch (e) {
      error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const connected = !!state.keys[api];
  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post("settings", config);
            close();
            notify("Settings saved");
          } catch (err) {
            notify((err as Error).message);
          }
        }}
      >
        <h3>Connect a model</h3>
        <div className="tabs sourceTabs">
          {(["key", "plan"] as const).map((mode) => (
            <button
              type="button"
              key={mode}
              className={tab === mode ? "chosen" : ""}
              onClick={() => {
                if (mode === "key" && isPlanKey(api)) pick("openai");
                if (
                  mode === "plan" &&
                  (isPlanKey(selected) || selected === "ollama")
                )
                  pick(selected);
                edit("");
                focus("");
                setTab(mode);
                error("");
              }}
            >
              {mode === "key" ? (
                <>
                  <KeyRound size={16} />
                  API & local
                </>
              ) : (
                <>
                  <CreditCard size={17} />
                  Subscription
                </>
              )}
            </button>
          ))}
        </div>
        <label>
          Use for
          <select
            value={target}
            onChange={(e) => assign(e.target.value as typeof target)}
          >
            <option value="pair">Mayor & Primary Coder</option>
            <option value="all">All villagers</option>
            {options}
          </select>
        </label>
        {tab === "plan" && (
          <>
            <label>
              Subscription provider
              <select
                value={selected}
                disabled={busy}
                onChange={(e) => {
                  const value = e.target.value as typeof selected;
                  focus("");
                  pickPlan(value);
                  edit("");
                  error("");
                  pick(
                    isPlanKey(value) || value === "ollama" ? value : "openai",
                  );
                }}
              >
                <option value="codex">ChatGPT · Codex</option>
                <option value="claude">Claude · plan options</option>
                <option value="gemini">Gemini · plan options</option>
                <option value="grok">Grok · plan options</option>
                <option value="kimi">Kimi · plan options</option>
                <option value="deepseek">DeepSeek · plan options</option>
                <option value="copilot">GitHub Copilot · all models</option>
                <option value="qwenCode">Qwen Code · Plus / Pro</option>
                {planKeys.map((p) => (
                  <option key={p} value={p}>
                    {providerNames[p]}
                  </option>
                ))}
                <option value="ollama">Ollama Cloud</option>
              </select>
            </label>
            {selected === "claude" && (
              <>
                <p>
                  Claude Pro and Max sign-in is limited to Anthropic’s own apps.
                  Choose an eligible plan below, or use a separately billed
                  connection.
                </p>
                <div className="row">
                  <button type="button" onClick={() => choose("anthropic")}>
                    Anthropic API
                  </button>
                  <button type="button" onClick={() => choose("openrouter")}>
                    OpenRouter
                  </button>
                </div>
              </>
            )}
            {(selected === "gemini" ||
              selected === "grok" ||
              selected === "kimi" ||
              selected === "deepseek") && (
              <section>
                <p>
                  {selected === "gemini"
                    ? "Eligible Google AI subscribers can apply Google Developer Program Cloud credits to a Gemini API project. Use its API key below. Usage beyond credits may be billed."
                    : selected === "kimi"
                      ? "Kimi Code restricts unattended automation. Use a Moonshot API key or an authorized model from another provider."
                      : "Croft has no direct consumer login for this service. Choose another plan below or connect a separately billed API."}
                </p>
                {selected === "gemini" && (
                  <a
                    href="https://developers.google.com/profile/help/benefits"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Google Cloud credit guide
                  </a>
                )}
                <div className="row">
                  <button
                    type="button"
                    onClick={() =>
                      choose(selected === "grok" ? "xai" : selected)
                    }
                  >
                    Connect API
                  </button>
                  <button type="button" onClick={() => choose("openrouter")}>
                    OpenRouter
                  </button>
                </div>
              </section>
            )}
            {runtime === "copilot" && selected !== "copilot" && (
              <section>
                <strong>Find a model on another subscription</strong>
                <p>
                  Use a plan you already have. Croft will check its catalog for
                  this family when you connect. Quotas and access depend on the
                  plan.
                </p>
                <div className="actions">
                  {(["opencode", "synthetic", "nanogpt"] as const)
                    .filter(
                      (p) =>
                        p === "opencode" ||
                        selected === "kimi" ||
                        selected === "deepseek",
                    )
                    .map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="primary"
                        onClick={() => {
                          focus(selected);
                          pick(p);
                          pickPlan(p);
                          edit("");
                          error("");
                        }}
                      >
                        Use {providerNames[p]}
                      </button>
                    ))}
                </div>
              </section>
            )}
            {family && (
              <p className="need">
                Looking for {family} chat models ·{" "}
                <button type="button" onClick={() => focus("")}>
                  Show all
                </button>
              </p>
            )}
            {!isPlanKey(runtime) &&
              runtime !== "ollama" &&
              selected !== "kimi" &&
              selected !== "deepseek" &&
              selected !== "grok" && (
                <SignIn
                  key={selected}
                  id={runtime}
                  family={selected === runtime ? undefined : selected}
                  onModels={storeModels}
                  apply={(models) => source(runtime, models)}
                  notify={notify}
                />
              )}
          </>
        )}
        {(tab === "key" || isPlanKey(selected) || selected === "ollama") && (
          <>
            {tab === "key" ? (
              <label>
                Provider
                <select
                  aria-label="Provider"
                  disabled={busy}
                  value={api}
                  onChange={(e) => {
                    pick(e.target.value as Provider);
                    edit("");
                    error("");
                  }}
                >
                  {providers
                    .filter((p) => !isPlanKey(p))
                    .map((p) => (
                      <option key={p} value={p}>
                        {providerNames[p]}
                        {state.keys[p] && needsKey(p) ? " · connected" : ""}
                      </option>
                    ))}
                </select>
              </label>
            ) : selected === "ollama" ? null : (
              <p>
                {api === "nanogpt"
                  ? "Choose Subscription only in NanoGPT key options. "
                  : api === "planEndpoint"
                    ? "Set CROFT_PLAN_URL in .env to the provider’s official OpenAI-compatible plan URL and restart. Only use a plan that permits automated third-party calls. "
                    : ""}
                Use a dedicated {providerNames[api]} subscription key. Plan
                quotas apply. Croft excludes these calls from API spend.{" "}
                {api === "opencode"
                  ? "Use Go for coding tasks. Disable Use balance in OpenCode to prevent overages. "
                  : ""}
                Enter your model ID if discovery is unavailable.
              </p>
            )}
            {api === "openrouter" && (
              <RouterLogin saved={!!state.keys.openrouter} notify={notify} />
            )}
            {needsKey(api) ? (
              <label>
                {isPlanKey(api) ? "Plan key" : "API key"}
                <input
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => edit(e.target.value)}
                  placeholder={
                    connected
                      ? "Saved key · leave blank to reuse"
                      : "Paste key here"
                  }
                />
              </label>
            ) : (
              <p>
                {api === "ollama"
                  ? "Start Ollama on port 11434. For cloud models, run ollama signin and pull a cloud model first. Cloud requests leave this computer and use your plan."
                  : "Configure CROFT_COMPATIBLE_URL and optionally COMPATIBLE_API_KEY in .env before starting Croft."}
              </p>
            )}
            <button
              type="button"
              disabled={busy || (needsKey(api) && !key && !connected)}
              className="primary"
              onClick={discover}
            >
              {busy ? "Connecting…" : "Connect & load models"}
            </button>
          </>
        )}
        {issue && (
          <p className="error" role="alert">
            {issue}
          </p>
        )}
        <h3>Villager model</h3>
        {group.length > 1 && (
          <p>
            Changes below apply to{" "}
            {target === "pair"
              ? "the Mayor and Primary Coder"
              : "every villager"}
            . Select a single role above to configure it independently.
          </p>
        )}
        {group.some(
          (a) =>
            config.models[a].model !== m.model ||
            config.models[a].provider !== m.provider,
        ) && (
          <p className="error">Mixed models. Showing {roles[active].title}.</p>
        )}
        <div className="fields">
          <label>
            Connection
            <select
              value={m.provider}
              onChange={(e) => source(e.target.value as Source)}
            >
              {(["demo", ...runtimes, ...providers] as const).map((p) => (
                <option
                  value={p}
                  key={p}
                  disabled={
                    isRuntime(p)
                      ? !choices[p]?.length
                      : p !== "demo" && !state.keys[p] && !choices[p]
                  }
                >
                  {providerNames[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model ID
            {isRuntime(m.provider) ? (
              <select
                value={m.model}
                required
                onChange={(e) => change({ model: e.target.value })}
              >
                {[...new Set([m.model, ...(choices[m.provider] ?? [])])].map(
                  (id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ),
                )}
              </select>
            ) : (
              <input
                required
                maxLength={200}
                list="model-options"
                disabled={m.provider === "demo"}
                placeholder="Select or type ID"
                value={m.model}
                onChange={(e) => change({ model: e.target.value })}
              />
            )}
          </label>
        </div>
        <datalist id="model-options">
          {choices[m.provider]?.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        {hasRates(m.provider) && (
          <>
            <p>
              Enter the provider’s prices per million tokens. Initial rates are
              examples.
            </p>
            <div className="fields">
              {(["input", "output"] as const).map((k) => (
                <label key={k}>
                  USD / 1M {k}
                  <input
                    type="number"
                    required
                    min=".000001"
                    step="any"
                    value={m.rates[k] || ""}
                    onChange={(e) =>
                      change({ rates: { ...m.rates, [k]: +e.target.value } })
                    }
                  />
                </label>
              ))}
            </div>
          </>
        )}
        {m.provider !== "demo" && !isRuntime(m.provider) && (
          <label>
            <input
              type="checkbox"
              checked={m.json}
              onChange={(e) => change({ json: e.target.checked })}
            />{" "}
            Prefer JSON tools
          </label>
        )}
        <h3>Spending limits</h3>
        <button type="button" className="textBtn" onClick={bank}>
          Bank, live transfers and publishing settings
        </button>
        <p>
          Dollar limits cover API estimates. Token limits include plan usage.
          Some plans report actual tokens after a turn, so a turn can exceed its
          reservation.
        </p>
        <label>
          Apply limits to
          <select
            value={scope}
            onChange={(e) => select(e.target.value as typeof scope)}
          >
            <option value="town">Whole town</option>
            {options}
          </select>
        </label>
        <div className="fields">
          {(Object.keys(limits) as (keyof Limits)[]).map((k) => (
            <label key={k}>
              {k.replace("Usd", " USD").replace("Tokens", " tokens")}
              <input
                type="number"
                min="0"
                step={k.endsWith("Usd") ? "any" : "1"}
                required
                value={limits[k]}
                onChange={(e) => {
                  limits[k] = +e.target.value;
                  refresh();
                }}
              />
            </label>
          ))}
        </div>
        <label>
          Tick interval (ms)
          <input
            type="number"
            min={250}
            max={60000}
            required
            value={config.tickMs}
            onChange={(e) => {
              config.tickMs = +e.target.value;
              refresh();
            }}
          />
        </label>
        <div className="save">
          <button className="primary" disabled={busy}>
            Save settings
          </button>
        </div>
      </form>
      <Display {...display} />
      <Notion state={state} notify={notify} />
      <Alerts notify={notify} />
    </>
  );
}
function Alerts({ notify }: { notify: Notify }) {
  const [on, set] = useState(
    () =>
      localStorage.getItem(notifyKey) === "1" &&
      "Notification" in window &&
      Notification.permission === "granted",
  );
  async function toggle(next: boolean) {
    if (!next) {
      localStorage.removeItem(notifyKey);
      return set(false);
    }
    if (!("Notification" in window))
      return notify("This browser does not support notifications");
    const ok = (await Notification.requestPermission()) === "granted";
    if (ok) localStorage.setItem(notifyKey, "1");
    else notify("Notifications are blocked in your browser settings");
    set(ok);
  }
  return (
    <div className="notionBox">
      <h3>Browser notifications</h3>
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => toggle(e.target.checked)}
        />{" "}
        Notify me when a task needs me
      </label>
    </div>
  );
}
function Notion({ state, notify }: { state: State; notify: Notify }) {
  const n = state.notion;
  const [status, setStatus] = useState(n),
    [token, setToken] = useState(""),
    [target, setTarget] = useState(""),
    [mode, setMode] = useState<"create" | "link">("create"),
    [busy, wait] = useState(false);
  useEffect(() => setStatus(n), [n]);
  useEffect(() => {
    if (!status.connected) return;
    const timer = setInterval(
      () =>
        post<typeof n>("notion/status", {})
          .then(setStatus)
          .catch(() =>
            setStatus((s) => ({
              ...s,
              error: "Unable to check Notion status.",
            })),
          ),
      10000,
    );
    return () => clearInterval(timer);
  }, [status.connected]);
  async function run(path: string, body: unknown, done?: string) {
    wait(true);
    try {
      const result = await post<typeof n>(path, body);
      setStatus(result);
      if (result.error) {
        notify(result.error);
        return false;
      }
      if (done) notify(done);
      return true;
    } catch (e) {
      setStatus((s) => ({ ...s, error: (e as Error).message }));
      notify((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  return (
    <div className="notionBox">
      <h3>Notion Town Board</h3>
      {status.connected ? (
        <>
          <p>
            Token saved.{" "}
            {status.url && (
              <a href={status.url} target="_blank" rel="noreferrer">
                Open database <ExternalLink size={13} />
              </a>
            )}
          </p>
          <p>
            {status.lastSync
              ? "Last sync " + time(status.lastSync)
              : "Waiting for first sync"}
          </p>
          {status.error && <p className="error">{status.error}</p>}
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => run("notion/sync", {}, "Synced")}
            >
              Sync now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run("notion/disconnect", { forget: false }, "Disconnected")
              }
            >
              Disconnect
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(
                  "notion/disconnect",
                  { forget: true },
                  "Disconnected and token forgotten",
                )
              }
            >
              Disconnect and forget token
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              "notion/connect",
              { token: token.trim() || undefined, target: target.trim(), mode },
              "Notion connected",
            ).then((ok) => ok && setToken(""));
          }}
        >
          {status.error && (
            <p className="error" role="alert">
              {status.error}
            </p>
          )}
          <p>
            Recommended, optional. Use Notion as your town board and answer
            human tasks from your phone.
          </p>
          <ol>
            <li>
              Create an internal integration at{" "}
              <a
                href="https://www.notion.so/my-integrations"
                target="_blank"
                rel="noreferrer"
              >
                notion.so/my-integrations
              </a>
              .
            </li>
            <li>Share a page (or an existing database) with it.</li>
            <li>Paste the token and that page or database link below.</li>
          </ol>
          <div className="tabs">
            {(["create", "link"] as const).map((k) => (
              <button
                type="button"
                key={k}
                className={mode === k ? "chosen" : ""}
                onClick={() => setMode(k)}
              >
                {k === "create"
                  ? "Create new board under a page"
                  : "Link existing database"}
              </button>
            ))}
          </div>
          <label>
            Integration token
            <input
              type="password"
              autoComplete="off"
              placeholder="Paste token (not shown again)"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <label>
            {mode === "create" ? "Page URL or ID" : "Database URL or ID"}
            <input
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <div className="save">
            <button className="primary" disabled={busy}>
              Connect
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
