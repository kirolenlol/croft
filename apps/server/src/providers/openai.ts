import { z } from "zod";
import { chunks, type Run, type Stop, type Transport } from "./index";
const message = z.object({
  content: z.string().nullish(),
  refusal: z.string().nullish(),
  tool_calls: z
    .array(z.object({ function: z.object({ arguments: z.string() }) }))
    .optional(),
});
const event = z.object({
  choices: z.array(
    z.object({
      delta: message.optional(),
      message: message.optional(),
      finish_reason: z.string().nullish(),
    }),
  ),
  usage: z
    .object({
      prompt_tokens: z.number().nonnegative(),
      completion_tokens: z.number().nonnegative(),
    })
    .nullish(),
});
export function openai(post: Transport, compat = false): Run {
  return async (req, tool, emit, json) => {
    const response = await post(
      "/chat/completions",
      {
        model: req.model,
        ...(compat
          ? { max_tokens: req.max }
          : { max_completion_tokens: req.max }),
        ...(req.effort && { reasoning_effort: req.effort }),
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        ...(tool && {
          tools: [
            {
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.schema,
              },
            },
          ],
          tool_choice: { type: "function", function: { name: tool.name } },
        }),
        ...(json && { response_format: { type: "json_object" } }),
        ...(emit && { stream: true, stream_options: { include_usage: true } }),
      },
      req.signal,
    );
    let text = "",
      usage = null,
      stop: Stop | undefined,
      finished = false;
    for await (const raw of emit
      ? chunks(response)
      : [(await response.json()) as unknown]) {
      const e = event.parse(raw),
        choice = e.choices[0],
        m = choice?.message ?? choice?.delta;
      if (e.usage)
        usage = {
          input: e.usage.prompt_tokens,
          output: e.usage.completion_tokens,
        };
      const part =
        (tool ? m?.tool_calls?.[0]?.function.arguments : m?.content) ?? "";
      if (
        choice?.finish_reason === "stop" ||
        choice?.finish_reason === "tool_calls"
      )
        finished = true;
      if (choice?.finish_reason === "length") stop = "length";
      if (choice?.finish_reason === "content_filter" || m?.refusal)
        stop = "declined";
      text += part;
      if (part) emit?.(part);
    }
    if (tool && finished && !text) stop ??= "no-tool";
    return { text: finished ? text : "", usage, ...(stop && { stop }) };
  };
}
