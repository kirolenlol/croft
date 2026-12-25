# Website projects and external services

Choose All villagers in Settings, load an available model and save. You can then change models individually. Use Everyone on the host computer for these commands.

## Website team

Send `Build a website for a neighborhood bakery` or `/site Create a portfolio for a potter`. The Mayor writes a plan, the Designer writes a specification, the Primary Coder creates index.html, style.css and script.js, the Debugger checks the first draft and QA decides whether to deliver it. The Board shows the handoffs and offers all three downloads. Keep the files together. Review generated code before opening it. A website uses one shared task and up to six model turns, including one correction. Other file requests retain single-file delivery. This is a static website workflow. Croft does not run generated backend services.

The Mayor and Designer need Delegate, the Primary Coder needs Write file, and the Debugger and QA Tester need Read file. The scheduler checks the appropriate role on each turn. Set realistic model budgets for 12,000 output tokens on a coding turn, or 6,000 with a signed-in plan. Static checks verify the title, stylesheet and script links and compile JavaScript without running it. A model review can miss errors.

For an optional browser smoke test on a native installation, build `docker build -t croft-check:local sandbox` and set `CROFT_DOCKER_CHECK=1`. Restart. This runs headless Chromium in a temporary non-root container with no network, host mounts or capabilities, limited RAM, CPU, processes and writable storage, and a timeout. Chromium’s internal sandbox is disabled inside this container. Use a dedicated isolated Docker host for untrusted work. Croft checks for rendered content and common script errors. Docker errors block the project. Never expose a Docker socket to a generated app.

Set `CROFT_DAILY_GOAL` to a plain request to run once each UTC day when idle. An unfinished daily request holds subsequent days. Restart after changing the goal. Remove the value to stop scheduling. Slash commands cannot be scheduled this way.

## External delivery

These options can upload code or create publicly visible resources. Use disposable, isolated destinations without secrets, production integrations or privileged CI jobs. Configure only your chosen provider in the server environment. Normal prompts and remote messages never request publication.

- `/site --github Build a bakery homepage` uses `CROFT_GITHUB_REPO=owner/repo` and `CROFT_GITHUB_TOKEN` scoped to a single existing repository with a main branch and contents and pull request write permissions. It creates a new codex/site branch with the three root files and opens a [draft pull request](https://docs.github.com/en/rest/pulls/pulls#create-a-pull-request). No merge occurs. A branch push can trigger repository automations. A [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/) can produce branch previews if configured in Cloudflare.
- `/site --vercel Build a bakery homepage` uses `CROFT_VERCEL_PROJECT` (prj_ identifier) and `CROFT_VERCEL_TOKEN` with access to an isolated static project. Croft submits a [preview deployment](https://vercel.com/docs/rest-api/reference/endpoints/deployments/create-a-new-deployment). Verify completion in Vercel. Custom team selection and production promotion are outside this workflow.
- `/site --both Build a bakery homepage` runs both in that order. Check the Activity feed for links or failures. Done means local QA delivery. A failed or interrupted upload may have taken effect. Check both dashboards before another request. Croft never automatically replays publication.

## Research

Configure `CROFT_REVIEW_SOURCES=guide=https://example.org/guide` with a trusted public page you are permitted to fetch. Send `/research guide Summarize the main points`. The Researcher receives a bounded excerpt with the source URL. Croft scans for suspicious instructions before sending content to the model, disables redirects and appends the source URL. This is a single-page reader. Verify claims against the page.

## Approved social and Google destinations

Use Bank → Social publishing. Choose the destination for each exact template. Start in simulation. Live delivery uses the separate live publishing switch and `/post alias`. The daily cap applies across all destinations. Only use authorized app credentials and accounts. Use the provider’s own tools to authorize the application. Tokens go in the host environment. Provision a replacement when a token expires. Croft has no automatic OAuth refresh for these services.

| Destination | Required settings and effect |
| --- | --- |
| Discord | DISCORD_WEBHOOK_URL for the approved channel |
| X | CROFT_X_TOKEN with user-context post access, up to 280 characters subject to platform weighting |
| LinkedIn | CROFT_LINKEDIN_TOKEN with member publishing permission and CROFT_LINKEDIN_AUTHOR set to your person URN. Public post |
| Bluesky | CROFT_BLUESKY_TOKEN and CROFT_BLUESKY_DID for a bsky.social account. Public text post |
| Reddit | CROFT_REDDIT_TOKEN, CROFT_REDDIT_USER and CROFT_SUBREDDIT with approved API access. Topic becomes the submission title |
| Instagram | CROFT_INSTAGRAM_TOKEN, CROFT_INSTAGRAM_ID and CROFT_INSTAGRAM_PHOTO with an approved public JPEG URL for a professional account. Check photo processing if publishing fails |
| Gmail | CROFT_GMAIL_TOKEN with compose scope. Creates a recipient-free draft. No email is sent |
| Drive | CROFT_DRIVE_TOKEN with drive.file scope. Creates a text file without sharing it |

Disable live publishing and cancel pending work before changing credentials or destinations. Verify provider-side permissions, billing and posting rules. The automated suite uses simulated responses.
