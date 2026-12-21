import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Map as MapIcon,
  CircleHelp,
  UsersRound,
  Activity as Pulse,
  Columns3,
  Coins,
  Focus,
  House,
  MessagesSquare,
  Minus,
  Pause,
  Play,
  Plus,
  Settings as Gear,
  Sun,
  X,
  ChevronRight,
  ChevronLeft,
  FlaskConical,
  Wrench,
  Landmark,
  Inbox as InboxIcon,
} from "lucide-react";
import {
  isPlan,
  roster,
  totals,
  type Agent,
  type Channel,
} from "@croft/shared";
import { useTown, post, time, usd, notifyKey } from "./api";
import { Chat } from "./Chat";
import { Board } from "./Board";
import { useDisplay } from "./Display";
import { Bank } from "./Bank";
import { Inbox } from "./Inbox";
import { Activity } from "./Activity";
import { RoleCreator } from "./RoleCreator";
import { Settings } from "./Settings";
import { AgentCard } from "./AgentCard";
import type { Mood } from "./town/Villagers";
function districts(ids: Agent[]) {
  const groups: { name: string; members: Agent[] }[] = [
    { name: "Town Square", members: ["mayor", "coder"] },
    { name: "Copper Lane", members: ["banker", "auditor"] },
    { name: "Workshop Row", members: ["secondary", "debugger"] },
    { name: "Library Green", members: ["researcher", "archivist"] },
    { name: "Studio Walk", members: ["designer", "social"] },
    { name: "Foundry Road", members: ["qa", "devops"] },
    { name: "Post Hill", members: ["postmaster"] },
  ];
  for (const id of ids.filter((i) => i.startsWith("custom-"))) {
    const last = groups[groups.length - 1];
    if (last.members.length === 1) last.members.push(id);
    else groups.push({ name: "Orchard " + (groups.length - 6), members: [id] });
  }
  return groups;
}
const Town = lazy(() => import("./town/Town"));
type Panel =
  | "Getting started"
  | "Villagers"
  | "Board"
  | "Activity"
  | "Bank"
  | "Inbox"
  | "Settings"
  | Agent;
const named = [
  "Getting started",
  "Villagers",
  "Board",
  "Activity",
  "Bank",
  "Inbox",
  "Settings",
];
function Clock() {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="clock">
      <Sun size={19} fill="#ffc84c" color="#dc8825" />
      {time(now)}
    </span>
  );
}
export default function App() {
  const [district, move] = useState<number | null>(null);
  const [editing, configure] = useState<Agent>("mayor");
  const { state, online, draft } = useTown();
  const display = useDisplay(
    state?.events.filter((e) => e.kind === "message" && e.actor !== "user")
      .length ?? 0,
  );
  const [panel, open] = useState<Panel | null>(null),
    [chat, show] = useState(innerWidth > 760),
    [channel, change] = useState<Channel>("town");
  const [zoom, scale] = useState(1),
    [toast, say] = useState("");
  const timer = useRef(0);
  function notify(msg: string) {
    say(msg);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => say(""), 5200);
  }
  const humans = state?.tasks.filter((t) => t.status === "Needs Human") ?? [];
  const count = humans.length,
    previous = useRef<number | null>(null);
  const latest = humans.reduce<(typeof humans)[number] | undefined>(
    (a, t) => (!a || (t.human?.at ?? 0) > (a.human?.at ?? 0) ? t : a),
    undefined,
  );
  const need = latest?.human?.need;
  useEffect(() => {
    if (!state) return;
    const before = previous.current;
    previous.current = count;
    if (before === null || count <= before) return;
    notify(
      "Croft needs you: " + (need ?? "open the Inbox") + " (" + count + ")",
    );
    if (
      localStorage.getItem(notifyKey) === "1" &&
      "Notification" in window &&
      Notification.permission === "granted" &&
      navigator.serviceWorker
    )
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification("Croft needs you", {
            body: need ?? "A task needs a human.",
            icon: "/icon.svg",
            tag: "croft-human",
          }),
        )
        .catch(() => {});
  }, [count, !state]);
  useEffect(() => {
    document.title = count ? "(" + count + ") Croft" : "Croft";
  }, [count]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("panel") === "inbox")
      open("Inbox");
    function message(e: MessageEvent) {
      if (e.data?.croft === "inbox") open("Inbox");
    }
    navigator.serviceWorker?.addEventListener("message", message);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", message);
  }, []);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") open(null);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);
  if (!state)
    return (
      <div className="loading">
        <img src="/icon.svg" />
        Connecting to Croft…
      </div>
    );
  const { events, paused, config } = state;
  const roles = config.roles;
  const worker = state.tasks.find(
    (t) =>
      t.channel === "town" &&
      ["Todo", "In Progress"].includes(t.status) &&
      t.owner !== "mayor",
  )?.owner;
  const groups = districts(roster(roles)),
    follow = channel === "town" ? (worker ?? "mayor") : channel;
  const current =
    district ??
    Math.max(
      0,
      groups.findIndex((g) => g.members.includes(follow)),
    );
  const overview = current === -1;
  const agents = overview
    ? groups.flatMap((g) => g.members)
    : groups[current].members;
  const handoff = state.tasks.find(
    (t) => t.trail?.length && ["Todo", "In Progress"].includes(t.status),
  );
  const route = handoff?.trail?.length
    ? {
        from: handoff.trail.at(-1)!,
        to: handoff.owner,
        key: handoff.id + handoff.trail.length,
      }
    : undefined;
  const visit = (id: Channel) => {
    move(null);
    change(id);
  };
  const demo = agents.some((a) => config.models[a].provider === "demo");
  function mood(a: Agent): Mood {
    if (paused) return "Paused";
    if (draft?.actor === a) return "Talking";
    const task = state?.tasks.find(
      (t) =>
        t.owner === a &&
        ["In Progress", "Todo", "Blocked", "Needs Human"].includes(t.status),
    );
    if (task?.status === "Needs Human") return "Asking";
    if (task?.status === "Blocked") return "Blocked";
    if (task) return task.status === "Todo" ? "Walking" : "Working";
    return "Idle";
  }
  const moods = Object.fromEntries(agents.map((a) => [a, mood(a)]));
  const close = () => open(null);
  return (
    <main className={chat ? "chatOpen" : ""}>
      <div className="scene">
        <Suspense fallback={<div className="loading">Planting the town…</div>}>
          <Town
            overview={overview}
            route={route}
            night={display.night}
            weather={display.options.weather}
            chat={chat}
            zoom={zoom}
            moods={moods}
            agents={agents}
            roles={roles}
            select={open}
          />
        </Suspense>
      </div>
      {agents.map((a) => (
        <button
          id={"tag-" + a}
          title={roles[a].house}
          key={a}
          onClick={() => open(a)}
          className={"tag " + (overview ? "mini " : "") + moods[a]}
        >
          <i />
          {roles[a].title}
          {moods[a] === "Blocked" || moods[a] === "Asking" ? (
            <b className="ask" aria-label="Needs attention">
              ?
            </b>
          ) : moods[a] === "Working" ? (
            <Wrench size={14} />
          ) : moods[a] === "Talking" ? (
            " …"
          ) : (
            ""
          )}
        </button>
      ))}
      <header>
        <div className="brand panel">
          <img src="/icon.svg" alt="" />
          <h1>Croft</h1>
          <Clock />
        </div>
        <nav className="panel">
          {(
            [
              ["Town", House],
              ["Villagers", UsersRound],
              ["Board", Columns3],
              ["Bank", Landmark],
              ["Activity", Pulse],
              ["Inbox", InboxIcon],
            ] as const
          ).map(([name, Icon]) => (
            <button
              title={name}
              key={name}
              className={
                panel === name || (!panel && name === "Town") ? "active" : ""
              }
              onClick={() => {
                if (name === "Town") move(0);
                open(name === "Town" ? null : name);
              }}
            >
              <Icon size={18} />
              <span>{name}</span>
              {name === "Inbox" && count > 0 && (
                <b className="badge" aria-label={count + " need you"}>
                  {count}
                </b>
              )}
            </button>
          ))}
        </nav>
        <div className="controls">
          <button
            title="Estimated spend"
            onClick={() => open("Activity")}
            className="panel cost"
          >
            <Coins size={20} color="#ba7a1c" fill="#ffd672" />
            {usd(totals(events, "town").usd)}
            <span>
              {Object.values(config.models).some((m) => isPlan(m.provider))
                ? "API today"
                : "today"}
            </span>
          </button>
          <button
            className={"panel pause " + (paused ? "stopped" : "")}
            onClick={() =>
              post("pause", { paused: !paused }).catch((e) => notify(e.message))
            }
            title={paused ? "Resume" : "Pause"}
          >
            {paused ? (
              <Play size={16} fill="currentColor" />
            ) : (
              <Pause size={16} fill="currentColor" />
            )}
            <span>{paused ? "Resume" : "Pause"}</span>
          </button>
          <button
            className="panel settingsBtn"
            title="Settings"
            onClick={() => {
              configure("mayor");
              open("Settings");
            }}
          >
            <Gear size={21} />
          </button>
        </div>
      </header>
      <div
        className="district panel"
        title={agents.map((id) => roles[id].house).join(" · ")}
      >
        <button
          title="Previous district"
          onClick={() => move((current + groups.length - 1) % groups.length)}
        >
          <ChevronLeft size={17} />
        </button>
        <select
          aria-label="District"
          value={current}
          onChange={(e) => move(+e.target.value)}
        >
          <option value={-1}>Whole town</option>
          {groups.map((g, i) => (
            <option key={i} value={i}>
              {g.name}
            </option>
          ))}
        </select>
        <button
          title="Next district"
          onClick={() => move((current + 1) % groups.length)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="mapControls panel">
        <button title="Getting started" onClick={() => open("Getting started")}>
          <CircleHelp />
        </button>
        <button
          title={overview ? "Return to district" : "Explore whole town"}
          onClick={() => {
            move(overview ? null : -1);
            scale(1);
          }}
        >
          <MapIcon />
        </button>
        <button
          title="Zoom out"
          onClick={() => scale(Math.max(0.72, zoom - 0.12))}
        >
          <Minus />
        </button>
        <button
          title="Zoom in"
          onClick={() => scale(Math.min(1.52, zoom + 0.12))}
        >
          <Plus />
        </button>
        <button title="Recenter town" onClick={() => scale(1)}>
          <Focus />
        </button>
      </div>
      {demo && (
        <button
          className="demo panel"
          onClick={() => {
            configure(agents[0]);
            open("Settings");
          }}
        >
          <FlaskConical size={17} />
          {agents.every((a) => config.models[a].provider === "demo")
            ? "Demo mode"
            : "Partial demo"}
          <span>Connect a model</span>
          <ChevronRight size={17} />
        </button>
      )}
      {chat ? (
        <Chat
          state={state}
          draft={draft}
          channel={channel}
          change={visit}
          hide={() => show(false)}
          notify={notify}
        />
      ) : (
        <button className="panel chatBtn" onClick={() => show(true)}>
          <MessagesSquare size={21} />
          Town chat
        </button>
      )}
      {panel && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            className="modal panel"
            role="dialog"
            aria-modal="true"
            aria-label={panel}
          >
            <div className="modalTop">
              <h2>
                {!named.includes(panel)
                  ? roles[panel as Agent].title
                  : panel === "Board"
                    ? "Town board"
                    : panel}
              </h2>
              <button title="Close" onClick={close}>
                <X />
              </button>
            </div>
            <div className="contents">
              {panel === "Getting started" ? (
                <div className="list">
                  <section>
                    <h3>1 · Meet the town</h3>
                    <p>
                      Follow a project from the Mayor’s desk to a villager’s
                      workshop. Click a name to see their role and activity.
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        move(-1);
                        scale(1);
                        close();
                      }}
                    >
                      Explore the town
                    </button>
                  </section>
                  <section>
                    <h3>2 · Choose your team</h3>
                    <p>
                      Try the free Python example in Everyone. For real work,
                      connect one subscription or API key, choose All villagers
                      and check your budgets.
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        configure("mayor");
                        open("Settings");
                      }}
                    >
                      Connect a provider
                    </button>
                  </section>
                  <section>
                    <h3>3 · Build a site</h3>
                    <p>
                      In Everyone, ask “Build a website for a local bakery.”
                      Follow the design, coding and review stages on the board.
                      Download all three approved files into one folder.
                    </p>
                    <button
                      className="primary"
                      onClick={() => {
                        visit("town");
                        show(true);
                        close();
                      }}
                    >
                      Open Everyone
                    </button>
                  </section>
                </div>
              ) : panel === "Villagers" ? (
                <RoleCreator
                  state={state}
                  notify={notify}
                  visit={(id) => {
                    visit(id);
                    show(true);
                    close();
                  }}
                  settings={(id) => {
                    configure(id);
                    open("Settings");
                  }}
                />
              ) : panel === "Board" ? (
                <Board
                  state={state}
                  notify={notify}
                  inbox={() => open("Inbox")}
                />
              ) : panel === "Bank" ? (
                <Bank state={state} notify={notify} />
              ) : panel === "Inbox" ? (
                <Inbox state={state} notify={notify} />
              ) : panel === "Activity" ? (
                <Activity state={state} />
              ) : panel === "Settings" ? (
                <Settings
                  display={display}
                  bank={() => open("Bank")}
                  initial={editing}
                  state={state}
                  notify={notify}
                  close={close}
                />
              ) : (
                <AgentCard
                  state={state}
                  agent={panel}
                  mood={mood(panel)}
                  chat={() => {
                    visit(panel);
                    show(true);
                    close();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {(!online || toast || paused) && (
        <div className="notice" role="status">
          {!online
            ? "Reconnecting…"
            : toast || "Town paused · new work will wait"}
        </div>
      )}
    </main>
  );
}
