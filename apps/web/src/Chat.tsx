import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  MessagesSquare,
  Minus,
  UsersRound,
  Download,
  Sparkles,
} from "lucide-react";
import {
  roster,
  type Role,
  sample,
  type State,
  type Draft,
  type Channel,
} from "@croft/shared";
import { post, time, type Notify } from "./api";
export function Avatar({ animal }: { animal: Role["animal"] }) {
  const fox = animal === "fox";
  return (
    <svg viewBox="0 0 48 48" className="avatar" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill={fox ? "#ffdfae" : "#bde2e2"} />
      {animal === "bear" ? (
        <>
          {[11, 37].map((x) => (
            <g key={x}>
              <circle cx={x} cy="14" r="7" fill="#a96543" />
              <circle cx={x} cy="14" r="4" fill="#f7b398" />
            </g>
          ))}
          <ellipse cx="24" cy="27" rx="19" ry="16" fill="#bc754b" />
          <ellipse cx="24" cy="34" rx="8" ry="6" fill="#ffe2ba" />
        </>
      ) : fox ? (
        <>
          <path fill="#c25c31" d="M6 28 7 6q1-3 12 8h10Q42 2 42 7v22Z" />
          <path fill="#613729" d="M10 19V10l8 6m12 0 9-6-1 9" />
          <path fill="#ef8439" d="M3 31Q6 11 24 12q17 0 21 19L24 41Z" />
          <path fill="#fff2d8" d="M4 31q6-9 20 0 14-9 20 0-20 21-40 0" />
        </>
      ) : (
        <>
          {[16, 32].map((x) => (
            <g key={x}>
              <ellipse cx={x} cy="14" rx="5" ry="13" fill="#fff6dd" />
              <ellipse cx={x} cy="13" rx="2.3" ry="8.3" fill="#f3ad90" />
            </g>
          ))}
          <ellipse cx="24" cy="28" rx="18" ry="14" fill="#fffae5" />
          <path fill="#2b8491" d="M8 21Q12 8 24 10q13 0 16 11Z" />
          <rect x="11" y="19" width="26" height="4" rx="2" fill="#195965" />
          <circle cx="24" cy="15" r="3" fill="#ffce66" />
        </>
      )}
      {[16, 32].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={fox ? 25 : 28} rx="1.7" ry="2.4" fill="#392820" />
          <ellipse
            cx={x < 24 ? 12 : 36}
            cy={fox ? 29 : 32}
            rx="3"
            ry="1.7"
            fill="#f79876"
          />
        </g>
      ))}
      <path
        d="M21 33q3 3 6 0M22 30h4l-2 2z"
        fill="#3b2922"
        stroke="#3b2922"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Chat({
  state,
  channel,
  change,
  hide,
  draft,
  notify,
}: {
  state: State;
  channel: Channel;
  change: (c: Channel) => void;
  hide: () => void;
  draft: Draft | null;
  notify: Notify;
}) {
  const pending = useRef(false);
  const roles = state.config.roles;
  const [messages, setMessages] = useState<Partial<Record<Channel, string>>>(
      {},
    ),
    end = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const body = messages[channel] ?? "";
  const write = (value: string) =>
    setMessages((prev) => ({ ...prev, [channel]: value }));
  const log = state.events.filter(
    (e) =>
      (e.kind === "message" && e.channel === channel) ||
      (e.kind === "error" && e.task?.channel === channel),
  );
  const active = state.tasks.find(
    (t) =>
      t.channel === channel &&
      !(t.operation?.kind === "post" && t.operation.due > Date.now()) &&
      ["In Progress", "Todo"].includes(t.status),
  );
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [channel, log.length, draft, active?.status]);
  async function submit() {
    if (!body.trim() || pending.current) return;
    pending.current = true;
    try {
      await post("messages", { channel, text: body });
      setMessages((prev) =>
        prev[channel] === body ? { ...prev, [channel]: "" } : prev,
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      pending.current = false;
    }
  }
  return (
    <aside className="chat panel" aria-label="Chat">
      <div className="chatTop">
        <MessagesSquare size={23} />
        <h2>Town chat</h2>
        <button title="Minimize chat" onClick={hide}>
          <Minus />
        </button>
      </div>
      <div className="tabs chatTabs">
        <button
          className={channel === "town" ? "chosen" : ""}
          onClick={() => change("town")}
        >
          <UsersRound size={17} />
          Everyone
        </button>
        <label className={channel !== "town" ? "chosen" : ""}>
          {channel !== "town" && <Avatar animal={roles[channel].animal} />}
          <select
            aria-label="Direct message"
            value={channel}
            onChange={(e) => change(e.target.value as Channel)}
          >
            <option value="town">Direct message</option>
            {roster(roles).map((id) => (
              <option key={id} value={id}>
                {roles[id].title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="log" aria-live="polite">
        {!log.length && (
          <div className="empty">
            Start a conversation with{" "}
            {channel !== "town" && roles[channel].title}. For file delivery,
            message Everyone.
          </div>
        )}
        {log.map((e, i) => {
          const who = e.actor === "user" || e.actor === "town" ? null : e.actor;
          const date = new Date(e.at).toDateString();
          return (
            <div key={i}>
              {(!i || date !== new Date(log[i - 1].at).toDateString()) && (
                <div className="day">
                  {date === new Date().toDateString() ? "Today" : date}
                </div>
              )}
              {e.kind === "error" ? (
                <p className="error">{e.text}</p>
              ) : (
                <article className={who ? "bubble" : "bubble mine"}>
                  {who && <Avatar animal={roles[who].animal} />}
                  <div>
                    <div className="byline">
                      {who ? roles[who].title : "You"}

                      <time>{time(e.at)}</time>
                    </div>
                    <div className="speech">
                      {e.text}
                      {e.task?.artifacts?.map((name) => (
                        <a
                          key={name}
                          href={
                            "/api/files/" +
                            e.task!.id +
                            "?name=" +
                            encodeURIComponent(name)
                          }
                        >
                          <Download size={15} />
                          {name}
                        </a>
                      ))}
                      {e.task?.file && !e.task.artifacts && (
                        <a href={"/api/files/" + e.task.id}>
                          <Download size={15} />
                          {e.task.file}
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              )}
            </div>
          );
        })}
        {draft?.channel === channel ? (
          <div className="speech">{draft.text}</div>
        ) : (
          active && (
            <p>
              {state.paused
                ? "Queued while paused"
                : roles[active.owner].title + " is thinking…"}
            </p>
          )
        )}
        <div ref={end} />
      </div>
      {channel === "town" && !body && !active && log.length <= 2 && (
        <button
          className="suggest"
          onClick={() => {
            write(sample);
            input.current?.focus();
          }}
        >
          <Sparkles size={16} />
          Write a hello-world Python script
          <ArrowUpRight size={16} />
        </button>
      )}
      <div className="composer">
        <textarea
          ref={input}
          aria-label="Message"
          placeholder={
            "Message " +
            (channel === "town" ? "the town" : roles[channel].title) +
            "…"
          }
          maxLength={4000}
          value={body}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <button title="Send message" disabled={!body.trim()} onClick={submit}>
          <ArrowUp />
        </button>
      </div>
    </aside>
  );
}
