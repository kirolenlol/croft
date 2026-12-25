# Add a provider

For OpenAI-compatible APIs, extend the server endpoint map and use the compatibility transport. Use planKeys for a documented subscription-key endpoint. For native account runtimes, add an implementation of Account in apps/server/src/providers, register it in app.ts and add a Settings option. Keep the user on the selected billing source. A failed plan request must block without falling back to a paid key.

1. Add the provider ID to the shared providers tuple, the key status defaults and the Settings discovery options. Keep model IDs out of code.
2. Implement a transport in apps/server/src/providers. Reuse the Adapter contract in index.ts. Implement chat, stream, toolCall, listModels and estimateCost. The transport receives a server-side secret, a cancellation signal and an output token bound. Most services count hidden thinking toward that bound, so add the provider to `effortSetting` if its API documents a low thinking level.
3. Choose a fixed HTTPS origin. Reject redirects. Validate response bodies before using them. Normalize input and output tokens, stop reason, streaming text and tool arguments. Return null usage if unavailable. Set `stop` when a reply was cut off, declined or ignored the tool. Never show or log headers or raw provider error bodies.
4. Support manual model entry for providers without discovery. If the model list is public, add an address that needs the key to `keyChecks`, so a mistyped key never looks connected. Retry a native-tool request with JSON arguments only when the provider rejects or ignores the tool, within the same output bound. Validate both paths with the same server-side policy. Price each call using the configured per-million rates.
5. Extend the fixture tests for discovery, malformed payloads, streaming, cancellation, missing usage, role-specific tools and the one-key workflow.

Reference transports implement [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) and [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create).
