# Bank, publishing and security

Open **Bank** or use the shortcut in Settings. Defaults allow no payments or posts. Simulation uses no external payment or publishing service. Commands must come from the local **Everyone** composer. Model replies, DMs, web pages, phone messages and Notion edits cannot grant authority. The Banker and Social Media Manager execute approved instructions automatically. Free-form conversation produces advice or drafts. Payment and publishing commands require Write access on their respective roles. Inspections require at least Read access. Croft checks access when each queued command runs.

## Simulate a transfer

1. In Bank set $1 per payment and $2 per day. Add alias `studio` with a test identifier such as `acct_demo`. Keep live transfers off and save.
2. Send `/pay studio 1.00 design fee`. Review the reservation and outcome in Bank. Try `/pay studio 1.01 design fee` to see a rejection.
3. The display shows the remaining daily allowance. Balances and available funds in provider accounts must be checked with the provider.

Live transfers require a suitable Stripe Connect platform, a restricted live key with transfer permissions in `STRIPE_SECRET_KEY`, real connected account IDs on the allowlist and the explicit live toggle in Bank. [Stripe transfers](https://docs.stripe.com/api/transfers/create) move USD funds to connected accounts. Never use a sample account for real payments. Caps are integer cents and reset at midnight UTC. A duplicate request within one minute is blocked. Daily totals count open reservations, including unresolved ones from prior days.

Each operation records its requester, acting role, reason, amount, destination, mode and result. A reservation is written before dispatch. Stripe receives a [per-task idempotency key](https://docs.stripe.com/api/idempotent_requests). Pause aborts local work immediately. A provider may have accepted a request before cancellation. Never resubmit an uncertain transaction until you have independently reconciled it. Croft refuses a payment with the same account, amount and reason while an earlier one is unresolved. Once you have checked Stripe, use a different reason to send it again. Unresolved reservations remain charged against the cap. There is no automatic retry, refund or reconciliation.

## Social publishing

Enable Discord and set a daily limit. Add an approved template such as `update` with a topic, tone and exact message. Save and use `/post update` or `/post update 2030-01-02T18:00Z`. Croft schedules the approved wording, with mentions disabled. Changing the policy invalidates outstanding requests. Keep the live post toggle off for testing. Real delivery additionally requires `DISCORD_WEBHOOK_URL` in the host environment and the separate live publishing toggle. Use a dedicated [Discord webhook](https://docs.discord.com/developers/resources/webhook) for the selected channel.

See [additional destinations](projects.md) for social platforms, Google Drive files and Gmail drafts. All use the same template restrictions and daily cap.

## Reviewing external data

Set `CROFT_REVIEW_SOURCES=news=https://example.org/news` with a trusted public HTTPS URL you control. Restart and send `/inspect news`. Only host-configured aliases can be inspected. Responses are size limited and redirects are disabled. The Security Auditor scans locally for suspicious instructions, discards the page body, logs findings and can pause the town. Pattern detection is a warning mechanism. Safety comes from keeping instructions and credentials outside the model’s authority. The scanner does not certify content as safe.
