# Croft

**A cozy little town where AI agents work together, on your own computer.** Tell the Mayor what you want, watch the villagers pass the work along, and download the result.

![Asking the town for a Python script: the Mayor assigns it, the Primary Coder writes it, and the finished file appears on the Board](docs/demo.gif)

```sh
npx croft-town
```

The first time, npm asks before downloading it. Press Enter. Croft opens in your browser with a free offline demo, so you can try it before connecting anything. You need [Node.js](https://nodejs.org) 22.13 or later. Works on Windows, macOS and Linux.

## Why Croft

- **See what your agents are doing.** Every handoff, file, token and cent shows up in the town, on the Board and in Activity.
- **Bring any model, or several.** Use your ChatGPT plan, GitHub Copilot, API keys, OpenRouter or local Ollama. Each villager can have a different one.
- **Stay in charge of spending.** Daily and monthly limits per villager and for the whole town are checked before every call. Croft never quietly moves a failed plan request to a paid key.
- **Local first.** Your town, keys and files stay on your computer. There is no Croft account, server or tracking.
- **Careful by default.** Payments, posts and publishing start off, need commands you type yourself, and have hard caps.

Croft comes with 13 villagers: a Mayor, two coders, a debugger, a designer, a QA tester, a researcher and more. Change their jobs, houses, looks and models, or create your own.

![The whole town with its 13 villagers](docs/map.png)

## First five minutes

1. Send the suggested message, **Write a hello-world Python script**.
2. Watch the Mayor hand it to the Primary Coder, then open **Board** and download `hello.py`.
3. Open **Settings** and [connect a model](docs/accounts.md). The demo only knows that one script.
4. Give **All villagers** a model and ask for something real: **Build a website for a local bakery**. The Mayor plans it, the Designer writes a spec, the Primary Coder builds it, and the Debugger and QA Tester check it.

## What works today

Croft is an early preview. Automated tests run on every change, but they use simulated services. This is what that means in practice:

| Part | Status |
| --- | --- |
| Town, demo, chat, Board, Inbox, budgets, backup and restore | Tested automatically, including in a real browser |
| `npx` package on Windows, macOS and Linux; Docker | Installed and used automatically on every change |
| ChatGPT plan sign-in and daily work | Used for real by the maintainer |
| GitHub Copilot sign-in, files, Pause and Retry | Tried for real on the Free plan |
| Local models with Ollama: files, Pause and Retry | Tried for real with `gemma4:26b` |
| Other accounts and API providers | Built to each provider's documentation, tested with simulated replies |
| Notion board, Telegram, phone access | Optional and off. Tested with simulated services |
| Posting, GitHub drafts, Vercel previews, Stripe transfers | Optional and off. Tested with simulated services. **Not independently security reviewed, so treat them as experimental** |

If something works, or doesn't, with your account, [tell us](https://github.com/kirolenlol/croft/issues/new/choose). Those reports are some of the most useful contributions right now.

## Around the town

- **Villagers:** chat with anyone directly, change their model or role, or create a new villager. The Town Archive searches shared notes and finished work.
- **Board and Inbox:** follow each task. When something gets stuck, the Task Killer looks for a way around it, and only asks you when it needs to.
- **Bank and Activity:** see limits, estimated costs and every operation. Costs are estimates from the rates you enter. Your provider's bill is what counts.
- **Pause** stops everything at once. The town makes no paid calls while idle.
- **Settings → Town atmosphere** has day and night, golden hour, rain, snow and falling leaves.

Your town lives in `~/.croft`. Set `CROFT_HOME` to keep it somewhere else, and put optional settings from [.env.example](.env.example) in `~/.croft/.env`.

```sh
npx croft-town --help
npx croft-town backup my-backup
```

## Other ways to run it

**From source** (this is also how you [contribute](CONTRIBUTING.md)), with pnpm 10.29.3:

```sh
pnpm install
pnpm dev
```

Then open http://127.0.0.1:5173. Settings go in `.env` in the repository.

**Docker:** run `docker compose up --build` and open http://127.0.0.1:4310. Use API keys here, since ChatGPT sign-in needs Croft to run directly on your computer.

**As an app:** open http://127.0.0.1:4310 and use your browser's install option.

## Guides

| Use it | Understand and extend it |
| --- | --- |
| [Connect a model](docs/accounts.md) | [How Croft runs](docs/architecture.md) |
| [Websites, goals and previews](docs/projects.md) | [Create a villager](docs/roles.md) |
| [Notion Town Board](docs/notion.md) | [Add a provider](docs/providers.md) |
| [Phone and Telegram](docs/phone.md) | [Add a tool](docs/tools.md) |
| [Payments and posting](docs/operations.md) | [Roadmap](docs/roadmap.md) |

## Safety

Use Croft on a trusted computer that only you use, and keep its ports private. Prompts and relevant history go to the model providers you choose. Read files that agents write before you run them. More in [safety boundaries](docs/safety.md). Please report vulnerabilities [privately](SECURITY.md).

## FAQ

**Why did a task block?** Open the question mark over the villager, or the Inbox. Usual causes are a spending limit without room for a full answer, a model that can't follow the format, or Pause.

**Can I use my Claude subscription?** Not directly. [Anthropic's rules](https://code.claude.com/docs/en/legal-and-compliance) don't allow it. Use an Anthropic API key, OpenRouter, or Claude models offered through Copilot or OpenCode Go.

**Does it cost anything?** Croft is free and MIT licensed. You only pay your model provider, or nothing with the demo or local Ollama models.

## Contributing

New here? Look for [good first issues](https://github.com/kirolenlol/croft/labels/good%20first%20issue). Tests use simulated providers, so you don't need any accounts. See [CONTRIBUTING.md](CONTRIBUTING.md).

[MIT license](LICENSE) · Fonts: Nunito and Fraunces · Icons: Lucide
