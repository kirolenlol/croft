import { useEffect, useRef, useState } from "react";
export type Weather = "clear" | "rain" | "snow" | "leaves";
type Options = {
  light: "auto" | "sunset" | "night";
  weather: Weather;
  sound: boolean;
};
const initial: Options = { light: "auto", weather: "leaves", sound: false };
export function useDisplay(messages: number) {
  const [options, set] = useState<Options>(() => {
    try {
      return {
        ...initial,
        ...JSON.parse(localStorage.getItem("croft.look") || "{}"),
      };
    } catch {
      return initial;
    }
  });
  const [date, time] = useState(() => new Date());
  const audio = useRef<AudioContext | null>(null),
    prev = useRef(messages);
  function ring() {
    const ctx = audio.current;
    if (!ctx) return;
    for (const [i, hz] of [659.25, 987.77, 1318.51].entries()) {
      const note = ctx.createOscillator(),
        gain = ctx.createGain(),
        at = ctx.currentTime + i * 0.092;
      note.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.043, at + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.72);
      note.connect(gain).connect(ctx.destination);
      note.start(at);
      note.stop(at + 0.8);
    }
  }
  useEffect(() => {
    const timer = setInterval(() => time(new Date()), 30000);
    return () => {
      clearInterval(timer);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (options.sound && prev.current && messages > prev.current) ring();
    prev.current = messages;
  }, [messages, options.sound]);
  useEffect(() => {
    if (!options.sound) return;
    function enable() {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    }
    document.addEventListener("pointerdown", enable, { once: true });
    return () => document.removeEventListener("pointerdown", enable);
  }, [options.sound]);
  const h = date.getHours() + date.getMinutes() / 60;
  const night =
    options.light === "night"
      ? 1
      : options.light === "sunset"
        ? 0
        : Math.max(0, Math.min(1, (Math.abs(h - 12.5) - 5.5) / 2));
  function update(patch: Partial<Options>) {
    const value = { ...options, ...patch };
    set(value);
    localStorage.setItem("croft.look", JSON.stringify(value));
    if (patch.sound) {
      audio.current ??= new AudioContext();
      void audio.current.resume();
      ring();
    }
  }
  return { options, update, night };
}
export function Display({ options, update }: ReturnType<typeof useDisplay>) {
  return (
    <section>
      <h3>Town atmosphere</h3>
      <div className="fields">
        <label>
          Lighting
          <select
            value={options.light}
            onChange={(e) =>
              update({ light: e.target.value as Options["light"] })
            }
          >
            <option value="auto">Local day and night</option>
            <option value="sunset">Golden hour</option>
            <option value="night">Lantern light</option>
          </select>
        </label>
        <label>
          Weather
          <select
            value={options.weather}
            onChange={(e) => update({ weather: e.target.value as Weather })}
          >
            <option value="clear">Clear</option>
            <option value="leaves">Drifting leaves</option>
            <option value="rain">Rain</option>
            <option value="snow">Snow</option>
          </select>
        </label>
      </div>
      <label>
        <input
          type="checkbox"
          checked={options.sound}
          onChange={(e) => update({ sound: e.target.checked })}
        />{" "}
        Chime for new replies
      </label>
    </section>
  );
}
