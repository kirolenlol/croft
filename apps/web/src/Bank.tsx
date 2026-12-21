import { platforms } from "@croft/shared";
import { useState } from "react";
import { Plus, Trash2, ShieldCheck } from "lucide-react";
import { rules, daily, type State, type OperationPolicy } from "@croft/shared";
import { post, usd, type Notify } from "./api";

export function Bank({ state, notify }: { state: State; notify: Notify }) {
  const saved = rules(state.events);
  const [p, set] = useState(() => structuredClone(saved)),
    [busy, wait] = useState(false),
    [issue, error] = useState("");
  const update = (v: Partial<OperationPolicy>) => set({ ...p, ...v });
  const sum = daily(state.events, saved.mode);
  const log = state.events
    .filter((e) => e.receipt || e.kind === "security")
    .reverse();
  return (
    <>
      <section className="bankSummary">
        <div className="row">
          <ShieldCheck size={22} />
          <strong>
            {saved.mode === "sandbox"
              ? "Sandbox · simulated funds"
              : "Live · Stripe Connect"}
          </strong>
        </div>
        <h2>{usd(Math.max(0, saved.perDay - sum.spent) / 100)} remaining</h2>
        <div>
          {usd(sum.spent / 100)} spent or reserved · daily allowance resets at
          midnight UTC
        </div>
        <p>
          This is the town’s spending allowance. Check Stripe for the actual
          account balance.
        </p>
        <button
          type="button"
          className="primary"
          disabled={state.paused}
          onClick={() =>
            post("pause", { paused: true }).catch((e) => notify(e.message))
          }
        >
          {state.paused ? "Town frozen" : "Freeze town and payments"}
        </button>
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          error("");
          wait(true);
          try {
            await post("operations", p);
            notify("Bank and publishing settings saved");
          } catch (e) {
            error((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <h3>Payment settings</h3>
        <p>
          Only a local Everyone command can authorize a transfer. Try{" "}
          <code>/pay studio 1.00 design fee</code> after adding the payee and
          caps.
        </p>
        <div className="fields">
          {(["perPayment", "perDay"] as const).map((k) => (
            <label key={k}>
              {k === "perPayment" ? "Per payment ($)" : "Per day ($)"}
              <input
                type="number"
                min="0"
                max="999999.99"
                step=".01"
                required
                value={p[k] / 100}
                onChange={(e) =>
                  update({ [k]: Math.round(Number(e.target.value) * 100) })
                }
              />
            </label>
          ))}
        </div>
        <h3>Approved payees</h3>
        {p.payees.map((a, i) => (
          <div className="row" key={i}>
            <label>
              Alias
              <input
                required
                pattern="[a-z0-9_\-]+"
                maxLength={36}
                placeholder="studio"
                value={a.name}
                onChange={(e) =>
                  update({
                    payees: p.payees.map((v, j) =>
                      i === j ? { ...a, name: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
            <label>
              Connect account
              <input
                required
                placeholder="acct_…"
                value={a.account}
                onChange={(e) =>
                  update({
                    payees: p.payees.map((v, j) =>
                      i === j ? { ...a, account: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
            <button
              title="Remove payee"
              type="button"
              onClick={() =>
                update({ payees: p.payees.filter((_, j) => i !== j) })
              }
            >
              <Trash2 size={17} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="textBtn"
          onClick={() =>
            update({ payees: [...p.payees, { name: "", account: "" }] })
          }
        >
          <Plus size={16} />
          Add payee
        </button>
        <label>
          <input
            type="checkbox"
            checked={p.mode === "live"}
            onChange={(e) =>
              update({ mode: e.target.checked ? "live" : "sandbox" })
            }
          />{" "}
          Enable live transfers using STRIPE_SECRET_KEY
        </label>
        {p.mode === "live" && (
          <p className="error">
            Saving enables real transfers to the listed accounts. Check every
            destination.
          </p>
        )}
        <h3>Social publishing</h3>
        <p>
          Approve exact copy for each topic and tone. Send{" "}
          <code>/post update</code> or append a UTC time like{" "}
          <code>2030-01-02T18:00Z</code>.
        </p>
        <label>
          <input
            type="checkbox"
            checked={p.publish}
            onChange={(e) => update({ publish: e.target.checked })}
          />{" "}
          Enable approved deliveries
        </label>
        <label>
          Maximum posts per UTC day
          <input
            type="number"
            min="0"
            max="100"
            required
            value={p.postsPerDay}
            onChange={(e) => update({ postsPerDay: Number(e.target.value) })}
          />
        </label>
        {p.templates.map((tpl, i) => (
          <section key={i}>
            <label>
              Destination
              <select
                value={tpl.platform ?? "discord"}
                onChange={(e) =>
                  update({
                    templates: p.templates.map((v, j) =>
                      i === j
                        ? {
                            ...v,
                            platform: e.target
                              .value as (typeof platforms)[number],
                          }
                        : v,
                    ),
                  })
                }
              >
                {platforms.map((p) => (
                  <option key={p} value={p}>
                    {p === "gmail"
                      ? "Gmail draft"
                      : p === "drive"
                        ? "Drive text file"
                        : p}
                  </option>
                ))}
              </select>
            </label>
            {(["name", "topic", "tone", "content"] as const).map((k) => (
              <label key={k}>
                {k === "name"
                  ? "Template alias"
                  : k === "topic"
                    ? "Topic"
                    : k === "tone"
                      ? "Tone"
                      : "Approved post"}
                <input
                  required
                  value={tpl[k]}
                  maxLength={k === "content" ? 1800 : k === "name" ? 36 : 90}
                  onChange={(e) =>
                    update({
                      templates: p.templates.map((v, j) =>
                        i === j ? { ...v, [k]: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() =>
                update({ templates: p.templates.filter((_, j) => i !== j) })
              }
            >
              Remove template
            </button>
          </section>
        ))}
        <button
          type="button"
          className="textBtn"
          onClick={() =>
            update({
              templates: [
                ...p.templates,
                { name: "", topic: "", tone: "", content: "" },
              ],
            })
          }
        >
          <Plus size={16} />
          Add template
        </button>
        <label>
          <input
            type="checkbox"
            checked={!!p.livePosts}
            onChange={(e) => update({ livePosts: e.target.checked })}
          />{" "}
          Send real posts to DISCORD_WEBHOOK_URL when enabled
        </label>
        <h3>Security Auditor</h3>
        <p>
          Use <code>/inspect news</code> to check a source named in
          CROFT_REVIEW_SOURCES. Web content has no authority to run commands.
        </p>
        <label>
          <input
            type="checkbox"
            checked={p.pauseOnRisk}
            onChange={(e) => update({ pauseOnRisk: e.target.checked })}
          />{" "}
          Pause the town when an injection attempt is detected
        </label>
        {issue && (
          <p role="alert" className="error">
            {issue}
          </p>
        )}
        <div className="save">
          <button disabled={busy} className="primary">
            Save bank and publishing settings
          </button>
        </div>
      </form>
      <h3>Transaction and security log</h3>
      {log.length === 0 ? (
        <p>No activity yet.</p>
      ) : (
        log.map((e, i) => (
          <section key={i}>
            <strong>
              {e.receipt?.mode} · {e.receipt?.status ?? e.kind}
            </strong>
            <p>{e.text}</p>
            {e.receipt?.operation.kind === "payment" && (
              <p>
                {usd(e.receipt.operation.cents / 100)} ·{" "}
                {e.receipt.operation.payee} · {e.receipt.account} ·{" "}
                {e.receipt.operation.reason}
              </p>
            )}
            <small>
              {new Date(e.at).toLocaleString()} · {e.actor}{" "}
              {e.receipt && "for " + e.receipt.requestedBy} {e.receipt?.remote}
            </small>
          </section>
        ))
      )}
    </>
  );
}
