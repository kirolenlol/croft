import { z } from "zod";
import { chunks, type Run, type Stop, type Transport } from "./index";
const counts = z.object({
  input_tokens: z.number().nonnegative().optional(),
  output_tokens: z.number().nonnegative(),
});
const event = z.object({
  type: z.string(),
  message: z.object({ usage: counts }).optional(),
  usage: counts.optional(),
  delta: z
    .object({ text: z.string().optional(), stop_reason: z.string().nullish() })
    .optional(),
  stop_reason: z.string().nullish(),
  content: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().optional(),
        input: z.unknown().optional(),
      }),
    )
    .optional(),
});
export function anthropic(post: Transport): Run {
  return async (req, tool, emit) => {
    const response = await post(
      "/messages",
      {
        model: req.model,
        system: req.system,
        max_tokens: req.max,
        ...(req.effort && { output_config: { effort: req.effort } }),
        messages: [{ role: "user", content: req.user }],
        ...(tool && {
          tools: [
            {
              name: tool.name,
              description: tool.description,
              input_schema: tool.schema,
            },
          ],
          tool_choice: { type: "tool", name: tool.name },
        }),
        stream: !!emit,
      },
      req.signal,
    );
    let text = "",
      input,
      output,
      reason: Stop | undefined,
      finished = false;
    for await (const raw of emit
      ? chunks(response)
      : [(await response.json()) as unknown]) {
      const e = event.parse(raw),
        usage = e.usage ?? e.message?.usage;
      input = usage?.input_tokens ?? input;
      output = usage?.output_tokens ?? output;
      const stop = e.stop_reason ?? e.delta?.stop_reason;
      if (stop === "end_turn" || stop === "tool_use") finished = true;
      if (stop === "max_tokens") reason = "length";
      if (stop === "refusal") reason = "declined";
      if (e.type === "error") throw Error("Stream failed");
      const part =
        e.delta?.text ??
        e.content
          ?.map((c) =>
            tool
              ? c.type === "tool_use"
                ? JSON.stringify(c.input)
                : ""
              : (c.text ?? ""),
          )
          .join("") ??
        "";
      text += part;
      if (part) emit?.(part);
    }
    if (tool && finished && !text) reason ??= "no-tool";
    return {
      text: finished ? text : "",
      usage:
        input !== undefined && output !== undefined ? { input, output } : null,
      ...(reason && { stop: reason }),
    };
  };
}
