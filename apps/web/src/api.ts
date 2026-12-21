/// <reference types="vite/client" />
import { useEffect, useState } from "react";
import type { Entry, State, Draft } from "@croft/shared";
export async function post<T = unknown>(
  path: string,
  body: unknown,
): Promise<T> {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-croft": "1" },
    body: JSON.stringify(body),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(result.error || result.message || "Request failed");
  return result;
}
export function useTown() {
  const [state, set] = useState<State>(),
    [draft, stream] = useState<Draft | null>(null),
    [online, connect] = useState(false);
  useEffect(() => {
    let ws: WebSocket,
      timer: number,
      closed = false;
    function open() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/events",
      );
      ws.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.state) {
          connect(true);
          set(data.state);
        }
        if (
          data.entries?.some(
            (e: Entry) =>
              (e.kind === "message" && e.actor !== "user") ||
              (e.kind === "error" && e.task),
          )
        )
          stream(null);
        if (data.entries)
          set((previous) => {
            if (!previous) return previous;
            const next = {
              ...previous,
              keys: data.keys,
              events: [...previous.events, ...data.entries],
            };
            for (const event of data.entries as Entry[]) {
              if (event.task)
                next.tasks = [
                  event.task,
                  ...next.tasks.filter((t) => t.id !== event.task?.id),
                ];
              if (event.config) next.config = event.config;
              if (event.paused !== undefined) next.paused = event.paused;
            }
            return next;
          });
        if ("draft" in data) stream(data.draft);
      };
      ws.onclose = () => {
        connect(false);
        stream(null);
        if (!closed) timer = window.setTimeout(open, 1600);
      };
    }
    open();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws.close();
    };
  }, []);
  return { state, draft, online };
}
export const time = (t: number) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const usd = (v: number) => "$" + v.toFixed(v > 0 && v < 0.01 ? 5 : 2);
export type Notify = (text: string) => void;
export const notifyKey = "croft.notify";
