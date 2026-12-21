import { Notes } from "./Notes";
import { useState } from "react";
import {
  MessageCircle,
  Copy,
  Plus,
  Pencil,
  SlidersHorizontal,
  BookOpen,
  UsersRound,
} from "lucide-react";
import {
  roster,
  providerNames,
  tools,
  accessLevels,
  toolLevels,
  type Agent,
  type State,
  type Role,
} from "@croft/shared";
import { post, type Notify } from "./api";
import { Avatar } from "./Chat";

export function RoleCreator({
  state,
  visit,
  settings,
  notify,
}: {
  state: State;
  visit: (id: Agent) => void;
  settings: (id: Agent) => void;
  notify: Notify;
}) {
  const { roles, models, limits } = state.config;
  const ids = roster(roles);
  const [edit, set] = useState<{
    id: Agent;
    role: Role;
    source: Agent;
    modelFrom: Agent;
    blank: boolean;
    cap: number;
  } | null>(null);
  const [archive, show] = useState(false),
    [search, find] = useState("");
  const [pending, wait] = useState(false);
  function begin(source: Agent, clone = false, blank = false) {
    const id: Agent = clone ? `custom-${crypto.randomUUID()}` : source;
    const role = structuredClone(roles[source]);
    if (clone) role.tools = role.tools.filter((tool) => tool !== "escalate");
    if (clone) role.title = blank ? "" : role.title.slice(0, 44) + " copy";
    if (blank) {
      role.goal = "";
      role.methods = "";
      role.house = "Cottage";
      role.tools = [];
      role.limits = "Advice only.";
    }
    set({
      id,
      role,
      blank,
      source,
      modelFrom: source,
      cap: limits[source].dailyUsd,
    });
  }
  if (edit) {
    const { role, id, modelFrom, cap } = edit;
    const fresh = !roles[id];
    const patch = (p: Partial<Role>) =>
      set({ ...edit, role: { ...role, ...p } });
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            ids.some(
              (a) =>
                a !== id &&
                roles[a].title.toLowerCase() ===
                  role.title.trim().toLowerCase(),
            )
          )
            return notify("Choose a unique role title.");
          const next = structuredClone(state.config);
          next.roles[id] = role;
          next.models[id] = models[modelFrom];
          next.limits[id] = { ...limits[edit.source], dailyUsd: cap };
          wait(true);
          try {
            await post("settings", next);
            set(null);
            find("");
            notify(role.title + " saved");
          } catch (err) {
            notify((err as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <h3>{fresh ? "New villager" : "Edit " + roles[id].title}</h3>
        {fresh && (
          <label>
            Template
            <select
              value={edit.blank ? "" : edit.source}
              onChange={(e) =>
                e.target.value
                  ? begin(e.target.value as Agent, true)
                  : begin("researcher", true, true)
              }
            >
              <option value="">Blank role</option>
              {ids.map((a) => (
                <option value={a} key={a}>
                  {roles[a].title}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="fields">
          <label>
            Role title
            <input
              required
              maxLength={50}
              value={role.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label>
            House
            <input
              required
              maxLength={50}
              value={role.house}
              onChange={(e) => patch({ house: e.target.value })}
            />
          </label>
        </div>
        {(["persona", "goal", "methods", "limits"] as const).map((key) => (
          <label key={key}>
            {key[0].toUpperCase() + key.slice(1)}
            <textarea
              className="details"
              required
              maxLength={1000}
              value={role[key]}
              onChange={(e) => patch({ [key]: e.target.value })}
            />
          </label>
        ))}
        <h3>Allowed actions</h3>
        <label>
          Permission level
          <select
            value={role.access ?? "write"}
            onChange={(e) =>
              patch({ access: e.target.value as Role["access"] })
            }
          >
            <option value="advice">Advice only</option>
            <option value="read">Read</option>
            <option value="coordinate">Read and delegate</option>
            <option value="write">Read, delegate and write</option>
          </select>
        </label>
        <p>Only checked actions within this level are enabled.</p>
        {tools.map((tool) => (
          <label key={tool}>
            <input
              type="checkbox"
              checked={
                role.tools.includes(tool) &&
                accessLevels.indexOf(role.access ?? "write") >=
                  accessLevels.indexOf(toolLevels[tool])
              }
              disabled={
                accessLevels.indexOf(role.access ?? "write") <
                  accessLevels.indexOf(toolLevels[tool]) ||
                (tool === "escalate" && id !== "postmaster") ||
                (tool === "write_file" &&
                  id !== "coder" &&
                  id !== "secondary" &&
                  !id.startsWith("custom-"))
              }
              onChange={(e) =>
                patch({
                  tools: e.target.checked
                    ? [...role.tools, tool]
                    : role.tools.filter((t) => t !== tool),
                })
              }
            />{" "}
            {tool === "escalate"
              ? "Reroute or escalate blocked tasks"
              : tool === "archive"
                ? "Recall shared archive notes"
                : tool === "delegate"
                  ? "Assign work to another villager"
                  : tool === "save_note"
                    ? "Save a shared note on request"
                    : tool === "read_file"
                      ? "Read a town file named by the user"
                      : "Write one new workspace file"}
          </label>
        ))}
        <div className="fields">
          <label>
            Animal
            <select
              value={role.animal}
              onChange={(e) =>
                patch({ animal: e.target.value as Role["animal"] })
              }
            >
              <option value="fox">Fox</option>
              <option value="bear">Bear</option>
              <option value="rabbit">Rabbit</option>
            </select>
          </label>
          <label>
            Accessory
            <select
              value={
                role.accessory ?? (role.animal === "rabbit" ? "hat" : "none")
              }
              onChange={(e) =>
                patch({ accessory: e.target.value as Role["accessory"] })
              }
            >
              <option value="none">None</option>
              <option value="glasses">Glasses</option>
              <option value="hat">Cap</option>
              <option value="bow">Bow</option>
            </select>
          </label>
          <label>
            Coat color
            <input
              type="color"
              value={role.color}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </label>
          <label>
            Copy model from
            <select
              value={modelFrom}
              onChange={(e) =>
                set({ ...edit, modelFrom: e.target.value as Agent })
              }
            >
              {ids.map((a) => (
                <option key={a} value={a}>
                  {roles[a].title} · {models[a].model}
                </option>
              ))}
            </select>
          </label>
          <label>
            Daily API cap ($)
            <input
              required
              type="number"
              min="0"
              step="any"
              value={cap}
              onChange={(e) => set({ ...edit, cap: +e.target.value })}
            />
          </label>
        </div>
        <p>
          Use the sliders beside a villager to change their provider, model or
          other limits.
        </p>
        <div className="save row">
          <button className="primary" disabled={pending}>
            {fresh ? "Create villager" : "Save villager"}
          </button>
          <button type="button" onClick={() => set(null)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }
  const matches = (s: string) => s.toLowerCase().includes(search.toLowerCase());
  const tasks = state.tasks.filter(
    (t) =>
      t.channel === "town" &&
      t.status === "Done" &&
      matches(t.title + " " + t.result),
  );
  return (
    <>
      <div className="tabs sourceTabs">
        <button
          className={!archive ? "chosen" : ""}
          onClick={() => {
            show(false);
            find("");
          }}
        >
          <UsersRound size={17} />
          Roster · {ids.length}
        </button>
        <button
          className={archive ? "chosen" : ""}
          onClick={() => {
            show(true);
            find("");
          }}
        >
          <BookOpen size={17} />
          Town Archive
        </button>
      </div>
      <div className="row rosterSearch">
        <input
          aria-label="Search"
          placeholder={
            archive ? "Search notes and town work" : "Find a role or house"
          }
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        {!archive && (
          <button
            className="primary"
            onClick={() => begin("researcher", true, true)}
          >
            <Plus size={16} />
            New villager
          </button>
        )}
      </div>
      {archive && <Notes state={state} channel="town" search={search} />}
      {archive ? (
        tasks.length ? (
          tasks.map((t) => (
            <section key={t.id}>
              <strong>{t.title}</strong>
              <p>{t.result}</p>
              {roles[t.owner].title}
              {t.file && <a href={"/api/files/" + t.id}>{t.file}</a>}
            </section>
          ))
        ) : (
          <p>
            No matching town results. Private messages stay outside the archive.
          </p>
        )
      ) : (
        ids
          .filter((a) => matches(roles[a].title + " " + roles[a].house))
          .map((a) => {
            const r = roles[a];
            return (
              <div className="member" key={a}>
                <button
                  className="identity"
                  title={"Message " + r.title}
                  onClick={() => visit(a)}
                >
                  <Avatar animal={r.animal} />
                  <span>
                    {r.title}
                    <em>
                      {r.house} · {providerNames[models[a].provider]}
                    </em>
                  </span>
                </button>
                <button title={"Chat with " + r.title} onClick={() => visit(a)}>
                  <MessageCircle />
                </button>
                <button
                  title={"Model for " + r.title}
                  onClick={() => settings(a)}
                >
                  <SlidersHorizontal />
                </button>
                <button title={"Edit " + r.title} onClick={() => begin(a)}>
                  <Pencil />
                </button>
                <button
                  title={"Clone " + r.title}
                  onClick={() => begin(a, true)}
                >
                  <Copy />
                </button>
              </div>
            );
          })
      )}
    </>
  );
}
