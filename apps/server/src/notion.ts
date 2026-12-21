import type { Entry, NotionStatus, Task } from "@croft/shared";
import type { Store } from "./store";
import type { vault } from "./vault";

export const NOTION_VERSION = "2026-12-01";
const base = "https://api.notion.com/v1";
const statuses = [
  "Backlog",
  "Todo",
  "In Progress",
  "Review",
  "Blocked",
  "Needs Human",
  "Done",
];
const opts = (names: string[]) => ({
  options: names.map((name) => ({ name })),
});
/** Town Board schema. "Title" maps to whatever the title property is called. */
const schema: Record<string, { type: string; [k: string]: unknown }> = {
  Title: { type: "title", title: {} },
  Status: { type: "select", select: opts(statuses) },
  Assignee: { type: "rich_text", rich_text: {} },
  "Created By": { type: "rich_text", rich_text: {} },
  Priority: { type: "select", select: opts(["Low", "Normal", "High"]) },
  "Needs Human": { type: "checkbox", checkbox: {} },
  "Human Action Required": { type: "rich_text", rich_text: {} },
  "Human Note": { type: "rich_text", rich_text: {} },
  Result: { type: "rich_text", rich_text: {} },
  "Croft ID": { type: "rich_text", rich_text: {} },
  Created: { type: "created_time", created_time: {} },
  Updated: { type: "last_edited_time", last_edited_time: {} },
};
const read = [
  "Title",
  "Priority",
  "Assignee",
  "Status",
  "Human Note",
  "Croft ID",
  "Result",
];
/** Journal text of the marker written after Croft's Needs Human push lands. */
const askedText = "Notion row marked Needs Human";
const maxNew = 5,
  maxPages = 10,
  maxScan = 50,
  retries = 4;

type Text = { plain_text?: string; text?: { content?: string } };
type Prop = {
  id?: string;
  type?: string;
  title?: Text[];
  rich_text?: Text[];
  select?: { name?: string } | null;
};
type Page = {
  id: string;
  last_edited_time?: string;
  in_trash?: boolean;
  archived?: boolean;
  properties?: Record<string, Prop>;
};
type Source = { properties?: Record<string, { id?: string; type?: string }> };
type Database = { id: string; url?: string; data_sources?: { id: string }[] };
type Query = {
  results?: Page[];
  has_more?: boolean;
  next_cursor?: string | null;
};
type Conn = { databaseId: string; dataSourceId: string; url?: string };
type Use = Map<string, { name: string; id?: string }>;

class NotionError extends Error {
  constructor(public status: number) {
    super(
      status === 401
        ? "Check the token"
        : status === 404
          ? "Share the page with your integration"
          : status === 403
            ? "The integration lacks access. Check its capabilities"
            : status === 429
              ? "Notion is rate limiting requests"
              : status === 0
                ? "Could not reach Notion"
                : `Notion request failed (${status})`,
    );
  }
}
const message = (e: unknown) =>
  e instanceof NotionError ? e.message : "Notion sync failed";
/** Extract a 32-hex Notion id from a URL or raw id. View ids (?v=) are ignored. */
export function notionId(target: string) {
  const path = target.trim().split(/[?#]/)[0].replace(/-/g, "");
  const hex = path
    .match(/[0-9a-f]{32}/gi)
    ?.pop()
    ?.toLowerCase();
  return hex
    ? [8, 12, 16, 20].reduceRight(
        (s, i) => s.slice(0, i) + "-" + s.slice(i),
        hex,
      )
    : undefined;
}
const rich = (s: string) =>
  s ? [{ text: { content: s.slice(0, 2000) } }] : [];
const plain = (t?: Text[]) =>
  (t ?? []).map((x) => x.plain_text ?? x.text?.content ?? "").join("");
const minute = (ms: number) => Math.floor(ms / 60000) * 60000;
const day = (ms: number) => new Date(ms - 86400000).toISOString().slice(0, 10);

export function notion(deps: {
  store: Store;
  keys: ReturnType<typeof vault>;
  send: typeof fetch;
  enqueue: (
    channel: "town",
    title: string,
    opts: {
      source: "notion";
      priority?: Task["priority"];
      owner?: Task["owner"];
    },
  ) => Promise<string>;
  resolve: (id: string, note: string, dismiss: boolean) => Promise<void>;
  intervalMs?: number;
  now?: () => number;
  /** Injectable for tests. */
  delay?: (ms: number) => Promise<void>;
  /** Minimum gap between requests (Notion allows about 3 per second). */
  minGapMs?: number;
  debounceMs?: number;
}) {
  const { store, keys, send } = deps,
    state = store.state,
    now = deps.now ?? Date.now,
    interval = deps.intervalMs ?? 30000,
    gap = deps.minGapMs ?? 350,
    debounce = deps.debounceMs ?? 250,
    delay =
      deps.delay ??
      ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let conn: Conn | undefined,
    links = new Map<string, string>(),
    tasks = new Map<string, string>(),
    /** When Croft's Needs Human push for a task landed (journaled marker). */
    asked = new Map<string, number>(),
    props: Use | undefined,
    pushed = new Map<string, string>(),
    skipped = new Map<string, string | undefined>(),
    cursor = 0,
    /** Datetime filters are not confirmed by the docs: fall back to dates on a 400. */
    datetime = true,
    resume: { on: string; start: string } | undefined,
    /** Until a full scan has adopted existing rows, nothing is created. */
    stale = true,
    lastSync: number | undefined,
    error: string | undefined,
    failures = 0,
    last = 0,
    stopped = true,
    pollTimer: ReturnType<typeof setTimeout> | undefined,
    pushTimer: ReturnType<typeof setTimeout> | undefined,
    chain: Promise<unknown> = Promise.resolve();
  const pending = new Set<string>(),
    retry = new Set<string>(),
    /** Tasks whose create failed: the page may exist, so look it up first. */
    suspect = new Set<string>();
  /** Bumped by stop() so in-flight work never appends after shutdown. */
  let gen = 0;

  function rebuild() {
    let db: string | undefined,
      at = 0;
    conn = undefined;
    links = new Map();
    tasks = new Map();
    asked = new Map();
    const owned: [Entry, string | undefined][] = [];
    for (const e of state.events) {
      if (e.notion !== undefined) {
        db = e.notion?.databaseId;
        conn = e.notion ?? undefined;
        if (e.notion) at = e.at;
      }
      if (e.link) owned.push([e, db]);
    }
    for (const [e, d] of owned) {
      if (!conn || d !== conn.databaseId || !e.link) continue;
      if (!e.link.page) unlink(e.link.task);
      else {
        link(e.link.task, e.link.page);
        if (e.text === askedText) asked.set(e.link.task, e.at);
      }
    }
    cursor = minute(at);
  }
  function link(task: string, page: string) {
    const old = links.get(task);
    if (old && old !== page) tasks.delete(old);
    links.set(task, page);
    tasks.set(page, task);
  }
  function unlink(task: string) {
    const page = links.get(task);
    links.delete(task);
    asked.delete(task);
    if (page) {
      tasks.delete(page);
      pushed.delete(page);
    }
  }
  rebuild();

  function run<T>(job: () => Promise<T>) {
    const p = chain.then(job);
    chain = p.catch(() => undefined);
    return p;
  }
  async function api<T>(
    path: string,
    method = "GET",
    body?: object,
    token = keys.secret("notion"),
  ) {
    for (let attempt = 0; ; attempt++) {
      const wait = last + gap - now();
      if (wait > 0) await delay(wait);
      last = now();
      const backoff =
        Math.min(30000, 1000 * 2 ** attempt) + Math.random() * 250;
      let res: Response;
      try {
        res = await send(base + path, {
          method,
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: "Bearer " + token,
            "Notion-Version": NOTION_VERSION,
            "Content-Type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        if (method === "GET" && attempt < retries) {
          await delay(backoff);
          continue;
        }
        throw new NotionError(0);
      }
      if (res.ok) return (await res.json().catch(() => ({}))) as T;
      if ((res.status === 429 || res.status === 529) && attempt < retries) {
        const after = parseInt(res.headers.get("retry-after") ?? "", 10);
        await delay(after > 0 ? Math.min(after, 60) * 1000 : backoff);
        continue;
      }
      if (res.status >= 500 && method === "GET" && attempt < retries) {
        await delay(backoff);
        continue;
      }
      throw new NotionError(res.status);
    }
  }
  /** Resolve our property names to the data source's names and ids. */
  async function properties(c: Conn, token?: string) {
    if (props) return props;
    const source = await api<Source>(
      "/data_sources/" + c.dataSourceId,
      "GET",
      undefined,
      token,
    );
    const found: Use = new Map();
    for (const [name, p] of Object.entries(source.properties ?? {})) {
      if (p.type === "title") found.set("Title", { name, id: p.id });
      else if (schema[name]?.type === p.type)
        found.set(name, { name, id: p.id });
    }
    return (props = found);
  }
  function query(c: Conn, use: Use, body: object) {
    const fields = new URLSearchParams();
    for (const k of read) {
      const p = use.get(k);
      if (p) fields.append("filter_properties", p.id ?? p.name);
    }
    return api<Query>(
      `/data_sources/${c.dataSourceId}/query?${fields}`,
      "POST",
      { page_size: 100, ...body },
    );
  }
  const field = (page: Page, use: Use, k: string) => {
    const n = use.get(k)?.name;
    return n ? page.properties?.[n] : undefined;
  };
  const croftOf = (page: Page, use: Use) =>
    plain(field(page, use, "Croft ID")?.rich_text).trim();
  /** Find a live row for a task by its Croft ID. */
  async function find(c: Conn, use: Use, id: string) {
    const p = use.get("Croft ID");
    if (!p) return undefined;
    const q = await query(c, use, {
      filter: { property: p.name, rich_text: { equals: id } },
    });
    return q.results?.find(
      (r) => !r.in_trash && !r.archived && croftOf(r, use) === id,
    )?.id;
  }
  /** True when a page is trashed, archived or gone. */
  async function gone(page: string) {
    try {
      const p = await api<Page>("/pages/" + page);
      return !!(p.in_trash || p.archived);
    } catch (e) {
      return e instanceof NotionError && e.status === 404;
    }
  }

  const creators = new Map<string, string>();
  function creator(t: Task) {
    if (t.source === "notion") return "notion";
    const known = creators.get(t.id);
    if (known) return known;
    const actor =
      state.events.find((e) => e.task?.id === t.id)?.actor ?? "user";
    const name =
      actor === "user" || actor === "town"
        ? actor
        : (state.config.roles[actor]?.title ?? actor);
    creators.set(t.id, name);
    return name;
  }
  /** Croft's Needs Human push for the current escalation has landed. */
  const escalated = (t: Task) => (asked.get(t.id) ?? -1) >= (t.human?.at ?? 0);
  function build(t: Task, use: Use, clearNote: boolean) {
    const human = t.human ? `${t.human.need} (${t.human.why})` : "";
    const values: Record<string, object> = {
      Priority: { select: { name: t.priority ?? "Normal" } },
      Title: { title: rich(t.title || "Untitled") },
      Status: { select: { name: t.status } },
      Assignee: {
        rich_text: rich(state.config.roles[t.owner]?.title ?? t.owner),
      },
      "Created By": { rich_text: rich(creator(t)) },
      "Needs Human": { checkbox: t.status === "Needs Human" },
      "Human Action Required": { rich_text: rich(human) },
      Result: { rich_text: rich(t.result ?? "") },
      "Croft ID": { rich_text: rich(t.id) },
    };
    // The one write to Human Note: a new escalation starts with an empty note.
    if (clearNote) values["Human Note"] = { rich_text: [] };
    const out: Record<string, object> = {};
    for (const [k, v] of Object.entries(values)) {
      const p = use.get(k);
      if (p) out[p.name] = v;
    }
    return out;
  }
  const linkEntry = (
    task: string,
    page: string,
    text = "Linked Notion page",
    at = now(),
  ): Entry => ({
    kind: "sync",
    actor: "user",
    at,
    text: page ? text : "Unlinked Notion page",
    link: { task, page },
  });
  async function adopt(task: string, page: string) {
    link(task, page);
    await store.append(linkEntry(task, page));
  }
  async function upsert(c: Conn, id: string, g: number) {
    const t = state.tasks.find((x) => x.id === id);
    if (!t || t.project?.dest || t.operation || t.channel !== "town") return;
    const use = await properties(c);
    const entering = t.status === "Needs Human" && !escalated(t);
    const body = build(t, use, entering),
      fp = JSON.stringify(body);
    let page = links.get(id);
    if (!page && suspect.has(id)) {
      const found = await find(c, use, id);
      if (g !== gen) return;
      suspect.delete(id);
      if (found) await adopt(id, (page = found));
    }
    const sent = now();
    if (page) {
      if (pushed.get(page) === fp) return;
      try {
        await api("/pages/" + page, "PATCH", { properties: body });
      } catch (e) {
        if (
          e instanceof NotionError &&
          (e.status === 400 || e.status === 404) &&
          (await gone(page))
        ) {
          // Deleted in Notion: forget the page and recreate it after the next poll.
          if (g !== gen) return;
          unlink(id);
          await store.append(linkEntry(id, ""));
          retry.add(id);
          return;
        }
        throw e;
      }
      pushed.set(page, fp);
    } else {
      let created: Page;
      try {
        created = await api<Page>("/pages", "POST", {
          parent: { type: "data_source_id", data_source_id: c.dataSourceId },
          properties: body,
        });
      } catch (e) {
        suspect.add(id);
        throw e;
      }
      if (g !== gen) return; // The next full scan adopts it by Croft ID.
      page = created.id;
      pushed.set(page, fp);
      await adopt(id, page);
    }
    if (entering && g === gen) {
      const at = Math.max(sent, t.human?.at ?? 0);
      asked.set(id, at);
      await store.append(linkEntry(id, page, askedText, at));
    }
  }
  async function drain() {
    const c = conn;
    if (!c || !pending.size || stale) return;
    if (!keys.secret("notion")) {
      error = "Add the Notion token again in Settings";
      return;
    }
    const g = gen;
    for (const id of [...pending]) {
      if (conn !== c || g !== gen) return;
      pending.delete(id);
      try {
        await upsert(c, id, g);
      } catch (e) {
        // Retried after the next poll, once a page a failed write created can be adopted.
        retry.add(id);
        error = message(e);
        if (e instanceof NotionError && e.status === 401) return;
      }
    }
  }
  function kick() {
    if (pushTimer || !conn) return;
    pushTimer = setTimeout(() => {
      pushTimer = undefined;
      void run(drain);
    }, debounce);
    pushTimer.unref?.();
  }
  store.listeners.add((entries) => {
    try {
      if (!conn) return;
      for (const e of entries)
        if (e.task?.channel === "town") pending.add(e.task.id);
      if (pending.size) kick();
    } catch {
      // Never fail a journal write because of sync.
    }
  });

  /** Untrusted workspace text: trim, bound, and refuse anything carrying a secret. */
  const secretText = "Skipped Notion text that looked like a secret";
  function clean(value: string, max: number) {
    const text = value.trim().slice(0, max);
    return keys.containsSecret(text) ? undefined : text;
  }
  /** Remember a row version we will not act on, keeping its reason visible. */
  function skip(mark: string, reason?: string) {
    skipped.set(mark, reason);
    if (reason) error = reason;
  }
  /**
   * Resume a Needs Human task only when the row shows Done or Todo, which differs from
   * the Needs Human Croft last wrote, and was edited after that push landed.
   */
  async function human(page: Page, use: Use, id: string, g: number) {
    const t = state.tasks.find((x) => x.id === id);
    const status = field(page, use, "Status")?.select?.name ?? "";
    const edited = Date.parse(page.last_edited_time ?? "") || 0;
    if (
      g !== gen ||
      t?.status !== "Needs Human" ||
      !escalated(t) ||
      (status !== "Done" && status !== "Todo") ||
      edited < minute(asked.get(id) ?? Infinity)
    )
      return false;
    const mark = page.id + "@" + page.last_edited_time;
    const note = clean(plain(field(page, use, "Human Note")?.rich_text), 2000);
    if (note === undefined) skip(mark, secretText);
    else
      try {
        await deps.resolve(id, note, false);
      } catch {
        skip(mark, "Could not resume a task from Notion");
      }
    return true;
  }
  function assignment(page: Page, use: Use) {
    const name = plain(field(page, use, "Assignee")?.rich_text)
      .trim()
      .toLowerCase();
    const owner = (Object.keys(state.config.roles) as Task["owner"][]).find(
      (id) => state.config.roles[id].title.toLowerCase() === name,
    );
    const p = field(page, use, "Priority")?.select?.name;
    const priority: Task["priority"] =
      p === "Low" || p === "High" ? p : "Normal";
    return { owner, priority };
  }
  async function editQueued(page: Page, use: Use, id: string) {
    const task = state.tasks.find((t) => t.id === id);
    if (
      !task ||
      task.operation ||
      task.project ||
      task.research ||
      task.daily ||
      task.channel !== "town" ||
      task.steps ||
      !["Backlog", "Todo", "Review"].includes(task.status)
    )
      return;
    const status = field(page, use, "Status")?.select?.name;
    if (status !== "Todo" && status !== "Backlog" && status !== "Review")
      return;
    const title = clean(plain(field(page, use, "Title")?.title), 500);
    if (!title) return;
    const { owner, priority } = assignment(page, use);
    if (
      status === task.status &&
      (!owner || owner === task.owner) &&
      priority === (task.priority ?? "Normal") &&
      title === task.title.slice(0, 500)
    )
      return;
    await store.appendIf(() => state.tasks.find((t) => t.id === id) === task, {
      kind: "sync",
      actor: "user",
      at: now(),
      text: "Updated queued work from Notion",
      task: {
        ...task,
        title,
        owner: owner ?? task.owner,
        priority,
        status,
        source: "notion",
      },
    });
  }
  /** Returns "defer" when the row must wait for the next poll. */
  async function row(
    page: Page,
    use: Use,
    budget: { left: number },
    g: number,
  ): Promise<"defer" | void> {
    const status = field(page, use, "Status")?.select?.name ?? "";
    const mark = page.id + "@" + page.last_edited_time;
    if (skipped.has(mark)) {
      error = skipped.get(mark) ?? error;
      return;
    }
    const id = tasks.get(page.id);
    if (id) {
      if (!(await human(page, use, id, g))) await editQueued(page, use, id);
      return;
    }
    const croft = croftOf(page, use);
    if (croft) {
      if (
        g === gen &&
        !links.has(croft) &&
        state.tasks.some((x) => x.id === croft && x.channel === "town")
      )
        await adopt(croft, page.id);
      return;
    }
    if (status !== "Todo") return;
    if (budget.left <= 0 || g !== gen) return "defer";
    const title = clean(plain(field(page, use, "Title")?.title), 500);
    if (title === undefined) return skip(mark, secretText);
    if (!title) return skip(mark);
    budget.left--;
    try {
      const task = await deps.enqueue("town", title, {
        source: "notion",
        ...assignment(page, use),
      });
      await adopt(task, page.id);
      pending.add(task);
    } catch {
      skip(mark, "Could not add a task from Notion");
    }
  }
  /**
   * Full scan after connect and on start: adopt rows by Croft ID, resolve human edits
   * first, then queue every task whose row is missing or differs.
   */
  async function reconcile(c: Conn, g: number) {
    try {
      const use = await properties(c);
      const seen = new Set<string>();
      let start: string | undefined,
        n = 0;
      do {
        const q = await query(c, use, start ? { start_cursor: start } : {});
        for (const page of q.results ?? []) {
          if (conn !== c || g !== gen) return;
          if (page.in_trash || page.archived) continue;
          let id = tasks.get(page.id);
          const croft = croftOf(page, use);
          if (
            !id &&
            croft &&
            !links.has(croft) &&
            state.tasks.some((x) => x.id === croft && x.channel === "town")
          )
            await adopt((id = croft), page.id);
          if (!id) continue;
          seen.add(id);
          if (await human(page, use, id, g)) continue;
          await editQueued(page, use, id);
          const t = state.tasks.find((x) => x.id === id);
          const status = field(page, use, "Status")?.select?.name ?? "";
          const result = plain(field(page, use, "Result")?.rich_text);
          if (
            t &&
            (status !== t.status || result !== (t.result ?? "").slice(0, 2000))
          )
            pending.add(id);
        }
        start = q.has_more ? (q.next_cursor ?? undefined) : undefined;
      } while (start && ++n < maxScan);
      for (const t of state.tasks)
        if (
          !t.project?.dest &&
          !t.operation &&
          t.channel === "town" &&
          (!links.has(t.id) || (!start && !seen.has(t.id)))
        )
          pending.add(t.id);
      stale = false;
    } catch (e) {
      failures++;
      error = message(e);
    }
  }
  async function poll() {
    const c = conn,
      g = gen;
    if (!c) return;
    if (!keys.secret("notion")) {
      error = "Add the Notion token again in Settings";
      return;
    }
    if (stale) {
      error = undefined;
      await reconcile(c, g);
      if (stale) return;
    }
    try {
      const use = await properties(c);
      const budget = { left: maxNew };
      let on = datetime ? new Date(cursor).toISOString() : day(cursor),
        start = resume?.on === on ? resume.start : undefined,
        seen = cursor,
        n = 0;
      resume = undefined;
      error = undefined;
      for (;;) {
        let q: Query;
        try {
          q = await query(c, use, {
            filter: {
              timestamp: "last_edited_time",
              last_edited_time: { on_or_after: on },
            },
            sorts: [{ timestamp: "last_edited_time", direction: "ascending" }],
            ...(start ? { start_cursor: start } : {}),
          });
        } catch (e) {
          if (!datetime || !(e instanceof NotionError) || e.status !== 400)
            throw e;
          datetime = false;
          on = day(cursor);
          start = undefined;
          continue;
        }
        start = q.has_more ? (q.next_cursor ?? undefined) : undefined;
        for (const page of q.results ?? []) {
          const edited = Date.parse(page.last_edited_time ?? "") || 0;
          if (edited < cursor || page.in_trash || page.archived) continue;
          if (conn !== c || g !== gen) return;
          // Results are ascending: stop here and resume from this row next poll.
          if ((await row(page, use, budget, g)) === "defer") {
            seen = edited;
            start = undefined;
            break;
          }
          seen = Math.max(seen, edited);
        }
        if (!start || ++n >= maxPages) break;
      }
      // A busy window continues from the saved cursor next poll instead of rereading.
      if (start) resume = { on, start };
      cursor = seen;
      failures = 0;
      lastSync = now();
    } catch (e) {
      failures++;
      error = message(e);
    } finally {
      for (const id of retry) pending.add(id);
      retry.clear();
    }
  }
  function schedule() {
    clearTimeout(pollTimer);
    if (stopped || !conn) return;
    pollTimer = setTimeout(
      async () => {
        await run(drain);
        await run(poll);
        schedule();
      },
      interval * 2 ** Math.min(failures, 5),
    );
    pollTimer.unref?.();
  }
  function status(): NotionStatus {
    return { ...state.notion, lastSync, error };
  }
  function start() {
    stopped = false;
    const c = conn;
    if (!c || !keys.secret("notion")) return;
    stale = true;
    const g = gen;
    void run(async () => {
      await reconcile(c, g);
      await drain();
    });
    schedule();
  }
  function stop() {
    stopped = true;
    gen++;
    clearTimeout(pollTimer);
    clearTimeout(pushTimer);
    pollTimer = pushTimer = undefined;
  }
  function reset() {
    lastSync = undefined;
    props = undefined;
    pushed = new Map();
    skipped = new Map();
    pending.clear();
    retry.clear();
    suspect.clear();
    resume = undefined;
    datetime = true;
    stale = true;
    failures = 0;
  }
  return {
    async connect(input: {
      token?: string;
      target: string;
      mode: "create" | "link";
    }) {
      const token = input.token?.trim() || keys.secret("notion");
      const fail = (text: string) => ({ ...status(), error: text });
      if (!token) return fail("Add a Notion integration token");
      if (token.length < 20 || /\s/.test(token))
        return fail("That does not look like a Notion integration token");
      const id = notionId(input.target);
      if (!id) return fail("Paste a Notion page or database link");
      return run(async () => {
        try {
          let db: Database;
          if (input.mode === "create") {
            db = await api<Database>(
              "/databases",
              "POST",
              {
                parent: { type: "page_id", page_id: id },
                title: [{ text: { content: "Croft Town Board" } }],
                initial_data_source: { properties: schema },
              },
              token,
            );
          } else
            db = await api<Database>(
              "/databases/" + id,
              "GET",
              undefined,
              token,
            );
          const source = db.data_sources?.[0]?.id;
          if (!db.id || !source)
            return fail("That database has no data source");
          const next: Conn = {
            databaseId: db.id,
            dataSourceId: source,
            url: db.url,
          };
          props = undefined;
          if (input.mode === "link") {
            const have = await api<Source>(
              "/data_sources/" + source,
              "GET",
              undefined,
              token,
            );
            const existing = Object.entries(have.properties ?? {});
            const select = existing.find(([n]) => n === "Status")?.[1];
            if (select && select.type !== "select")
              return fail(
                "The Status property must be a Select. Rename it or create a new board",
              );
            const missing = Object.fromEntries(
              Object.entries(schema).filter(
                ([k, v]) =>
                  !(v.type === "title"
                    ? existing.some(([, p]) => p.type === "title")
                    : existing.some(([n]) => n === k)),
              ),
            );
            if (Object.keys(missing).length)
              await api(
                "/data_sources/" + source,
                "PATCH",
                { properties: missing },
                token,
              );
          }
          if (
            input.token?.trim() &&
            input.token.trim() !== keys.secret("notion")
          )
            keys.setSecret("notion", token);
          await store.append({
            kind: "sync",
            actor: "user",
            at: now(),
            text: "Notion connected",
            notion: next,
          });
          reset();
          rebuild();
          error = undefined;
          // Adopt existing rows before the first create, so nothing is duplicated.
          const c = conn!;
          await reconcile(c, gen);
          void run(drain);
          stopped = false;
          schedule();
          return status();
        } catch (e) {
          return fail(message(e));
        }
      });
    },
    async disconnect(forget: boolean) {
      stop();
      if (conn)
        await store.append({
          kind: "sync",
          actor: "user",
          at: now(),
          text: "Notion disconnected",
          notion: null,
        });
      if (forget) keys.forgetSecret("notion");
      reset();
      rebuild();
      error = undefined;
      return status();
    },
    async syncNow() {
      if (!conn) return { ...status(), error: "Notion is not connected" };
      await run(drain);
      await run(poll);
      await run(drain);
      return status();
    },
    status,
    start,
    stop,
  };
}
