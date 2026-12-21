# Croft on a phone

## Private browser access with Tailscale

1. Install Tailscale on the host computer and phone. Sign in on both with the same personal identity. Restrict access to your device in your tailnet policy. Enable HTTPS for the tailnet.
2. Use a native installation. Build with `pnpm build`. Use the full machine name from Tailscale (for example `croft.example.ts.net`) for `CROFT_TAILSCALE_HOST` in `.env` and your exact Tailscale login for `CROFT_TAILSCALE_USER`. Omit the scheme and port. Run `pnpm start`.
3. Run `tailscale serve --bg 4310`. Open the printed HTTPS address on the phone. Choose Everyone, send the sample prompt and wait for the reply. Use your browser’s Install or Add to Home Screen action for the PWA.
4. Stop sharing with `tailscale serve --https=443 off` if this is the only service on that port. See the [Serve CLI reference](https://tailscale.com/docs/reference/tailscale-cli/serve).

Croft checks the configured host and [Serve identity header](https://tailscale.com/docs/features/tailscale-serve). Use **only** Tailscale Serve pointing to the production loopback server. Keep 4310 and 5173 private. Do not use Funnel, a public proxy, the Vite development server, or a container as the phone gateway. Local processes remain trusted. The allowed identity can see the full town, including history, notes and ledger. Chat, Pause and Inbox work remotely. Configure integrations, download files and authorize bank or publishing commands on the host.

## Optional Telegram chat

Create a dedicated bot through [BotFather](https://core.telegram.org/bots/tutorial). Keep its token private. Set the following values in the host’s ignored `.env` file and restart Croft.

```ini
CROFT_TELEGRAM=1
TELEGRAM_USER_ID=your_numeric_personal_user_id
TELEGRAM_BOT_TOKEN=your_bot_token
```

Message the bot privately with the sample request. Only recent text messages from the configured personal user in a matching private chat are eligible. The bridge uses [Telegram long polling](https://core.telegram.org/bots/api#getupdates), so no inbound port is required. Use one consumer and no competing webhook. The bot sends a short answer, failure or human request to that same chat. Allow about 20 seconds after a result. Telegram and the configured models receive this data. No files, payment commands or publishing commands are forwarded. Use the web Inbox to resume a task.

Pause stops polling and replies. Messages older than five minutes are ignored. Croft records outgoing attempts before sending, so a failed reply may only be visible in the town. Turn off the bridge with `CROFT_TELEGRAM=0` and restart.
