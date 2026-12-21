import { sample, type Config, type Entry, type Model } from "./index";
import { defaultIds, roles, type Agent } from "./roles";
function perAgent<T>(value: T) {
  return Object.fromEntries(
    defaultIds.map((id) => [id, structuredClone(value)]),
  ) as Record<Agent, T>;
}
export function defaults(): Config {
  const demo: Model = {
    provider: "demo",
    model: "Offline demo",
    rates: { input: 3, output: 15 },
    json: false,
  };
  const limits = {
    dailyUsd: 2,
    monthlyUsd: 20,
    dailyTokens: 50000,
    monthlyTokens: 500000,
  };
  return {
    version: 3,
    tickMs: 900,
    roles: structuredClone(roles),
    models: perAgent(demo),
    limits: {
      town: {
        ...limits,
        dailyUsd: 4,
        monthlyUsd: 40,
        dailyTokens: 100000,
        monthlyTokens: 1000000,
      },
      ...perAgent(limits),
    },
  };
}
export function seed(at: number): Entry[] {
  return [
    {
      at,
      kind: "task",
      actor: "town",
      text: "Sample task added",
      task: {
        id: "sample",
        title: sample,
        status: "Backlog",
        owner: "mayor",
        steps: 0,
        channel: "town",
      },
    },
    {
      at,
      kind: "message",
      actor: "mayor",
      channel: "town",
      text: "Welcome to Croft! I’m the Mayor. Tell us what you’d like to build and I’ll get the town working on it.",
    },
    {
      at,
      kind: "message",
      actor: "coder",
      channel: "town",
      text: "Primary Coder here! I’m ready to write some code.",
    },
  ];
}
