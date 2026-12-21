import { useState } from "react";
import { Hand, Check, X, ExternalLink } from "lucide-react";
import type { State, Task } from "@croft/shared";
import { post, time, type Notify } from "./api";
function Item({
  task,
  state,
  notify,
}: {
  task: Task;
  state: State;
  notify: Notify;
}) {
  const [note, edit] = useState(""),
    [busy, wait] = useState(false);
  const roles = state.config.roles,
    human = task.human;
  if (!human) return null;
  const resume = human.resumeOwner;
  async function resolve(dismiss: boolean) {
    wait(true);
    try {
      await post("human/resolve", { id: task.id, note: note.trim(), dismiss });
      notify(dismiss ? "Dismissed" : "Marked done. The town will resume.");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="humanItem">
      <div className="row">
        <small className="human">Needs you</small>
        {task.source === "notion" && (
          <small className="chip">From Notion</small>
        )}
        <span>
          {roles[task.owner]?.title ?? task.owner}
          {resume && resume !== task.owner
            ? " → " + (roles[resume]?.title ?? resume)
            : ""}{" "}
          · {time(human.at)}
        </span>
      </div>
      <h3>{task.title}</h3>
      <p className="need">
        <Hand size={17} />
        {human.need}
      </p>
      <p>{human.why}</p>
      {state.notion.connected && (
        <p className="hint">
          Also in Notion: write in Human Note and set Status to Done.
          {state.notion.url && (
            <>
              {" "}
              <a href={state.notion.url} target="_blank" rel="noreferrer">
                Open board <ExternalLink size={13} />
              </a>
            </>
          )}
        </p>
      )}
      <label>
        Note for the town (optional)
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          placeholder="Describe what changed. Leave out passwords and verification codes."
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={busy}
          onClick={() => resolve(false)}
        >
          <Check size={16} />
          Mark done
        </button>
        <button disabled={busy} onClick={() => resolve(true)}>
          <X size={16} />
          Dismiss
        </button>
      </div>
    </section>
  );
}
export function Inbox({ state, notify }: { state: State; notify: Notify }) {
  const items = state.tasks.filter(
    (t) => t.status === "Needs Human" && t.human,
  );
  if (!items.length)
    return (
      <div className="list">
        <p className="emptyInbox">Nothing needs you right now.</p>
      </div>
    );
  return (
    <div className="list">
      {items.map((t) => (
        <Item key={t.id} task={t} state={state} notify={notify} />
      ))}
    </div>
  );
}
