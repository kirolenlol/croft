# Release readiness · v0.1.0

Status of each gate in [release.md](release.md). **Pass** means verified with the evidence shown. **Fixed** means a defect was found and corrected during this pass. **Open** means the gate still needs a person, an account or CI on clean machines. Croft is not ready for public release until every gate is Pass.

## 1. Build and test

| Gate | Status | Evidence |
|---|---|---|
| Clean frozen install | Pass | Fresh `git clone` of the release commit, `pnpm install --frozen-lockfile` |
| Typecheck, lint | Pass | `pnpm typecheck`, `pnpm lint` |
| Production build | Pass | `pnpm build` (one chunk-size warning, no errors) |
| Tests | Pass | `pnpm test`: 115 tests. One local Windows run had three test files fail to load. That did not repeat in the next three runs and matches the known Windows SQLite file-handle behaviour noted in `tests/run.ts`. |
| Chrome UI test | Fixed | `pnpm test:ui` failed about one run in four because it filled the Model ID field before the provider switched it from a select to an input. The test now waits for the input (6/6 local passes). On GPU-less Linux CI the 3D town redrew every frame in software and starved the page. The town now honours the system "reduce motion" setting (on-demand redraws about five times a second), and CI runs the test with it on, ANGLE SwiftShader WebGL and a longer step timeout. Passes on GitHub Actions at commit 0de9cf9. |
| Production dependency audit | Pass | `pnpm audit --prod --audit-level high` and the full `pnpm audit --audit-level high` report no known vulnerabilities |
| Node version | Fixed | `package.json` engines and README said Node 20.19, while release.md and CI use 22. All now say Node 22.13+. Node 20 is end-of-life. |

## 2. Docker browser test

| Gate | Status | Evidence |
|---|---|---|
| Valid and broken projects | Pass | GitHub Actions at 0de9cf9: two valid projects exit 0; no landmark, script removes the landmark, missing index.html, invalid JSON, endless loop and uncaught runtime error each exit exactly 1, with the reason printed. |
| Sandbox hang | Fixed | With the app's isolation flags, Chromium never loaded any page: on a read-only root its threads exceeded `--pids-limit=128`, so **every** website check timed out in production too. The limit is now 512 in `sandbox.ts` and CI; all other flags are unchanged. `check.mjs` now detects uncaught runtime errors (verified above) and reports why a page failed. |

## 3. Installers

| Gate | Status | Evidence |
|---|---|---|
| Windows and macOS on clean machines | CI pass, manual open | `installers.yml` now copies the source to a path with a space, installs with Node 22.13.0, checks the shortcut or launcher, starts the app, polls `/` and `/api/state`, checks that a second install is refused, and cleans up. Both jobs pass on GitHub Actions at 0de9cf9. GitHub runners have Node and Homebrew preinstalled, so one manual check on a clean VM per OS is still required. |
| Installer defects | Fixed | Both installers now check for Node 22.13+ and pnpm 10, remove a partial install when a step fails (previously every retry was refused), and put the user's own Node (nvm, volta) ahead of Homebrew on macOS. `Install.command` is now executable. Uninstall steps are added to release.md. |

## 4. Backup and recovery

| Gate | Status | Evidence |
|---|---|---|
| Backup contents and refusal | Pass | Smoke tested on generated towns (25 to 145 journal rows, workspace files, Needs Human, payment and publishing tasks, decoy secret files). Backups held only the database, its marker and recorded files. No `.env`, vault, master key or CLI sessions. Existing destinations were refused. |
| Restore resets | Pass | Restored towns start paused, Notion disconnected, banking in sandbox with publishing off, and pending external requests cancelled. This holds even for a deliberately tampered backup. |
| Failed restore | Fixed | A restore that failed while copying files left a complete journal with **none** of the safety resets, which Croft would open normally (live banking and publishing if the source had them). Backups and restores now write a `croft-incomplete` marker first and remove it last. On failure everything else is deleted before the marker, and Croft refuses to open a folder that still has one. Regression test added. |
| Schema versions | Fixed | Startup already upgraded unversioned databases and refused newer ones. Backup and restore now refuse a newer schema too, instead of writing old-format rows into it. |
| Note | Accepted | The backup marker shows a backup completed. It does not prove the backup is untampered, as release.md says. |
| Realistic towns | Open | Repeat the smoke test on a copy of a real long-running town. |

## 5. Accounts, phone and external services

All of these are **Open**. The automated tests simulate every external service.

- Each advertised sign-in with authorized test accounts: ChatGPT (Codex), GitHub Copilot, Qwen Code, OpenRouter OAuth and each API key provider. Include quota exhaustion, cancellation and disconnection.
- Notion sync and Tailscale remote access on a physical phone. Telegram bridge.
- GitHub draft PRs and Vercel previews in isolated test projects.
- Social integrations (X, LinkedIn, Bluesky, Reddit, Instagram, Discord) with approved test accounts.
- Banking (Stripe) in test mode only.

## 6. Review and publication

| Gate | Status | Evidence |
|---|---|---|
| Credentials and repository contents | Pass | All tracked files scanned for keys, tokens and personal data. Only intentionally fake test values were found. Images contain only demo UI. Runtime data lives in CROFT_HOME outside the repo, and `.gitignore` now also covers in-repo workspace, backup and Playwright output. |
| Reporting contact | Ready at publish | `SECURITY.md` now directs reports to GitHub private vulnerability reporting on kirolenlol/croft. GitHub only offers it on public repositories (the API returns 404 while croft is private), so release.md makes enabling it the first step after publishing. |
| Commit author | Pass | All commits use the GitHub noreply address of the repository owner. |
| Release notes | Draft | See below. |
| Independent security review | Open | The automated reviews during development were not independent. Required before enabling unattended real-world actions. |
| Long-duration test | Open | Several days with intermittent connectivity and restarts. |
| Publish under MIT, verify CI | Open | The private repository kirolenlol/croft exists and both workflows pass at 0de9cf9. Make it public only after every gate above passes. |

## Draft release notes · Croft v0.1.0 (local preview)

Croft is a local-first town for AI agents. Each villager is an agent with its own role, model, tools, budget and house, working together in a cozy animated town.

- **Roles:** 13 built-in roles including Mayor, Primary and Secondary Coder, Debugger, QA Tester, Designer, Researcher, Archivist, Banker, Security Auditor, Social Media Manager, DevOps and Task Killer. Create, clone and edit your own.
- **Work:** town-wide and direct chat, a board with handoffs and downloadable deliverables, Pause and Retry, cost tracking, and an Inbox for the few actions only a human can take.
- **Models:** an offline demo; API keys for OpenAI, Anthropic, xAI, Gemini, DeepSeek, Qwen, Kimi, OpenRouter, Ollama and OpenAI-compatible endpoints; and subscription sign-ins (ChatGPT via Codex, GitHub Copilot, Qwen Code and other plans). Each villager can use a different model.
- **Integrations (optional):** two-way Notion Town Board, Telegram bot, and private phone access through Tailscale with an installable PWA.
- **Safety:** loopback-only server, encrypted key vault, per-villager and town budgets, live payments, posting and publishing off by default, a Bank with hard caps, an allowlist and an append-only ledger, and Notion content treated as untrusted data.
- **Operations:** `pnpm backup` and `pnpm restore`, with restored towns starting paused and disconnected. Unsigned per-user installers for Windows and macOS.

**Requirements:** Node.js 22.13+, pnpm 10.29.3, and a trusted single-user computer. Docker is optional.

**Known limitations:** this is a preview. Integrations have not yet been verified with real accounts. Unattended real-world actions (money, posts, publishing) need an independent security review before you enable them. The installers are unsigned. Claude subscription plans cannot be used directly; use the Anthropic API, OpenRouter, or Claude models offered through Copilot or OpenCode Go.
