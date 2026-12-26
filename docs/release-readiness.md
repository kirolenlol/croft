# Release readiness · v0.1.0

Status of each gate in [release.md](release.md). **Pass** means verified with the evidence shown. **Fixed** means a defect was found and corrected during this pass. **Open** means the gate still needs a person, an account or CI on clean machines.

Croft can go public once the gates under **Before going public** in release.md pass. Still open there:

- Pull request checks on the final commit
- The 72-hour endurance test
- Disconnecting a real account. Real work and cancelling have passed with ChatGPT, GitHub Copilot and a local Ollama model.

Every other open item can follow after launch, because it covers an optional feature that is off by default or an extra check by hand.

## 1. Build and test

| Gate | Status | Evidence |
|---|---|---|
| Clean frozen install | Pass | Fresh `git clone` of the release commit, `pnpm install --frozen-lockfile` |
| Typecheck, lint | Pass | `pnpm typecheck`, `pnpm lint` |
| Production build | Pass | `pnpm build` (one chunk-size warning, no errors) |
| Tests | Pass | `pnpm test`: 144 tests. One local Windows run had three test files fail to load. That did not repeat in the next three runs and matches the known Windows SQLite file-handle behaviour noted in `tests/run.ts`. |
| Chrome UI test | Fixed | `pnpm test:ui` failed about one run in four because it filled the Model ID field before the provider switched it from a select to an input. The test now waits for the input (6/6 local passes). On GPU-less Linux CI the 3D town redrew every frame in software and starved the page. The town now honours the system "reduce motion" setting (on-demand redraws about five times a second), and CI runs the test with it on, ANGLE SwiftShader WebGL and a longer step timeout. Passes on GitHub Actions at commit 0de9cf9. |
| Production dependency audit | Pass | `pnpm audit --prod --audit-level high` and the full `pnpm audit --audit-level high` report no known vulnerabilities |
| Work delivered as a file | Fixed | Asked for a small script, the Mayor often pasted it into the chat, so there was nothing to download. Measured with real replies, 53 of 90 file requests reached a coder: 15 to 17 of 18 with GPT-6.3 Astra and Copilot, 5 to 10 of 18 with smaller ChatGPT models. With clearer instructions it was 60 of 60, and all 40 questions were still answered in chat. Regression test added. |
| Node version | Fixed | `package.json` engines and README said Node 20.19, while release.md and CI use 22. All now say Node 22.13+. Node 20 is end-of-life. |
| Encoded request paths | Fixed | The access rules compared the raw URL, while the router also accepts encoded paths. `/%61pi/pause` skipped the `x-croft` header check for local requests and the short list of actions allowed from a phone. The rules now use the matched route. Regression test added. |
| npm package | Pass | `pnpm package:check` installs the packed package into an empty folder, starts it, completes the demo and checks a second launch. The package leaves out the ChatGPT, Copilot and Qwen sign-in tools (together over 850 MB) and downloads one on request. CI runs the check on Windows, macOS and Linux. |

## 2. Docker browser test

| Gate | Status | Evidence |
|---|---|---|
| Valid and broken projects | Pass | GitHub Actions at 0de9cf9: two valid projects exit 0; no landmark, script removes the landmark, missing index.html, invalid JSON, endless loop and uncaught runtime error each exit exactly 1, with the reason printed. |
| Croft's own image | CI | `docker compose up --build`, the demo, and data kept across a new container run in the `docker` job. |
| Sandbox hang | Fixed | With the app's isolation flags, Chromium never loaded any page: on a read-only root its threads exceeded `--pids-limit=128`, so **every** website check timed out in production too. The limit is now 512 in `sandbox.ts` and CI; all other flags are unchanged. `check.mjs` now detects uncaught runtime errors (verified above) and reports why a page failed. |

## 3. Installers

| Gate | Status | Evidence |
|---|---|---|
| Windows and macOS on clean machines | CI pass, manual open | `installers.yml` now copies the source to a path with a space, installs with Node 22.13.0, checks the shortcut or launcher, starts the app, polls `/` and `/api/state`, checks that a second install is refused, and cleans up. Both jobs pass on GitHub Actions at 0de9cf9. GitHub runners have Node and Homebrew preinstalled, so one manual check on a clean VM per OS is still required. |
| Installer defects | Fixed | Both installers now check for Node 22.13+ and pnpm 10, remove a partial install when a step fails (previously every retry was refused), and put the user's own Node (nvm, volta) ahead of Homebrew on macOS. `Install.command` is now executable. Uninstall steps are added to release.md. |
| Clean Windows 11, `npx` package | Fixed | Windows Sandbox with no developer tools: Croft crashed at startup because Windows blocked the unsigned libSQL add-on, which also needs the Visual C++ runtime. Croft now uses the SQLite built into Node, with the same file format. Retested in a new sandbox: starts, finishes the demo and loads the ChatGPT sign-in tool. The package was installed beforehand because the sandbox had no network. Not covered: a real download on a clean PC, or macOS. |
| Clean Windows 11, installer from source | Open | `install/Install.ps1` builds with esbuild and Rollup, which are also unsigned native files. The same Windows policy may block them. Not tested on a clean PC. Recommend `npx croft-town` on Windows. |

## 4. Backup and recovery

| Gate | Status | Evidence |
|---|---|---|
| Backup contents and refusal | Pass | Smoke tested on generated towns (25 to 145 journal rows, workspace files, Needs Human, payment and publishing tasks, decoy secret files). Backups held only the database, its marker and recorded files. No `.env`, vault, master key or CLI sessions. Existing destinations were refused. |
| Restore resets | Pass | Restored towns start paused, Notion disconnected, banking in sandbox with publishing off, and pending external requests cancelled. This holds even for a deliberately tampered backup: a restore copies only the journal text into a new database. Before this was fixed, a trigger added to a backup could drop the resets. |
| Failed restore | Fixed | A restore that failed while copying files left a complete journal with **none** of the safety resets, which Croft would open normally (live banking and publishing if the source had them). Backups and restores now write a `croft-incomplete` marker first and remove it last. On failure everything else is deleted before the marker, and Croft refuses to open a folder that still has one. Regression test added. |
| Schema versions | Fixed | Startup already upgraded unversioned databases and refused newer ones. Backup and restore now refuse a newer schema too, instead of writing old-format rows into it. |
| Note | Accepted | The backup marker shows a backup completed. It does not prove the backup is untampered, as release.md says. |
| Files and folders | Fixed | A backup rewrote files that were not saved as UTF-8. It now copies them byte for byte. Croft also refuses to open a backup folder as a town, which would have skipped the resets. |
| Realistic towns | Open | Repeat the smoke test on a copy of a real long-running town. |

## 5. Accounts, phone and external services

These are **Open**, except that real work and cancelling have passed with a ChatGPT plan, GitHub Copilot Free and `gemma4:26b` on Ollama. With the local model, all six test requests for a file reached a coder. The Mayor answered two of four questions itself and passed the other two on. The automated tests simulate every external service. Only ChatGPT and one other provider are needed before going public.

- Each advertised sign-in with authorized test accounts: ChatGPT (Codex), GitHub Copilot, Qwen Code, OpenRouter OAuth and each API key provider. Include quota exhaustion, cancellation and disconnection.
- Notion sync and Tailscale remote access on a physical phone. Telegram bridge.
- GitHub draft PRs and Vercel previews in isolated test projects.
- Social integrations (X, LinkedIn, Bluesky, Reddit, Instagram, Discord) with approved test accounts.
- Banking (Stripe). The adapter only accepts live keys, so it needs a safe test mode first.

## 6. Review and publication

| Gate | Status | Evidence |
|---|---|---|
| Credentials and repository contents | Pass | All tracked files scanned for keys, tokens and personal data. Only intentionally fake test values were found. Images contain only demo UI. Runtime data lives in CROFT_HOME outside the repo, and `.gitignore` now also covers in-repo workspace, backup and Playwright output. |
| Reporting contact | Ready at publish | `SECURITY.md` now directs reports to GitHub private vulnerability reporting on kirolenlol/croft. GitHub only offers it on public repositories (the API returns 404 while croft is private), so release.md makes enabling it the first step after publishing. |
| Commit author | Pass | All commits use the GitHub noreply address of the repository owner. |
| Release notes | Ready | [CHANGELOG.md](../CHANGELOG.md) |
| Second automated review | Fixed | GPT-6.3 Astra read the server code in five parts and reported 31 possible problems. Each was checked by hand against the code. 13 were real, 12 of them are covered by a regression test that failed before the fix, and none let another website or person into Croft. The most serious: a private chat with the Task Killer could resume with the Mayor's model, a payment with an unknown outcome could be sent again, and text the Security Auditor refused was shown to later models as the user's own. The rest cannot happen, are documented behaviour, or need the owner to damage their own files. The same model then read the fixes and raised 24 points. Twelve were real and led to nine more fixes, each with a test that failed before. Three of those problems came from the first fixes, for example a payment was compared by the name of its payee instead of the account. A third look led to three small fixes: long files in languages such as Chinese could be saved but not read or backed up, a model list could ask for the same page again, and a key in `.env` was no longer filtered once another one was saved. |
| Independent security review | Open, after launch | The automated reviews during development were not independent. Required before recommending unattended real-world actions. |
| Long-duration test | Running | A 72-hour run with simulated outages, quota errors, restarts and a final restore started on 24 December 2026, at commit dd0ea09. A one-minute run passes with the later changes to the task runner, storage and restore. |
| Publish under MIT, verify CI | Open | The private repository kirolenlol/croft exists and both workflows pass at 0de9cf9. Make it public once the gates under **Before going public** pass. |

## Release notes

The release workflow uses the version's section in [CHANGELOG.md](../CHANGELOG.md).
