import { Notes } from "./Notes";
import { totals, type Agent, type State } from "@croft/shared";
import { Avatar } from "./Chat";
import { Activity } from "./Activity";
import { usd } from "./api";
export function AgentCard({
  state,
  agent,
  mood,
  chat,
}: {
  state: State;
  agent: Agent;
  mood: string;
  chat: () => void;
}) {
  const role = state.config.roles[agent],
    model = state.config.models[agent];
  const task = state.tasks.find(
    (t) =>
      t.owner === agent &&
      ["In Progress", "Needs Human", "Blocked", "Todo"].includes(t.status),
  );
  return (
    <>
      <div className="profile">
        <Avatar animal={role.animal} />
        <div>
          <strong>{role.house}</strong>
          <p>
            {mood === "Asking" ? "Needs you" : mood} · {model.model}
          </p>
        </div>
      </div>
      <p>
        {role.goal} {role.limits}
      </p>
      <section>
        {task?.title || "No current task"}
        {task?.status === "Needs Human" && task.human && (
          <p className="need">{task.human.need}</p>
        )}
        {task?.result && <p>{task.result}</p>}
      </section>
      <p>
        {usd(totals(state.events, agent).usd)} of{" "}
        {usd(state.config.limits[agent].dailyUsd)} today
      </p>
      <button className="primary" onClick={chat}>
        Message {role.title}
      </button>
      <Notes state={state} channel={agent} />
      <h3>Recent activity</h3>
      <Activity state={state} agent={agent} />
    </>
  );
}
