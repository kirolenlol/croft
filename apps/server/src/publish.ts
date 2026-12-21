import { z } from "zod";
import type { Task } from "@croft/shared";
import { PlanError } from "./providers/codex";
import type { vault } from "./vault";
type Keys = ReturnType<typeof vault>;
export function destinations(
  title: string,
  env: NodeJS.ProcessEnv,
  keys: Keys,
) {
  const command = /^\/site\s+--(github|vercel|both)\s+/.exec(title);
  if (!command) return;
  const github = command[1] !== "vercel" ? env.CROFT_GITHUB_REPO : undefined;
  const vercel = command[1] !== "github" ? env.CROFT_VERCEL_PROJECT : undefined;
  if (
    command[1] !== "vercel" &&
    (!github ||
      !/^[-\w]+\/[\w-][\w.-]+$/.test(github) ||
      !keys.secret("github"))
  )
    throw new PlanError("Configure the GitHub destination and token first.");
  if (
    command[1] !== "github" &&
    (!vercel || !/^prj_[a-zA-Z0-9]+$/.test(vercel) || !keys.secret("vercel"))
  )
    throw new PlanError("Configure the Vercel project ID and token first.");
  return { github, vercel };
}
const sha = z.string().regex(/^[a-f0-9]{40}$/);
export async function publish(
  task: Task,
  env: NodeJS.ProcessEnv,
  keys: Keys,
  send: typeof fetch,
  signal: AbortSignal,
  record: (text: string) => Promise<void>,
) {
  const dest = task.project?.dest;
  const draft = task.project?.draft;
  if (
    !dest ||
    !draft ||
    task.source ||
    task.channel !== "town" ||
    task.status !== "Done" ||
    task.owner !== "qa" ||
    !task.file
  )
    throw Error();
  const actual = destinations(task.title, env, keys);
  if (!actual || actual.github !== dest.github || actual.vercel !== dest.vercel)
    throw Error();
  const entries = ["index.html", "style.css", "script.js"].map((file) => ({
    file,
    data: draft[file],
  }));
  if (keys.containsSecret(JSON.stringify(entries))) throw Error();
  const request = async (
    provider: "github" | "vercel",
    url: string,
    body?: unknown,
  ) => {
    signal.throwIfAborted();
    const response = await send(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      redirect: "error",
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + keys.secret(provider),
        "Content-Type": "application/json",
        "User-Agent": "Croft/1.0",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw Error();
    return response.json() as Promise<unknown>;
  };
  if (dest.github) {
    const gh = (path: string, body?: unknown) =>
      request(
        "github",
        "https://api.github.com/repos/" + dest.github + path,
        body,
      );
    const base = z
      .object({ sha, tree: z.object({ sha }) })
      .parse(
        await gh(
          "/git/commits/" +
            z
              .object({ object: z.object({ sha }) })
              .parse(await gh("/git/ref/heads/main")).object.sha,
        ),
      );
    const tree = z.object({ sha }).parse(
      await gh("/git/trees", {
        base_tree: base.tree.sha,
        tree: entries.map(({ file, data }) => ({
          path: file,
          mode: "100644",
          type: "blob",
          content: data,
        })),
      }),
    );
    const commit = z.object({ sha }).parse(
      await gh("/git/commits", {
        message: "Add reviewed Croft website",
        tree: tree.sha,
        parents: [base.sha],
      }),
    );
    const branch = "codex/site-" + task.id;
    await gh("/git/refs", { ref: "refs/heads/" + branch, sha: commit.sha });
    const pr = z.object({ number: z.number().int().positive() }).parse(
      await gh("/pulls", {
        base: "main",
        head: branch,
        draft: true,
        title: "Review Croft website",
      }),
    );
    await record("https://github.com/" + dest.github + "/pull/" + pr.number);
  }
  if (dest.vercel) {
    const result = z
      .object({ url: z.string().regex(/^[a-z0-9-]+\.vercel\.app$/) })
      .parse(
        await request("vercel", "https://api.vercel.com/v13/deployments", {
          project: dest.vercel,
          name: "croft-site",
          files: entries,
          projectSettings: { framework: null },
        }),
      );
    await record("Preview submitted · https://" + result.url);
  }
}
