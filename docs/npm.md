# Croft

A cozy, local-first town where AI agents plan, build and review work together. Bring any model, or try the free offline demo first.

```sh
npx croft-town
```

Needs Node.js 22.13 or later. Croft opens at http://127.0.0.1:4310 and keeps your town in `~/.croft`. Nothing leaves your computer until you connect a model provider.

- **Demo first:** ask the town to **Write a hello-world Python script**. It makes no model calls.
- **Then connect a model:** an API key, OpenRouter or local Ollama work straight away. For your ChatGPT plan, GitHub Copilot or Qwen Code, first run `npx croft-town add chatgpt` (or `copilot`, `qwen`). These official sign-in tools are large, so Croft only downloads the one you want.
- **Payments and posting are off** until you turn them on.

Guides, safety notes and source: https://github.com/kirolenlol/croft
