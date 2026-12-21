import type { OperationPolicy } from "@croft/shared";
import type { vault } from "./vault";
import { z } from "zod";
type Template = OperationPolicy["templates"][number];
type Keys = ReturnType<typeof vault>;
export function configured(post: Template, env: NodeJS.ProcessEnv, keys: Keys) {
  const id = post.platform ?? "discord";
  if (!keys.secret(id)) return false;
  switch (id) {
    case "discord":
      return /^https:\/\/discord\.com\/api\/webhooks\/\d+\/[a-zA-Z0-9_-]+$/.test(
        keys.secret(id),
      );
    case "linkedin":
      return /^urn:li:person:[\w-]+$/.test(env.CROFT_LINKEDIN_AUTHOR ?? "");
    case "bluesky":
      return (
        /^did:plc:[a-z0-9]+$/.test(env.CROFT_BLUESKY_DID ?? "") &&
        Array.from(post.content).length <= 300
      );
    case "reddit":
      return (
        /^\w{2,21}$/.test(env.CROFT_SUBREDDIT ?? "") && !!env.CROFT_REDDIT_USER
      );
    case "instagram":
      return (
        /^\d+$/.test(env.CROFT_INSTAGRAM_ID ?? "") &&
        /^https:\/\/[^?#\s]+\.jpe?g$/i.test(env.CROFT_INSTAGRAM_PHOTO ?? "")
      );
    case "x":
      return Array.from(post.content).length <= 280;
    default:
      return true;
  }
}
export async function deliver(
  post: Template,
  env: NodeJS.ProcessEnv,
  keys: Keys,
  send: typeof fetch,
  signal: AbortSignal,
) {
  const id = post.platform ?? "discord",
    token = keys.secret(id),
    text = post.content;
  const request = async (
    url: string,
    body: object,
    extra: Record<string, string> = {},
  ) => {
    signal.throwIfAborted();
    const form = body instanceof URLSearchParams;
    const headers: Record<string, string> = {
      "Content-Type": form
        ? "application/x-www-form-urlencoded"
        : "application/json",
      ...extra,
    };
    if (id !== "discord") headers.Authorization = "Bearer " + token;
    const res = await send(url, {
      method: "POST",
      headers,
      body: form ? body : JSON.stringify(body),
      signal,
      redirect: "error",
    });
    if (!res.ok) throw Error();
    return res;
  };
  const receipt = z.object({ id: z.string().regex(/^[\w:-]{1,160}$/) });
  switch (id) {
    case "discord":
      return receipt.parse(
        await (
          await request(token + "?wait=true", {
            content: text,
            allowed_mentions: { parse: [] },
          })
        ).json(),
      ).id;
    case "x":
      return z
        .object({ data: receipt })
        .parse(
          await (await request("https://api.x.com/2/tweets", { text })).json(),
        ).data.id;
    case "linkedin": {
      const res = await request(
        "https://api.linkedin.com/v2/ugcPosts",
        {
          author: env.CROFT_LINKEDIN_AUTHOR,
          lifecycleState: "PUBLISHED",
          specificContent: {
            "com.linkedin.ugc.ShareContent": {
              shareCommentary: { text },
              shareMediaCategory: "NONE",
            },
          },
          visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
        },
        { "X-Restli-Protocol-Version": "2.0.0" },
      );
      return receipt.parse({ id: res.headers.get("x-restli-id") }).id;
    }
    case "bluesky": {
      const res = await request(
        "https://bsky.social/xrpc/com.atproto.repo.createRecord",
        {
          repo: env.CROFT_BLUESKY_DID,
          collection: "app.bsky.feed.post",
          record: {
            $type: "app.bsky.feed.post",
            text,
            createdAt: new Date().toISOString(),
          },
        },
      );
      return z
        .object({ cid: z.string().regex(/^[a-z0-9]+$/) })
        .parse(await res.json()).cid;
    }
    case "reddit": {
      const res = await request(
        "https://oauth.reddit.com/api/submit",
        new URLSearchParams({
          sr: env.CROFT_SUBREDDIT!,
          kind: "self",
          title: post.topic,
          text,
          api_type: "json",
        }),
        { "User-Agent": "node:croft:v1 (by /u/" + env.CROFT_REDDIT_USER + ")" },
      );
      return z
        .object({
          json: z.object({
            errors: z.array(z.unknown()).max(0),
            data: receipt,
          }),
        })
        .parse(await res.json()).json.data.id;
    }
    case "instagram": {
      const root =
        "https://graph.instagram.com/v27.0/" + env.CROFT_INSTAGRAM_ID;
      const creation = receipt.parse(
        await (
          await request(
            root + "/media",
            new URLSearchParams({
              image_url: env.CROFT_INSTAGRAM_PHOTO!,
              caption: text,
            }),
          )
        ).json(),
      );
      return receipt.parse(
        await (
          await request(
            root + "/media_publish",
            new URLSearchParams({ creation_id: creation.id }),
          )
        ).json(),
      ).id;
    }
    case "gmail": {
      const raw = Buffer.from(
        "Subject: Croft draft\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
          text,
      ).toString("base64url");
      return receipt.parse(
        await (
          await request(
            "https://gmail.googleapis.com/gmail/v1/users/me/drafts",
            { message: { raw } },
          )
        ).json(),
      ).id;
    }
    case "drive": {
      const res = await send(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=media",
        {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            Authorization: "Bearer " + token,
          },
          body: text,
        },
      );
      if (!res.ok) throw Error();
      return receipt.parse(await res.json()).id;
    }
  }
}
