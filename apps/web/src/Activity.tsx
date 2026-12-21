import { useState } from "react";
import {
  roster,
  providerNames,
  totals,
  isPlan,
  type Model,
  type Channel,
  type State,
  type Agent,
} from "@croft/shared";
import { time, usd } from "./api";
export function Activity({ state, agent }: { state: State; agent?: Agent }) {
  const roles = state.config.roles;
  const scopes: {
    label: string;
    group: Channel;
    source?: Model["provider"];
  }[] = [
    { label: "Town", group: "town" },
    ...roster(roles)
      .filter((id) => state.events.some((e) => e.actor === id && e.usage))
      .map((id) => ({ label: roles[id].title, group: id })),
    ...Array.from(
      new Set(state.events.flatMap((e) => (e.usage ? [e.usage.provider] : []))),
    ).map((source) => ({
      label: providerNames[source],
      group: "town" as const,
      source,
    })),
  ];
  const [kind, filter] = useState("all");
  const events = state.events.filter(
    (e) => (!agent || e.actor === agent) && (kind === "all" || kind === e.kind),
  );
  return (
    <>
      {!agent && (
        <>
          <p>
            Estimated API spend · UTC. Subscription tokens use your plan
            allowance and are excluded from API costs.
          </p>
          <table>
            <thead>
              <tr>
                <th>Scope</th>
                <th>Today</th>
                <th>Month</th>
              </tr>
            </thead>
            <tbody>
              {scopes.map(({ label, group, source }) => {
                return (
                  <tr key={source ?? group}>
                    <td>{label}</td>
                    {[false, true].map((month) => {
                      const sum = totals(
                        state.events,
                        group,
                        month,
                        Date.now(),
                        source,
                      );
                      return (
                        <td key={String(month)}>
                          {source && isPlan(source) ? "Plan" : usd(sum.usd)} ·{" "}
                          {sum.tokens} tok
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <label>
            Filter activity
            <select value={kind} onChange={(e) => filter(e.target.value)}>
              <option value="all">All events</option>
              {Array.from(new Set(state.events.map((e) => e.kind))).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {events
        .slice(agent ? -5 : 0)
        .reverse()
        .map((e, i) => (
          <div className="event" key={i}>
            <time>{time(e.at)}</time>
            <div>
              <strong>
                {e.actor !== "town" && e.actor !== "user"
                  ? roles[e.actor].title
                  : e.actor}{" "}
                · {e.kind}
              </strong>
              <div className={e.kind === "error" ? "error" : ""}>
                {e.kind === "call" ? e.text + " · " + e.task?.title : e.text}
                {e.usage &&
                  " · " +
                    providerNames[e.usage.provider] +
                    " / " +
                    e.usage.model +
                    " · " +
                    e.usage.input +
                    " in, " +
                    e.usage.output +
                    " out · " +
                    (isPlan(e.usage.provider)
                      ? "Plan usage"
                      : usd(e.usage.usd))}
              </div>
            </div>
          </div>
        ))}
    </>
  );
}
