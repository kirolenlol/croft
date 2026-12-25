# How Croft runs

One Fastify process owns the scheduler, model transport, key store and file writer. Vite proxies /api during development. In production Fastify serves the built React app and WebSocket on the same origin. Shared TypeScript contracts and the seed live in packages/shared.

## A request through the town

1. POST /api/messages validates the channel and text and appends a message containing a Todo task. A fresh town has two welcome messages and one sample in Backlog.
2. The scheduler checks the board on a configurable interval. Only one step runs at once. Pending handoffs precede new work, then the oldest Todo goes first. An empty tick has no provider activity.
3. The server checks daily and monthly headroom for both the agent and the town. It logs the call reservation and In Progress state before contacting a provider.
4. In Everyone, the Mayor can reply or assign a configured specialist. Delegation records each preceding owner and rejects cycles. Roles with write access can produce one new file. The server validates the action appropriate to the current role. Direct messages use text streaming without tools.
5. Usage and the resulting events are written together. A successful file write precedes Done. If the process crashes between the write and the journal update, inspect the task directory before retrying. Files are never overwritten.
6. The browser receives a snapshot at connection, subsequent event batches and temporary streaming drafts over /api/events. It rebuilds from a fresh snapshot after disconnects.

### Website and scheduled work

A local website prompt opts into the staged workflow described in [projects](projects.md). Each step uses the standard journal, budget, cancellation and recovery logic. The draft travels with the task. The Debugger can request one correction, and the QA verdict controls file delivery. External publishing requires an explicit local destination flag captured before the first model call. Daily goals run once per UTC date on an idle town.

## Stuck work and the Needs-Human inbox

Every Blocked task records why. Budget, Pause and restart blocks wait for the user to retry. A missing provider key or the six-step ceiling goes straight to Needs Human without a model call. Tool and provider failures go to the Task Killer once. It either reroutes the task to another role with a new brief, which may be the role that failed, or hands it to a human with the exact action needed. If the Task Killer has no working model, or the task already had its one triage, Croft escalates deterministically. The Task Killer never triages its own failures.

Needs Human tasks never run. When the user marks one done in the Inbox or in Notion, the server resumes it with its original owner and attaches the human's note as untrusted data. This is a server action outside delegation, so it may return to an earlier owner. A task at the step ceiling resumes as a linked follow-up instead of exceeding the limit. The browser shows a badge, a toast and, when enabled, a service worker notification.

## Notion Town Board

The Notion module is off until the user connects it. It runs on its own timer, separate from the model worker, and uses Notion-Version 2026-12-01 through the same injected fetch as the providers. Outbound, it upserts a page for each eligible public task when the journal changes, skipping unchanged properties and respecting the rate limit. Inbound, it polls rows edited since the last sync and accepts new Todo rows, edits to the title, assignee, priority or queue status of unstarted tasks, and human resolutions. Setting a Needs Human row to Done or Todo resumes work with the Human Note. Direct messages and local operations stay outside Notion. Croft remains the source of truth for every other field. Task-to-page links and connection changes are journal events. The token lives in the encrypted vault and never enters the journal, state or logs.

## Roles and model connections

The settings projection stores the roster, permissions, models and caps. Replay fills missing roles from defaults for older towns, keeping original ids and private channels. The journal remains unchanged. District views show up to two villagers. Whole town renders a connected street grid with every villager and animated handoffs. Selecting a direct recipient opens their district.

Each model step uses one provider. Explicit local commands for payment, publishing and inspection run through the operations policy without a model call. The server checks the role’s access level and records a reservation before dispatch. ChatGPT plan requests use an isolated Codex app server over stdio, authenticate via account/read, and run in a fresh ephemeral thread without an attached environment. Only Croft validates and commits structured actions. API and local requests use the Anthropic or OpenAI-compatible transport. The in-process scheduler serializes calls.

Copilot uses the official SDK with its tools, hooks, skills, memory and telemetry turned off. Qwen Code runs in safe mode over ACP. Both deny independent tool execution. OpenRouter browser authorization exchanges an OAuth code for a credential in the encrypted vault. Plan-key providers use fixed endpoints and token-only accounting.

## Persistence

Croft writes JSON events to a local SQLite journal through Node’s built-in `node:sqlite`, so there is no native add-on to install or for Windows to block. Autoincrement IDs define replay order. Triggers reject UPDATE and DELETE. Task states and settings are projections of that history. Recovery blocks unfinished calls, accounts for unresolved reservations and avoids automatic replay.

Each saved note and completed exchange has a local normalized term vector in the embeddings table keyed by journal event ID. On startup, missing entries are rebuilt from the journal. The server ranks by cosine similarity and applies role and channel restrictions before including up to three excerpts. Private memory is only eligible in a direct chat with that same agent. Short-term context is the last six messages in the active channel. Archive and file lookups return bounded, untrusted observations to the requesting role. Handing off resets these observations.

The client and server hold the journal in memory. Use a single process per home directory. Pagination, snapshots and retention controls will be needed for large towns. Stop the server before making a private backup. Protect the encryption key separately.

## Verification

`pnpm test` exercises transport fixtures, role routing, safe writes, usage, budgets, Pause and restart recovery. `pnpm test:ui` builds the PWA, runs a temporary server with simulated provider responses, and drives Chrome through the public UI. Set CROFT_SCREENSHOT=1 to refresh the hero from that clean test town.
