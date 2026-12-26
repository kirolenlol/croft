import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { providers, type Provider } from "@croft/shared";
/** Non-provider secrets. Kept out of `providers` so they never show as model providers. */
export type SecretId =
  | "notion"
  | "stripe"
  | "discord"
  | "telegram"
  | "github"
  | "vercel"
  | (typeof import("@croft/shared").platforms)[number];
const secretEnv: Record<SecretId, string> = {
  x: "CROFT_X_TOKEN",
  linkedin: "CROFT_LINKEDIN_TOKEN",
  bluesky: "CROFT_BLUESKY_TOKEN",
  reddit: "CROFT_REDDIT_TOKEN",
  instagram: "CROFT_INSTAGRAM_TOKEN",
  gmail: "CROFT_GMAIL_TOKEN",
  drive: "CROFT_DRIVE_TOKEN",
  github: "CROFT_GITHUB_TOKEN",
  vercel: "CROFT_VERCEL_TOKEN",
  notion: "NOTION_TOKEN",
  stripe: "STRIPE_SECRET_KEY",
  discord: "DISCORD_WEBHOOK_URL",
  telegram: "TELEGRAM_BOT_TOKEN",
};
export function vault(home: string, env: NodeJS.ProcessEnv) {
  const keyfile = join(home, "master.key");
  if (!env.CROFT_MASTER_KEY && !existsSync(keyfile))
    writeFileSync(keyfile, randomBytes(32), { mode: 0o600, flag: "wx" });
  const master = env.CROFT_MASTER_KEY
    ? Buffer.from(env.CROFT_MASTER_KEY, "base64")
    : readFileSync(keyfile);
  if (master.length !== 32)
    throw new Error("CROFT_MASTER_KEY must encode 32 bytes");
  // As typed, and in both usual forms without padding.
  const own = [
    env.CROFT_MASTER_KEY?.trim(),
    master.toString("base64").slice(0, 43),
    master.toString("base64url"),
  ];
  const path = (id: string) => join(home, id + ".enc");
  function write(id: string, secret: string) {
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", master, nonce);
    cipher.setAAD(Buffer.from(id));
    const bytes = Buffer.concat([
      nonce,
      cipher.update(secret, "utf8"),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    writeFileSync(path(id) + ".tmp", bytes, { mode: 0o600 });
    renameSync(path(id) + ".tmp", path(id));
  }
  function read(id: string, envVar: string) {
    if (!existsSync(path(id))) return env[envVar]?.trim() || "";
    const bytes = readFileSync(path(id)),
      d = createDecipheriv("aes-256-gcm", master, bytes.subarray(0, 12));
    d.setAAD(Buffer.from(id));
    d.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([
      d.update(bytes.subarray(12, -16)),
      d.final(),
    ]).toString();
  }
  const keyEnv = (id: Provider) => id.toUpperCase() + "_API_KEY";
  const get = (id: Provider) => read(id, keyEnv(id));
  const secret = (id: SecretId) => read(id, secretEnv[id]);
  function containsSecret(value: string) {
    // A saved key hides the one in the environment, which still works.
    const known = [
      ...providers.flatMap((p) => [get(p), env[keyEnv(p)]?.trim()]),
      ...(Object.keys(secretEnv) as SecretId[]).flatMap((id) => [
        secret(id),
        env[secretEnv[id]]?.trim(),
      ]),
      ...own,
    ];
    return (
      known.some((key) => !!key && value.includes(key)) ||
      /\b(?:rk|sk)_(?:live|test)_[a-zA-Z0-9]+|discord\.com\/api\/webhooks\//i.test(
        value,
      ) ||
      /sk-(?:ant-|proj-)?[\w-]{20,}/.test(value) ||
      /\b(?:ntn|secret)_[A-Za-z0-9]{30,}/.test(value)
    );
  }
  return {
    get,
    set: (id: Provider, value: string) => write(id, value),
    containsSecret,
    forget(id: Provider) {
      rmSync(path(id), { force: true });
    },
    secret,
    setSecret: (id: SecretId, value: string) => write(id, value),
    forgetSecret(id: SecretId) {
      rmSync(path(id), { force: true });
    },
  };
}
