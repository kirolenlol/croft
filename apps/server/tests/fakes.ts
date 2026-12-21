import assert from "node:assert/strict";
import { NOTION_VERSION } from "../src/notion";

export const token = "ntn_" + "A1b2C3d4E5".repeat(4);
export const pageId = "1429989fe8ac4effbc8f57f56486db54";
export const dashed = (h: string) =>
  `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
export type Prop = { id: string; type: string; [k: string]: unknown };
export type Row = {
  id: string;
  last_edited_time: string;
  in_trash?: boolean;
  properties: Record<string, Prop>;
};
export type Req = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
};

/** In-memory Notion with the 2026-12-01 behaviours Croft depends on. */
export function fakeNotion() {
  let n = 0;
  const next = (p: string) =>
    dashed((p + String(++n).padStart(32, "0")).slice(-32));
  const shared = new Set([dashed(pageId)]);
  const dbs = new Map<string, { id: string; url: string; source: string }>();
  const sources = new Map<
    string,
    Record<string, { id: string; type: string }>
  >();
  const rows = new Map<string, Row>();
  const log: Req[] = [];
  /** Queued failures. apply: the request takes effect, then fails (a lost response). */
  const fail: { status: number; after?: string; apply?: boolean }[] = [];
  /** Knobs: rows per query page, and rejecting datetime filters like an older API. */
  const opt = { pageSize: 100, dateOnly: false };
  const iso = () => new Date().toISOString();
  function norm(
    props: Record<string, Record<string, unknown>>,
    schema: Record<string, { id: string; type: string }>,
    into: Record<string, Prop> = {},
  ) {
    for (const [name, v] of Object.entries(props)) {
      const s = schema[name];
      assert.ok(s, "unknown property " + name);
      const value = v[s.type];
      into[name] = {
        id: s.id,
        type: s.type,
        [s.type]: Array.isArray(value)
          ? value.map((x: { text: { content: string } }) => {
              assert.ok(x.text.content.length <= 2000);
              return { plain_text: x.text.content, text: x.text };
            })
          : value,
      };
    }
    return into;
  }
  const send: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const path = url.pathname.replace(/^\/v1/, "");
    log.push({ method, path, query: url.searchParams, body });
    assert.equal(url.origin, "https://api.notion.com");
    assert.equal(headers.get("notion-version"), NOTION_VERSION);
    if (headers.get("authorization") !== "Bearer " + token)
      return Response.json(
        {
          code: "unauthorized",
          message: "bad " + headers.get("authorization"),
        },
        { status: 401 },
      );
    const f = fail.shift();
    const failed = () =>
      new Response("{}", {
        status: f!.status,
        headers: f!.after ? { "Retry-After": f!.after } : {},
      });
    if (f && !f.apply) return failed();
    const res = handle(method, path, url, body);
    return f ? failed() : res;
  };
  function handle(
    method: string,
    path: string,
    url: URL,
    body: ReturnType<typeof JSON.parse>,
  ): Response {
    const [, a, id, c] = path.split("/");
    if (a === "databases" && method === "POST") {
      if (!shared.has(body.parent.page_id))
        return Response.json({}, { status: 404 });
      const db = {
        id: next("d"),
        url: "https://www.notion.so/board",
        source: next("s"),
      };
      dbs.set(db.id, db);
      const schema: Record<string, { id: string; type: string }> = {};
      for (const [name, p] of Object.entries(
        body.initial_data_source.properties as Record<string, { type: string }>,
      ))
        schema[name] = { id: "p" + ++n, type: p.type };
      sources.set(db.source, schema);
      return Response.json({
        id: db.id,
        url: db.url,
        data_sources: [{ id: db.source, name: "Board" }],
      });
    }
    if (a === "databases") {
      const db = dbs.get(id);
      return db
        ? Response.json({ id, url: db.url, data_sources: [{ id: db.source }] })
        : Response.json({}, { status: 404 });
    }
    if (a === "data_sources" && !c) {
      const schema = sources.get(id)!;
      if (method === "PATCH")
        for (const [name, p] of Object.entries(
          body.properties as Record<string, { type: string }>,
        ))
          schema[name] = { id: "p" + ++n, type: p.type };
      return Response.json({ id, properties: schema });
    }
    if (a === "data_sources" && c === "query") {
      const schema = sources.get(id)!;
      const want = url.searchParams.getAll("filter_properties");
      const since: string | undefined =
        body.filter?.last_edited_time?.on_or_after;
      if (since && since.length > 10 && opt.dateOnly)
        return Response.json({ code: "validation_error" }, { status: 400 });
      const equals: string | undefined = body.filter?.rich_text?.equals;
      const all = [...rows.values()]
        .filter((r) => !r.in_trash)
        .filter((r) => !since || r.last_edited_time >= since)
        .filter(
          (r) =>
            equals === undefined ||
            plain(r.properties[body.filter.property]) === equals,
        )
        .sort((x, y) => x.last_edited_time.localeCompare(y.last_edited_time));
      const from = Number(body.start_cursor ?? 0),
        size = Math.min(body.page_size ?? 100, opt.pageSize);
      const results = all.slice(from, from + size).map((r) => ({
        ...r,
        // 2026-12-01: only the title unless filter_properties are passed.
        properties: Object.fromEntries(
          Object.entries(r.properties).filter(
            ([name, p]) =>
              schema[name].type === "title" ||
              want.includes(p.id) ||
              want.includes(name),
          ),
        ),
      }));
      const more = from + size < all.length;
      return Response.json({
        results,
        has_more: more,
        next_cursor: more ? String(from + size) : null,
      });
    }
    if (a === "pages" && method === "POST") {
      const schema = sources.get(body.parent.data_source_id)!;
      const row = {
        id: next("r"),
        last_edited_time: iso(),
        properties: norm(body.properties, schema),
      };
      rows.set(row.id, row);
      return Response.json(row);
    }
    if (a === "pages" && method === "GET") {
      const row = rows.get(id);
      return row ? Response.json(row) : Response.json({}, { status: 404 });
    }
    if (a === "pages" && method === "PATCH") {
      const row = rows.get(id);
      if (!row) return Response.json({}, { status: 404 });
      if (row.in_trash)
        return Response.json({ code: "validation_error" }, { status: 400 });
      norm(body.properties, sources.values().next().value!, row.properties);
      row.last_edited_time = iso();
      return Response.json(row);
    }
    return Response.json({}, { status: 400 });
  }
  /** A human edits or adds a row in the Notion UI. */
  function edit(
    id: string | undefined,
    props: Record<string, Record<string, unknown>>,
    at?: number,
  ) {
    const schema = sources.values().next().value!;
    const row = id
      ? rows.get(id)!
      : { id: next("h"), last_edited_time: "", properties: {} };
    norm(props, schema, row.properties);
    row.last_edited_time = at ? new Date(at).toISOString() : iso();
    rows.set(row.id, row);
    return row.id;
  }
  const trash = (id: string) => void (rows.get(id)!.in_trash = true);
  return {
    send,
    log,
    rows,
    sources,
    dbs,
    fail,
    opt,
    edit,
    trash,
    share: (id: string) => shared.add(id),
  };
}
export const text = (s: string) => ({ rich_text: [{ text: { content: s } }] });
export const title = (s: string) => ({ title: [{ text: { content: s } }] });
export const select = (s: string) => ({ select: { name: s } });
export const plain = (p?: Prop) =>
  ((p?.rich_text ?? p?.title ?? []) as { plain_text: string }[])
    .map((x) => x.plain_text)
    .join("");
