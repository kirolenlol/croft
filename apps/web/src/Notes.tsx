import { useState } from "react";
import { type State, type Channel } from "@croft/shared";
import { post } from "./api";
export function Notes({
  state,
  channel,
  search = "",
}: {
  state: State;
  channel: Channel;
  search?: string;
}) {
  const [note, set] = useState(""),
    [error, report] = useState(""),
    [busy, wait] = useState(false);
  const entries = state.events
    .filter(
      (e) =>
        e.kind === "memory" &&
        e.channel === channel &&
        e.text.toLowerCase().includes(search.toLowerCase()),
    )
    .reverse();
  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          report("");
          wait(true);
          try {
            await post("memory", { channel, text: note });
            set("");
          } catch (e) {
            report((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          {channel === "town"
            ? "Shared note"
            : "Private note for this villager"}
          <textarea
            maxLength={4000}
            className="details"
            placeholder={
              channel === "town"
                ? "What should the town remember?"
                : "Used only in direct messages with this role."
            }
            value={note}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button type="submit" disabled={!note.trim() || busy}>
          Save note
        </button>
        {error && <p className="error">{error}</p>}
      </form>
      {entries.map((e, i) => (
        <section key={i}>
          <strong>
            {e.actor === "user" || e.actor === "town"
              ? "Note"
              : state.config.roles[e.actor].title}
          </strong>
          <p>{e.text}</p>
        </section>
      ))}
    </>
  );
}
