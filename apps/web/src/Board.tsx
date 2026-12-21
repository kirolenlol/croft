import {
  sample,
  maxSteps,
  taskStatuses,
  type BlockReason,
  type State,
} from "@croft/shared";
import { post, time, type Notify } from "./api";
import { Download, Hand } from "lucide-react";
const retryable: BlockReason[] = [
  "budget",
  "paused",
  "restart",
  "provider",
  "tool",
];
export function Board({
  state,
  notify,
  inbox,
}: {
  state: State;
  notify: Notify;
  inbox: () => void;
}) {
  const { notion } = state,
    rank = (s: string) => taskStatuses.indexOf(s as never);
  const tasks = state.tasks
    .map((t, i) => [t, i] as const)
    .sort((a, b) => rank(a[0].status) - rank(b[0].status) || a[1] - b[1])
    .map(([t]) => t);
  return (
    <div className="list">
      <p className="boardSync">
        {notion.connected
          ? "Synced with Notion" +
            (notion.lastSync ? " · last sync " + time(notion.lastSync) : "")
          : "Built-in board"}
      </p>
      {tasks.map((t) => {
        const parent = t.parent
          ? state.tasks.find((p) => p.id === t.parent)
          : undefined;
        const canRetry =
          !t.operation &&
          t.status === "Blocked" &&
          t.steps < maxSteps &&
          (!t.blocked || retryable.includes(t.blocked));
        return (
          <section
            key={t.id}
            className={t.status === "Needs Human" ? "needsHuman" : ""}
          >
            <div className="row">
              <small
                className={
                  t.status === "Blocked"
                    ? "danger"
                    : t.status === "Needs Human"
                      ? "human"
                      : "mayor"
                }
              >
                {t.status}
              </small>
              {t.source === "notion" && <small className="chip">Notion</small>}
              {t.priority && t.priority !== "Normal" && (
                <small>{t.priority} priority</small>
              )}
              {t.triaged && <small className="chip">Task Killer triaged</small>}
              <span>
                {state.config.roles[t.owner]?.title ?? t.owner} · {t.steps}{" "}
                {t.steps === 1 ? "step" : "steps"}
              </span>
            </div>
            <h3>{t.title}</h3>
            {t.operation?.kind === "post" && t.operation.due > 0 && (
              <p>Scheduled {new Date(t.operation.due).toLocaleString()}</p>
            )}
            {t.parent && (
              <p className="hint">
                Follow-up of: {parent ? parent.title : t.parent}
              </p>
            )}
            {t.status === "Needs Human" && t.human && (
              <p className="need">
                <Hand size={17} />
                {t.human.need}
              </p>
            )}
            {t.result && <p>{t.result}</p>}
            {t.project && (
              <p>
                Website ·{" "}
                {t.project.reports
                  .map((r) => state.config.roles[r.actor].title)
                  .join(" → ") || "Planning"}
              </p>
            )}
            {t.artifacts?.map((name) => (
              <a
                key={name}
                href={
                  "/api/files/" + t.id + "?name=" + encodeURIComponent(name)
                }
              >
                <Download size={16} />
                {name}
              </a>
            ))}
            {!t.artifacts && t.file && (
              <a href={"/api/files/" + t.id}>
                <Download size={16} />
                {t.file}
              </a>
            )}
            {t.status === "Needs Human" && (
              <button className="primary" onClick={inbox}>
                Open Inbox
              </button>
            )}
            {t.status === "Blocked" && !canRetry && (
              <p>
                {t.steps >= maxSteps
                  ? "Step limit reached. Start a new request."
                  : "Waiting on a human or a settings change."}
              </p>
            )}
            {canRetry && (
              <button
                className="primary"
                onClick={() =>
                  post("retry", { id: t.id }).catch((e) => notify(e.message))
                }
              >
                Retry
              </button>
            )}
            {t.status === "Backlog" && (
              <button
                className="primary"
                onClick={() =>
                  post("messages", { channel: "town", text: sample }).catch(
                    (e) => notify(e.message),
                  )
                }
              >
                Run sample task
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
