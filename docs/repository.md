# Repository file tree

This snapshot lists source, configuration, documentation and bundled assets. Generated dependencies, local workspaces and build output are excluded.

```text
croft/
├── .dockerignore
├── .env.example
├── .gitattributes
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug.yml
│   │   ├── config.yml
│   │   ├── idea.yml
│   │   └── provider.yml
│   ├── dependabot.yml
│   ├── pull_request_template.md
│   └── workflows/
│       ├── ci.yml
│       ├── codeql.yml
│       ├── installers.yml
│       └── release.yml
├── .gitignore
├── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── CROFT_BUILD_PROMPT.md
├── Dockerfile
├── LICENSE
├── README.md
├── SECURITY.md
├── apps/
│   ├── server/
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── app.ts
│   │   │   ├── backup.ts
│   │   │   ├── budget.ts
│   │   │   ├── channels.ts
│   │   │   ├── cli.ts
│   │   │   ├── database.ts
│   │   │   ├── index.ts
│   │   │   ├── maintenance.ts
│   │   │   ├── memory.ts
│   │   │   ├── notion.ts
│   │   │   ├── operations.ts
│   │   │   ├── policy.ts
│   │   │   ├── providers/
│   │   │   │   ├── accounts.ts
│   │   │   │   ├── anthropic.ts
│   │   │   │   ├── codex.ts
│   │   │   │   ├── copilot.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── openai.ts
│   │   │   │   ├── openrouter.ts
│   │   │   │   └── qwenCode.ts
│   │   │   ├── publish.ts
│   │   │   ├── registry.ts
│   │   │   ├── runtimes.ts
│   │   │   ├── sandbox.ts
│   │   │   ├── scheduler.ts
│   │   │   ├── serve.ts
│   │   │   ├── site.ts
│   │   │   ├── store.ts
│   │   │   ├── telegram.ts
│   │   │   ├── vault.ts
│   │   │   └── workspace.ts
│   │   └── tests/
│   │       ├── acceptance.test.ts
│   │       ├── accounts.test.ts
│   │       ├── backup.test.ts
│   │       ├── browser.ts
│   │       ├── budget.test.ts
│   │       ├── channels.test.ts
│   │       ├── endurance.ts
│   │       ├── fakes.ts
│   │       ├── helpers.ts
│   │       ├── killer.test.ts
│   │       ├── memory.test.ts
│   │       ├── notion.test.ts
│   │       ├── operations.test.ts
│   │       ├── phase3.test.ts
│   │       ├── phone.test.ts
│   │       ├── plan.test.ts
│   │       ├── providers.test.ts
│   │       ├── roles.test.ts
│   │       ├── run.ts
│   │       ├── scheduler.test.ts
│   │       ├── site.test.ts
│   │       └── workspace.test.ts
│   └── web/
│       ├── index.html
│       ├── package.json
│       ├── public/
│       │   ├── icon-192.png
│       │   ├── icon-512.png
│       │   ├── icon.svg
│       │   ├── manifest.webmanifest
│       │   └── sw.js
│       ├── src/
│       │   ├── Accounts.tsx
│       │   ├── Activity.tsx
│       │   ├── AgentCard.tsx
│       │   ├── App.tsx
│       │   ├── Bank.tsx
│       │   ├── Board.tsx
│       │   ├── Chat.tsx
│       │   ├── Display.tsx
│       │   ├── Inbox.tsx
│       │   ├── Notes.tsx
│       │   ├── RoleCreator.tsx
│       │   ├── Settings.tsx
│       │   ├── api.ts
│       │   ├── main.tsx
│       │   ├── styles.css
│       │   └── town/
│       │       ├── Atmosphere.tsx
│       │       ├── Buildings.tsx
│       │       ├── Map.tsx
│       │       ├── Scenery.tsx
│       │       ├── Town.tsx
│       │       ├── Villagers.tsx
│       │       └── shapes.ts
│       └── vite.config.ts
├── docker-compose.yml
├── docs/
│   ├── accounts.md
│   ├── architecture.md
│   ├── demo.gif
│   ├── map.png
│   ├── notion.md
│   ├── npm.md
│   ├── operations.md
│   ├── phone.md
│   ├── projects.md
│   ├── providers.md
│   ├── release-readiness.md
│   ├── release.md
│   ├── repository.md
│   ├── roadmap.md
│   ├── roles.md
│   ├── safety.md
│   ├── social-preview.png
│   ├── tools.md
│   └── town.png
├── eslint.config.js
├── install/
│   ├── Install.command
│   ├── Install.ps1
│   └── Start.cmd
├── package.json
├── packages/
│   └── shared/
│       ├── package.json
│       └── src/
│           ├── index.ts
│           ├── operations.ts
│           ├── roles.ts
│           └── seed.ts
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── sandbox/
│   ├── Dockerfile
│   └── check.mjs
├── scripts/
│   ├── check-package.mjs
│   └── package.mjs
└── tsconfig.json
```
