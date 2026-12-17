import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Router } from "express";
import { z } from "zod";
import { db } from "./db";

const owner = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}$/);
const fullName = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,99}\/[a-zA-Z0-9_.-]{1,100}$/)
  .refine(value => ![".", ".."].includes(value.split("/")[1]));
const repo = z.object({ id: z.int().positive(), full_name: fullName, private: z.boolean() });
const page = z.coerce.number().int().min(1).max(10000).default(1);
const size = 20;

export class GitHubError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function github(path: string, token?: string, body?: object) {
  const response = await fetch("https://api.github.com" + path, {
    method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(7000),
    headers: {
      Accept: "application/vnd.github+json", "User-Agent": "DevOrbit",
      "X-GitHub-Api-Version": "2026-03-10",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new GitHubError(502, "Could not reach GitHub. Try again."); });
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const delay = Math.max(Number(response.headers.get("retry-after")), reset - Date.now() / 1000);
    const minutes = Math.ceil(delay / 60);
    const when = minutes > 0 ? "in " + minutes + (minutes === 1 ? " minute" : " minutes") : "later";
    throw new GitHubError(429, "GitHub rate limit reached. Try again " + when + ".");
  }
  if (response.status === 409 && path.includes("/commits?")) return [];
  if ([301, 302, 404].includes(response.status))
    throw new GitHubError(404, "GitHub could not find this repository or account. Check its name and access.");
  if (!response.ok) throw new GitHubError(502, "GitHub request failed. Check the app permissions or try again.");
  return response.json();
}

function installed(workspaceId: string) {
  const env = process.env;
  return env.GITHUB_APP_WORKSPACE_ID === workspaceId && !!env.GITHUB_APP_CLIENT_ID &&
    !!env.GITHUB_APP_KEY_FILE && /^\d+$/.test(env.GITHUB_APP_INSTALLATION_ID || "");
}

// Mint a short-lived installation token on demand. Never store or return it to the browser.
async function installationToken(workspaceId: string, githubId?: string) {
  if (!installed(workspaceId)) throw new GitHubError(409, "No GitHub App installation configured for this workspace.");
  const now = Math.floor(Date.now() / 1000);
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString("base64url");
  const jwt = encode({ alg: "RS256", typ: "JWT" }) + "." +
    encode({ iat: now - 60, exp: now + 480, iss: process.env.GITHUB_APP_CLIENT_ID });
  try {
    const key = await readFile(process.env.GITHUB_APP_KEY_FILE!);
    const signature = createSign("RSA-SHA256").update(jwt).sign(key, "base64url");
    const data = await github("/app/installations/" + process.env.GITHUB_APP_INSTALLATION_ID + "/access_tokens",
      jwt + "." + signature, {
        permissions: { contents: "read", pull_requests: "read" },
        ...(githubId ? { repository_ids: [Number(githubId)] } : {}),
      });
    return z.string().min(1).parse(data.token);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 429) throw error;
    throw new GitHubError(502, "Check the GitHub App installation, private key and read permissions.");
  }
}

function summary(data: z.infer<typeof repo>) {
  return { githubId: String(data.id), fullName: data.full_name, private: data.private };
}

export const repositories = Router();
repositories.get("/", async (_req, res) => {
  const workspaceId = res.locals.workspaceId;
  const links = await db.repository.findMany({ where: { workspaceId }, orderBy: { fullName: "asc" } });
  res.json({ links, installed: installed(workspaceId) && res.locals.role === "OWNER" });
});

repositories.get("/discover", async (req, res) => {
  const query = z.strictObject({ owner: owner.optional(), page }).parse(req.query);
  const params = "?per_page=" + size + "&page=" + query.page;
  if (query.owner) {
    const rows = await github("/users/" + query.owner + "/repos" + params + "&sort=updated");
    res.json(z.array(repo).parse(rows).filter(row => !row.private).map(summary));
    return;
  }
  if (res.locals.role !== "OWNER") {
    res.status(403).json({ error: "Only the owner can browse the installation." });
    return;
  }
  const data = await github("/installation/repositories" + params, await installationToken(res.locals.workspaceId));
  res.json(z.array(repo).parse(data.repositories).map(summary));
});

repositories.post("/", async (req, res) => {
  const data = z.strictObject({
    projectId: z.uuid(), fullName, installation: z.boolean().default(false),
  }).parse(req.body);
  const workspaceId = res.locals.workspaceId;
  if (data.installation && res.locals.role !== "OWNER") {
    res.status(403).json({ error: "Only owners can share installation repositories." });
    return;
  }
  await db.project.findUniqueOrThrow({ where: { id: data.projectId, workspaceId } });
  const token = data.installation ? await installationToken(workspaceId) : undefined;
  const record = summary(repo.parse(await github("/repos/" + data.fullName, token)));
  if (record.private && !token) throw new GitHubError(404, "Private repository access requires the GitHub App.");
  const linked = await db.repository.create({ data: { ...record, projectId: data.projectId, workspaceId } });
  res.status(201).json(linked);
});

repositories.delete("/:id", async (req, res) => {
  const workspaceId = res.locals.workspaceId;
  await db.repository.delete({ where: { id: z.uuid().parse(req.params.id), workspaceId,
    ...(res.locals.role === "OWNER" ? {} : { private: false }) } });
  res.sendStatus(204);
});

repositories.get("/:id/:section", async (req, res) => {
  const section = z.enum(["branches", "commits", "pulls"]).parse(req.params.section);
  const query = z.strictObject({ page, branch: z.string().min(1).max(255).optional() }).parse(req.query);
  const workspaceId = res.locals.workspaceId;
  const link = await db.repository.findUniqueOrThrow({ where: { id: z.uuid().parse(req.params.id), workspaceId } });
  const token = link.private ? await installationToken(workspaceId, link.githubId) : undefined;
  const root = "/repos/" + fullName.parse(link.fullName);
  const current = repo.parse(await github(root, token));
  if (String(current.id) !== link.githubId || current.private !== link.private)
    throw new GitHubError(409, "Repository identity or visibility changed. Unlink and link it again.");
  const params = new URLSearchParams({ per_page: String(size), page: String(query.page) });
  if (section === "commits" && query.branch) params.set("sha", query.branch);
  if (section === "pulls") params.set("state", "all");
  const rows = await github(root + "/" + section + "?" + params, token);
  if (section === "branches") {
    res.json(z.array(z.object({ name: z.string(), protected: z.boolean() })).parse(rows));
  } else if (section === "commits") {
    res.json(z.array(z.object({
      sha: z.string().regex(/^[a-f0-9]{40,64}$/),
      commit: z.object({ message: z.string(), author: z.object({ name: z.string(), date: z.string() }).nullable() }),
    })).parse(rows).map(row => ({
      sha: row.sha, title: row.commit.message.split("\n")[0], author: row.commit.author?.name, date: row.commit.author?.date,
    })));
  } else {
    res.json(z.array(z.object({
      number: z.int(), title: z.string(), state: z.string(), draft: z.boolean().optional(),
      merged_at: z.string().nullable(), user: z.object({ login: z.string() }).nullable(),
    })).parse(rows).map(row => ({
      number: row.number, title: row.title, author: row.user?.login,
      state: row.merged_at ? "merged" : row.draft && row.state === "open" ? "draft" : row.state,
    })));
  }
});
