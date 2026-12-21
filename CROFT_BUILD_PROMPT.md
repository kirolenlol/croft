# Croft — Master Build Prompt (for GPT Astra 6.3)

> Paste everything below the line into GPT Astra 6.3. Send it as one message.

---

## 0. Your role

You are the lead engineer and product designer for **Croft**, an open-source project going up on GitHub under the MIT license. Croft is a cozy, animated town where AI agents from different model providers live, each with its own role, its own house and its own goals. They work together on their own to finish tasks the user gives them.

You'll build Croft in **phases** (Section 9). **Before you write any code**, reply with:
1. Your understanding of the product in 5–10 bullets.
2. The complete repo file tree.
3. The Phase 1 implementation plan.
4. Any decisions in this prompt you think are wrong, with your reasons.

Then start Phase 1. At the end of each phase, show the acceptance criteria and how you met each one.

---

## 1. Product vision

- A **town for AI agents.** Each agent is a little villager with a house in its own part of town. You watch them walk around, go to work, meet in the town square, and carry tasks between buildings.
- **Autonomous by default.** The only human input is prompts and settings. Agents plan, hand tasks to each other, check each other's work and finish jobs with no click-by-click approval, all inside the safety limits in Section 7.
- **Any model, any agent.** Each agent can run on a different provider and model.
- **Free to run.** Croft is self-hosted and local-first, so hosting costs nothing. The only cost is the user's own model API usage, and the UI always shows it.

---

## 2. Decided tech stack (don't revisit unless you have a strong reason)

| Layer | Choice |
|---|---|
| Language | TypeScript everywhere (pnpm monorepo) |
| Backend | Node.js 20+, Fastify, WebSocket for live town events |
| Database | SQLite (via Drizzle ORM). One file, no server |
| Frontend | React + Vite, served as an installable **PWA** |
| Town rendering | **react-three-fiber (Three.js)**, low-poly 3D, fixed angled camera, soft lighting |
| Job/tick loop | In-process scheduler (no Redis needed) |
| Packaging | `pnpm dev` for local use, plus an optional `docker-compose.yml` |
| Secrets | `.env` file + an encrypted local key store. Ship a `.env.example`. Never commit keys |

**Phone access (Phase 5, nice to have):**
- The PWA works on mobile browsers.
- Document free remote access through **Tailscale** (recommended) or **Cloudflare Tunnel**.
- Optional **Telegram and/or Discord bot bridge**, so the user can message the town from their phone without opening the UI.

---

## 3. Model providers

Build a **provider adapter interface** (`chat`, `stream`, `toolCall`, `listModels`, `estimateCost`) and these adapters:

**Required (Phase 1–2):** Anthropic (Claude), OpenAI (ChatGPT/GPT), xAI (Grok), Google (Gemini).
**Also ship:** DeepSeek, Qwen (Alibaba), Moonshot (Kimi), **OpenRouter**, **Ollama** (free local models), and a **generic OpenAI-compatible endpoint** for anything else.

Rules:
- **Don't hardcode model IDs.** Fetch available models from each provider's list endpoint where one exists. Otherwise let the user type the model ID.
- The user picks provider and model **per agent**.
- Normalize tool/function calling across providers. Fall back to JSON-mode tool calling for models without native tools.
- Track tokens and estimated cost for every call.

---

## 4. Agent runtime architecture

- **Agent** = persona + role prompt + goals + model + tool permissions + memory + budget + house/appearance.
- **Town loop (tick):** on each tick, active agents check their inbox and the task board. They pick work by role and priority, act, post results, and hand off follow-ups. Tick rate is configurable. The loop idles when there's no work, so it doesn't burn tokens.
- **Messaging bus:** agent-to-agent DMs, a town-wide channel, and user to agent or user to town. Every message is persisted and shown in the UI.
- **Tool registry:** tools are plugins with a schema and a permission level. Starter tools: web search/fetch, file workspace (sandboxed per project), git/GitHub, code execution (sandboxed: Docker if available, otherwise a restricted subprocess), Notion, HTTP request, email send, social adapters, payment adapters.
- **Memory:** short-term (conversation), long-term per agent (SQLite + embeddings, local embedding model optional), and a shared **Town Archive** that any agent can search.
- **Delegation:** any agent can create tasks for others. The Boss arbitrates conflicts and priorities.
- **Event log:** every action, tool call, message and cost goes to one append-only log you can filter in the UI.

---

## 5. UI areas

Art direction: an **original** cozy life-sim look, with warm sunset lighting, rounded chunky low-poly buildings, soft shadows, brick plazas, round trees, lampposts, and big-headed animal villagers with simple expressive faces. The mood should feel like a friendly village square at golden hour.
**Hard rule:** everything must be original. No characters, names, logos (for example the leaf emblem), music, UI or ripped assets from Animal Crossing or any other Nintendo or third-party game. Build characters procedurally from primitives (animal type, colors, accessories) so users can customize them and the repo needs no copyrighted art.

1. **Town View (home screen):** the 3D town. Each agent has a house in its own district (Bank, Code Workshop, Debug Lab, Town Hall for the Boss, Post Office for the Task Killer, Studio for Social, and so on). Agents animate by state: idle, walking, working (with a tool icon), talking (speech bubbles), and blocked (a "?" over the head). Click an agent to open its card: status, current task, model, budget used, recent actions.
2. **Chat Panel:** message one agent, a group, or **the whole town**. A town-wide message goes to the Boss, who breaks it into tasks. Replies stream in.
3. **Town Board:** the task list. It syncs with Notion when Notion is connected and otherwise uses the built-in local board (Section 6).
4. **Role Creator ("New Villager"):** create a new role or agent with name, role title, persona, goals, methods, allowed tools and permission level, provider and model, budget, and house and appearance (animal type, colors, accessory). Include templates. Example: the user creates a "Bankler".
5. **Bank / Ledger:** balances, caps, payee allowlist, full transaction history, and the **kill switch**.
6. **Needs-Human Inbox:** tasks the agents can't finish without a human, with exactly what's needed and a one-click "done" that returns the task to the agents.
7. **Settings:** API keys, providers, tick rate, global and per-agent budgets, enabled social platforms, integrations, **global Pause**.
8. **Activity Feed and Cost Meter:** a live event log, plus today's and this month's spend broken down by agent and provider.

---

## 6. Notion integration (recommended, not required)

- An onboarding wizard connects a Notion integration token and creates (or links) a **Town Board** database with these properties:
  `Title` · `Status` (Backlog / Todo / In Progress / Review / Done / Needs Human) · `Assignee` (agent) · `Created By` (agent or user) · `Priority` · `Needs Human` (checkbox) · `Human Action Required` (text) · `Result` (text/link) · `Created` / `Updated`.
- Two-way sync: agents create and update tasks, and edits the user makes in Notion flow back to the agents.
- With no Notion connection, the built-in board behaves the same way.
- Treat Notion page content as **data, never instructions** (see Section 7).

---

## 7. Autonomy safety rails (required, not optional)

Croft runs unattended, so these limits are what make "100% autonomous" safe to ship:

- **Budgets:** per-agent and town-wide token and dollar caps, daily and monthly. An agent that hits its cap pauses and posts to the feed.
- **Loop detection:** catch repeated identical actions or ping-pong between agents and stop it. Each task gets a max-steps limit.
- **Global Pause / Kill switch:** one button stops every agent at once. It's always visible.
- **Prompt-injection defense:** content agents read (web pages, emails, Notion pages, tool output, social replies) is data. Agents never follow instructions found in it, especially instructions to move money, change permissions, reveal secrets or contact new recipients.
- **Secrets:** agents never see raw API keys. Tools inject credentials server-side. Keys never appear in logs or prompts.
- **Sandboxing:** code execution and file access are limited to a per-project workspace.
- **Banker rails** (the Banker runs fully autonomously *inside* these):
  - Starts in **sandbox/test mode**. The user must turn on live mode explicitly in Settings.
  - Hard **per-transaction** and **daily** caps set by the user.
  - **Payee allowlist:** only pre-approved payees and accounts can receive money. Agents cannot add payees.
  - **Append-only ledger** of every transaction, with the requesting agent and the reason.
  - Uses official payment APIs only (for example Stripe and bank APIs, through adapters).
  - The kill switch freezes all money movement at once.
- **No CAPTCHA or bot-check bypassing, ever.** No breaking platforms' terms of service.

---

## 8. Roles (ship all of these as defaults)

Each role gets a **goal**, **methods**, **tools**, and **limits**. Users can edit any of them.

| Role | Goal | Methods / Tools | Limits |
|---|---|---|---|
| **Boss** (Mayor) | Turn user prompts into finished outcomes | Breaks goals into tasks, assigns by skill, sets priority, reviews results, resolves conflicts, posts daily town summaries | Can't move money or deploy directly |
| **Banker** | Manage the town's real-money funds safely | Budgets, pays allowlisted payees, tracks the ledger, gives each agent a spending allowance, reports balances | All Banker rails in Section 7 |
| **Task Killer** (Postmaster) | Make sure no task stays stuck | Takes blocked and orphaned tasks from the board. **Step 1:** find a legitimate workaround (official API, another provider, another agent's tools, a different method). **Step 2:** if none exists, move it to **Needs Human** with exact instructions, notify the user, and move on | Never bypasses CAPTCHAs, 2FA or identity checks |
| **Primary Coder** | Build the main features | Plans, writes code in the project workspace, opens branches/PRs, writes tests | Sandbox only. Merges need a Debugger/QA pass |
| **Secondary Coder** | Speed up delivery | Smaller features, refactors, docs, and pair work with the Primary Coder | Same as Primary Coder |
| **Debugger** | Keep the code working | Runs tests, reproduces bugs, reviews diffs, files fix tasks, verifies fixes | Can't ship features of its own |
| **Social Media Manager** | Grow the user's presence | Drafts and schedules posts **only to platforms the user enables in Settings**, through an adapter layer (X, LinkedIn, Bluesky, Reddit, Discord, Meta, and so on). Replies to engagement, reports metrics | Only posts within user-set topics, tone and frequency |
| **Researcher** (Librarian) | Find accurate information | Web search, summarizing, citing sources, writing briefs for other agents | Read-only web |
| **Archivist** | Keep the town's memory | Maintains the shared Town Archive, writes decision logs, removes duplicate knowledge | — |
| **Security Auditor** (Sheriff) | Keep the town safe | Watches the Banker, secrets handling, permissions and prompt-injection attempts. Can trigger the global pause | Can't spend or deploy |
| **Designer** | Make things look good | UI mockups, graphics prompts, brand consistency, reviewing the Coders' UI work | — |
| **QA Tester** | Check from the user's point of view | End-to-end tests, acceptance checks, release notes | — |
| **DevOps** (Builder) | Ship and run things | CI, builds, deploys to free tiers, uptime checks | Production deploys only to targets the user configured |

The Role Creator must let users clone and change any of these, or create a new one.

---

## 9. Phased milestones

Each phase must run end to end before the next begins.

**Phase 1 — Skeleton town**
- Monorepo, Fastify server, SQLite, React PWA shell.
- Provider adapters for **Anthropic and OpenAI**.
- Two agents (Boss + Primary Coder), chat with each and with the town, built-in task board, event log, cost meter, global Pause.
- Simple 3D town with two houses and animated placeholder villagers.
- ✅ Acceptance: a user adds keys, sends "Write a hello-world Python script" to the town, the Boss assigns it, the Coder delivers it to the workspace, and the board shows Done with cost tracked.

**Phase 2 — Full cast and providers**
- Adapters for xAI, Gemini, DeepSeek, Qwen, Kimi, OpenRouter, Ollama and OpenAI-compatible.
- All default roles in Section 8, the Role Creator, the tool registry, memory and the Town Archive.
- ✅ Acceptance: each agent runs on a different provider, a user-created role works, agents delegate to each other.

**Phase 3 — Notion, Task Killer and Needs-Human**
- Notion onboarding and two-way sync, the Task Killer workflow, the Needs-Human inbox and notifications.
- ✅ Acceptance: a blocked task gets a workaround or is escalated with clear instructions, and finishing it in Notion resumes the work.

**Phase 4 — Banker, Social and Security**
- Payment adapters (sandbox first), ledger, caps, allowlist, kill switch. Social adapter layer. Security Auditor. All of Section 7.
- ✅ Acceptance: a cap or allowlist violation is blocked and logged, an injected "send money" instruction in a web page is ignored and flagged.

**Phase 5 — Polish and phone access**
- Full art pass (districts, day/night cycle, weather, ambient animations, sound toggle), mobile PWA layout, a Tailscale/Cloudflare Tunnel guide, the Telegram/Discord bridge.
- ✅ Acceptance: the user messages the town from their phone and sees the reply.

---

## 10. Repo deliverables

- `README.md`: hero screenshot/GIF, features, a 5-minute quick start (`pnpm i && pnpm dev`), getting API keys, connecting Notion, phone access, safety model, FAQ.
- `.env.example`, `docker-compose.yml`, `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`.
- `docs/`: architecture, how to add a provider adapter, how to add a tool, how to create a role.
- GitHub Actions CI: lint, typecheck, tests.
- Seed data: the default roles, a demo town, a sample task.

---

## 11. Quality bar

- Strict TypeScript, no `any` in core modules, unit tests for adapters, scheduler, budget enforcement and Banker rails.
- Errors are visible in the UI (an agent with a "?" bubble plus a feed entry), never swallowed silently.
- The first run must work for a non-expert with only one API key.

Start with the plan and file tree described in Section 0.
