# Contributing to Croft

Thanks for helping the town grow. Small fixes, new villagers, provider reports and art are all welcome.

## Set up

Use Node.js 22.13 or later and pnpm 10.29.3.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://127.0.0.1:5173. The demo needs no account. Set `CROFT_HOME` to a spare folder if you also use Croft yourself, so tests never touch your own town.

## Where things live

| You want to change                  | Start here                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| Built-in villagers                  | `packages/shared/src/roles.ts` and [docs/roles.md](docs/roles.md)               |
| Houses, villagers, scenery, weather | `apps/web/src/town/`                                                            |
| Panels and settings                 | `apps/web/src/`                                                                 |
| Model providers                     | `apps/server/src/providers/` and [docs/providers.md](docs/providers.md)         |
| Tools villagers can use             | `apps/server/src/registry.ts` and [docs/tools.md](docs/tools.md)                |
| Posting destinations                | `apps/server/src/channels.ts`                                                   |
| How work moves through the town     | `apps/server/src/scheduler.ts` and [docs/architecture.md](docs/architecture.md) |

## Before you open a pull request

```sh
pnpm format
pnpm lint
pnpm test
pnpm test:ui
```

`pnpm test:ui` uses your installed Chrome. Set `CHROME_CHANNEL=msedge` to use Edge.

- Keep TypeScript strict, and validate requests and model replies where they enter the server.
- Test what should work and what should be refused. Use made-up replies for outside services. Never add a real key, town data or a personal screenshot.
- Say in the pull request if you change permissions, stored data or costs.
- Only add art you made or that has a compatible license. Contributions are released under the MIT license.

Not sure about an idea? Open an issue first. For security problems, see [SECURITY.md](SECURITY.md). Be kind: the [code of conduct](CODE_OF_CONDUCT.md) applies everywhere in this project.
