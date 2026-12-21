import {
  totals,
  hasRates,
  isRuntime,
  type Agent,
  type State,
  type Usage,
  type Model,
} from "@croft/shared";
import { estimateCost, type Request, type Tool } from "./providers";
export function reserve(
  req: Request,
  tool: Tool | undefined,
  model: Model,
): Usage {
  // Count UTF-8 bytes and allow room for provider-side framing and the tool schema.
  const tokens = {
    input:
      Buffer.byteLength(req.system + req.user + JSON.stringify(tool ?? {})) +
      (isRuntime(model.provider) ? 12000 : 1024),
    output: req.max,
  };
  return {
    ...tokens,
    usd: hasRates(model.provider) ? estimateCost(tokens, model.rates) : 0,
    model: model.model,
    provider: model.provider,
    estimated: true,
  };
}
export function budgetError(
  state: State,
  actor: Agent,
  next: Usage,
  now = Date.now(),
) {
  for (const who of ["town", actor] as const) {
    const cap = state.config.limits[who];
    for (const month of [false, true]) {
      const t = totals(state.events, who, month, now);
      if (
        t.tokens + next.input + next.output >
          (month ? cap.monthlyTokens : cap.dailyTokens) ||
        t.usd + next.usd > (month ? cap.monthlyUsd : cap.dailyUsd) + 1e-12
      )
        return (
          (who === "town" ? "Town" : "Agent") +
          (month ? " monthly" : " daily") +
          " budget cannot cover this call. Check limits in Settings."
        );
    }
  }
}
