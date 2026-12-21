# Contributing to Croft

Use Node 22 and the pnpm version pinned in package.json. Run `pnpm install --frozen-lockfile` and `pnpm dev`. Use the offline town or a separate CROFT_HOME for development.

1. Keep core modules strict TypeScript. Validate incoming requests and model results at the boundary.
2. Add tests for both the successful path and denied actions. Use fixtures for external APIs. Never add a real key, local journal, workspace file or personal screenshot.
3. Run `pnpm format`, `pnpm lint`, `pnpm test` and `pnpm test:ui`. The browser test builds the PWA and launches a locally installed Chrome. Set CHROME_CHANNEL=msedge to use Edge.
4. Describe changes to permissions, stored data and costs in your pull request. Add original art only. Croft contributions are distributed under the MIT license.

See [security reporting](SECURITY.md) for sensitive issues.
