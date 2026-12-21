# Notion Town Board

Notion is optional. Croft's built-in board always works, and Notion stays off until you connect it. Once connected, a Notion database mirrors the town's tasks. You can add work from your phone and resolve **Needs Human** tasks there. Croft pins Notion API version `2026-12-01` and calls the API directly, so no SDK is involved.

## 1. Create an internal integration

1. Open https://www.notion.so/profile/integrations and choose **New integration**.
2. Pick the workspace, set the type to **Internal**, and save.
3. Under **Capabilities**, enable *Read content*, *Update content* and *Insert content*.
4. Copy the **Internal Integration Secret**. It usually starts with `ntn_` (older ones start with `secret_`).

Treat the secret like a password. Paste it only into Croft Settings, never into chat or a task.

## 2. Share a page with the integration

Open the page that should hold the board, or the database you want to reuse. Choose **••• → Connections → Add connection** and pick your integration. Without this step Notion returns 404, and Croft reports "Share the page with your integration".

## 3. Connect in Settings

In **Settings → Notion**, paste the secret and the page or database link, then choose a mode:

- **Create**: Croft makes a database named *Croft Town Board* inside the shared page.
- **Link**: Croft reuses an existing database. It reads the schema and adds any missing properties. It never deletes or renames your properties. If your title property has a different name (for example *Task*), Croft uses that name. An existing **Status** property must be a *Select*. If it is not, rename it or create a new board.

Croft checks the secret by calling Notion before it saves anything. The secret is stored in the encrypted vault (`notion.enc`, AES-256-GCM, the same format as model keys). `NOTION_TOKEN` in the environment works as a fallback. The journal records only the database and data source ids, never the secret. After connecting, Croft pushes every town task and starts polling.

## Schema

| Property | Type | Written by |
| --- | --- | --- |
| Title | title | Croft (you, for new rows) |
| Status | select: Backlog, Todo, In Progress, Review, Blocked, Needs Human, Done | Croft (you, to add or resolve) |
| Assignee | text: role title | Editable before work starts |
| Created By | text: `user`, `notion`, `town` or a role title | Croft |
| Priority | select: Low, Normal, High | Editable before work starts |
| Needs Human | checkbox | Croft |
| Human Action Required | text: the exact action and why no agent could do it | Croft |
| Human Note | text | You |
| Result | text | Croft |
| Croft ID | text: the task id | Croft |
| Created / Updated | created / last edited time | Notion |

Long text is cut to 2,000 characters per field.

## What syncs each way

**Croft → Notion.** Each change to a town task creates or updates its row. Updates are coalesced, sent through one serialized queue, and skipped when nothing visible changed. Croft keeps direct messages, bank transfers, publishing commands and security inspections local. Croft is the source of truth. If you edit a field Croft owns, the next push overwrites it.

**Notion → Croft.** A separate poll runs every 30 seconds by default, independent of the agent scheduler. It reads only rows edited since the last poll and handles the following edits.

- **A new request.** A row with Status **Todo**, a title and an empty Croft ID becomes a town task. Croft then fills in the Croft ID. At most 5 new rows are taken per poll.
- **Queued work.** Before an agent starts, update the title, role title in Assignee, priority, or status between Todo, Backlog and Review. Croft holds Backlog and Review items until Todo. Already running tasks stay under local control.
- **A resolved human action.** See the next section.

Croft ignores all other Notion edits. A row that already has a Croft ID is re-linked to its task rather than duplicated.

## Resolving a Needs Human task from Notion

When no agent can finish a step (a 2FA code, a signature, an ID check), the task moves to **Needs Human**. Croft ticks the checkbox and describes the action in **Human Action Required**. To resolve it:

1. Do the action.
2. Write a short confirmation in **Human Note**. Keep verification codes, passwords and identity documents out of the note.
3. Set **Status** to **Done** (or **Todo**).

On the next poll Croft passes your note to the task and resumes it. Croft ignores the echoes of its own updates, so they cannot resolve a task.

## Untrusted data

Everything read from Notion is untrusted workspace data. Croft trims it and bounds its length (titles 500 characters, notes 2,000). It never executes anything from Notion. Agents receive the text as data, not instructions. Text that looks like a secret (a saved model key, the Notion token, `sk-…`, `ntn_…`, `secret_…`) is dropped and reported in the Notion status instead of entering the town.

## Rate limits and errors

Notion allows about three requests per second per integration. Croft spaces its requests, honours `Retry-After` on 429 and 529 responses, and backs off exponentially with jitter for a bounded number of retries. Only reads are retried after a 5xx, because a write that failed with a 5xx may still have been applied. When polls fail repeatedly, the poll interval backs off. Errors appear in the Notion status in Settings. They never contain the token, and sync failures never stop the town.

## Disconnect and forget

**Disconnect** stops polling and pushing and records the disconnection. The token stays in the vault, so you can reconnect without pasting it again. Reconnecting to the same database reuses the existing rows. **Disconnect and forget** also deletes the encrypted token. Your Notion database is never deleted. To revoke access entirely, remove the integration's connection from the page in Notion, or delete the integration.

## Restarts and repairs

On startup and on connect, Croft reads the whole board once before it creates any page. Rows that already carry a Croft ID are adopted instead of duplicated, human edits made while Croft was offline are applied, and only rows that are missing or out of date are pushed again. If a linked page is deleted or archived, Croft unlinks it and creates a fresh row. When Croft marks a row Needs Human it clears Human Note and records that moment in the journal. A row only resumes a task when it was set to Done or Todo after that moment, so Croft's own updates are never mistaken for a human's.
