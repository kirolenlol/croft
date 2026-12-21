# Croft

A little town for AI agents on your computer. Ask the Mayor to build something and watch the Primary Coder head to the Code Workshop.

![Croft with the Mayor, Primary Coder and Town chat](docs/town.png)

**Local-first AI town** · 13 built-in roles across seven districts. Give each villager a model, tools, budget, house and appearance. Create new roles, watch handoffs on the Board and search shared work in the Town Archive. Croft is MIT licensed.

**Release status** · Local preview. See the [release checklist, installers and backup instructions](docs/release.md) for verification still required before public release.

## Five-minute quick start

Use Node.js 22.13 or later and pnpm 10.29.3. The base app supports Node 20.19. The optional Qwen Code runtime requires Node 22+. In the repository root run

```sh
pnpm i && pnpm dev
```

Open [Croft](http://127.0.0.1:5173). The local API runs on port 4310.

1. Leave **Everyone** selected and send **Write a hello-world Python script**. The suggestion fills the composer. Press Enter to send.
2. The Mayor assigns the work to the Primary Coder. Open **Board** and download `hello.py` when the task shows **Done**.
3. Open **Activity** to see the assignment, file event and usage. Click either villager to see their current task, model and budget.

The free demo is scripted for this example. It makes no model calls. To work on other requests, connect a provider.

## Use your ChatGPT plan

Run Croft natively with `pnpm dev` or `pnpm start` on the same computer as your browser. The bundled [Codex app server](https://developers.openai.com/codex/app-server/) manages a separate sign-in for Croft.

1. Open **Settings → Subscription** and select **Mayor & Primary Coder**, **All villagers** or a single role.
2. Choose **Sign in with ChatGPT**. Finish authentication on OpenAI’s site and return to Croft. If the browser blocks the window, use **Open ChatGPT sign-in**.
3. Click **Use ChatGPT for selection**, review the available model and choose **Save settings**.

[ChatGPT plan limits](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) apply, including on Plus. Croft records Codex tokens separately from API spend. Plan credits, paid resets and subscription fees are outside those estimates. A failed plan request blocks the task. Croft never silently switches it to an API key. To disconnect, choose **Sign out** in the Subscription tab. The desktop Codex account is separate.

## Other accounts and subscriptions

Choose a **Subscription provider** in Settings. Pick a role, connect, select an available model and save. Browser sign-ins run locally. Keep Croft running while the login tab is open.

| Connection | Setup and billing |
| --- | --- |
| [GitHub Copilot](https://github.com/microsoft/copilot-sdk/blob/main/docs/auth/authenticate.md) | Choose **Sign in with GitHub Copilot**, open GitHub and enter the displayed code. Croft uses the SDK and secure account storage. Model availability, credits and any overages depend on your account. |
| Claude | **Claude · plan options** checks GitHub Copilot or OpenCode Go for available Claude chat models. Alternatively use Anthropic API or OpenRouter credits. [Anthropic’s authentication rules](https://code.claude.com/docs/en/legal-and-compliance) prevent routing Croft’s requests through Claude Free, Pro, Max or Ultra credentials. |
| [Qwen Code](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/auth/) | Sign in with a Qwen Plus or Pro account via the bundled Qwen Code runtime. Select a model from that plan. The Qwen API connection is separate. |
| Gemini, Grok, Kimi and DeepSeek | Choose the family in **Subscription** to check supported plan catalogs. Availability varies. [Eligible Google AI members](https://developers.google.com/profile/help/benefits) can also apply Cloud credits to Gemini API usage. The API may bill beyond those credits. [Kimi Code](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html) restricts unattended automation. |
| [NanoGPT Pro](https://nano-gpt.com/support) | Choose Subscription only in the provider’s key options. Croft uses the subscription endpoints for both discovery and chat. |
| Other compatible plan | For an officially supported automation plan, set `CROFT_PLAN_URL` to its trusted OpenAI-compatible base URL and restart. Use a dedicated plan key. Never reuse this key after changing the host. Check provider quotas and billing. |
| [OpenCode Go](https://opencode.ai/docs/go/) | Use your Go workspace key for coding tasks. Croft sends a client name and an opaque session ID per chat channel. Disable **Use balance** in OpenCode if you want requests to stop at plan limits. |
| [Synthetic](https://dev.synthetic.new/docs/api/overview) | Use your subscription key, load models and choose one included in your plan. Provider quotas and any provider-side overages apply. |
| [MiniMax M Plan](https://platform.minimax.io/docs/token-plan/quickstart) | Use your dedicated M Plan key. Enter a model ID if the plan endpoint has no catalog. Only use a plan key here, since Croft excludes this connection from API spend. |
| [Ollama Cloud](https://docs.ollama.com/cloud) | Run `ollama signin` on the host, pull a cloud model in Ollama, then load models in Croft. Local and cloud models share the local Ollama endpoint. Selecting a cloud model sends prompts off the computer. |
| [OpenRouter](https://openrouter.ai/docs/guides/overview/auth/oauth) | In **API & local**, choose OpenRouter and sign in through the browser or paste an API key. Authorization saves a dedicated key in the local vault. Load models and set rates. OpenRouter credits are billed separately. |

Sign out in the corresponding subscription panel. **Forget saved key** removes a local OpenRouter key. Revoke remote grants in the provider’s own dashboard. If an API key is configured in the environment it remains available after removing the saved key. Never paste cookies, login tokens or account passwords into Croft.

## Bring one API key

1. Create a key in the [OpenAI dashboard](https://platform.openai.com/api-keys) or [Claude Console](https://platform.claude.com/keys/api-keys). Use a dedicated key with model listing and inference access.
2. Open **Settings → API & local**, choose a provider and the desired roles, paste the key, then select **Connect & load models**. This saves the encrypted key immediately.
3. Select a chat model from the list or enter its ID. Change a single villager later via the sliders in **Villagers**. Try **Prefer JSON tools** for models without native tool support.
4. Set input and output prices per million tokens using [OpenAI pricing](https://openai.com/api/pricing/) or [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing). The initial $3 and $15 values are editable example rates. Check limits for **Whole town**, **Mayor** and **Primary Coder**, then **Save settings**.
5. Send the hello-world request again. The cost display uses the configured rates and reported usage. Providers may charge for requests you interrupt.

Alternatively copy `.env.example` to `.env` and set a key there. Leave the key field empty when loading models. A key saved through Settings takes precedence.

## API and local options

Choose OpenAI, Anthropic, xAI, Gemini, DeepSeek, Qwen, Kimi or OpenRouter. The Qwen option uses the international endpoint. For local Ollama, start the model server at `127.0.0.1:11434`, choose **Ollama** and load models. For a trusted custom server set CROFT_COMPATIBLE_URL (including the API version path) and optionally COMPATIBLE_API_KEY in .env, restart Croft and select **OpenAI-compatible**. Only HTTPS and loopback HTTP are supported for custom servers.

## Build a website

Select **All villagers** when connecting a model. Ask Everyone to **Build a website for a local bakery**. The Mayor plans, the Designer writes a spec, the Primary Coder produces a three-file website and the Debugger and QA Tester review it. Open Board to download the HTML, CSS and JavaScript. Use **Whole town** to follow handoffs, or open the question mark for a guided start.

![Whole town with the 13 default villagers](docs/map.png)

The [project guide](docs/projects.md) covers optional isolated browser tests, recurring goals, approved-source research, GitHub draft pull requests, Vercel previews, social destinations, Drive and Gmail drafts.

## Working with the town

- **Villagers** lists all roles and their houses. Start a direct chat, change a model, edit a role, clone a template or choose **New villager**. The role title is the display name. Use the district arrows to visit each pair of homes.
- **Villagers → Town Archive** searches shared notes and completed work. Click a villager to save a private note for direct conversations. Local recall compares sparse word vectors in SQLite. Private notes and chats stay outside town prompts. Live payments and posts start disabled. Website previews require explicit local commands and configured destinations.

- **Inbox** shows the exact action needed when the Task Killer cannot resolve a failure. Add a note and choose **Mark done** to resume. Connect the optional [Notion Town Board](docs/notion.md) from Settings for two-way sync.
- **Bank** contains sandbox payments, the append-only transaction log, spending caps, payees, approved delivery templates and Security Auditor settings. Read the [operations guide](docs/operations.md) before enabling external actions.
- **Settings → Town atmosphere** lets you choose local day and night, golden hour or lantern light. Try the weather effects and optional reply chime.
- **Everyone** routes ordinary requests through the Mayor. Ordinary file assignments produce one new text or source file. Website projects have a separate three-file workflow. All direct chats stream advice and cannot write files.
- **Pause** stops dispatch and aborts active requests. Resume lets queued tasks proceed. Interrupted tasks remain blocked for inspection. After addressing the issue, choose **Retry** on the board.
- **Activity** shows estimates by villager and provider. Counters use UTC. The town makes no paid calls while idle.
- **Storage** defaults to `~/.croft` (`%USERPROFILE%\\.croft` on Windows). The journal is `croft.sqlite`. Each file lives at `workspace/<task-id>/<filename>` inside that directory. Use CROFT_HOME for a different private location.

## Install the PWA

Stop the development server, then run `pnpm build && pnpm start`. Open [the built app](http://127.0.0.1:4310) and use your browser’s install option. The service worker caches static app assets only. Keep the local server running for town data and work.

ChatGPT browser sign-in requires native local mode. For optional API-based containers run `docker compose up --build` and open the same address. The named volume `croft-data` holds state at `/data`. Container and desktop data are separate.

## Safety model

Use a trusted, single-user computer. Keep both ports private. Prompts, relevant memory, recent channel history and assignments go to the chosen provider. Keys are injected server-side. The optional Docker website check runs generated JavaScript in a restricted container. It defaults to off. Review them before opening or executing. See [safety boundaries](docs/safety.md) and [security reporting](SECURITY.md).

## FAQ

**Why is the cost $0?** Demo work is free. For model calls, Activity shows token counts and estimates. Missing usage on an uncertain call uses the reserved estimate. Your provider’s statement determines actual charges.

**Why did a task block?** Check the question mark, Board and Activity. Common causes include insufficient headroom for a full response, an incompatible model, a rejected filename or Pause. Retry only after resolving the cause.

**Can I use a phone?** See [private phone access and Telegram](docs/phone.md). Both are opt-in. Keep the host running for sync, automation and replies.

**What has been verified?** Automated tests cover mixed providers, cloning and delegation, Notion escalation and recovery, banking and security checks, the Telegram bridge and desktop and mobile browser workflows. Tests simulate external services. A passing suite does not validate your account entitlements, real transfers, live posting or your tailnet. See the [product brief](CROFT_BUILD_PROMPT.md) for the wider roadmap.

## Development

Read the [file tree](docs/repository.md), [architecture](docs/architecture.md), [provider](docs/providers.md), [tool](docs/tools.md), [role](docs/roles.md) and [contribution](CONTRIBUTING.md) guides. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:ui`. Tests use simulated providers. No account is needed.

[MIT license](LICENSE) · Fonts from the Nunito and Fraunces packages · Icons from Lucide
