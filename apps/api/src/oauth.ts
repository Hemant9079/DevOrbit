import { createHash, randomBytes } from "node:crypto";
import { parse } from "cookie";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { db } from "./db";

const origin = new URL(process.env.APP_ORIGIN || "http://127.0.0.1:3000");
if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["127.0.0.1", "localhost"].includes(origin.hostname))) {
  throw new Error("APP_ORIGIN requires HTTPS outside loopback");
}
const secure = origin.protocol === "https:";
const options = { httpOnly: true, secure, sameSite: "lax", path: "/" } as const;
const sessionKey = secure ? "__Host-devorbit" : "devorbit";
const flowKey = sessionKey + "-flow";
const random = () => randomBytes(32).toString("base64url");
const digest = (s: string) => createHash("sha256").update(s).digest("base64url");
const cookies = (req: Request) => parse(req.headers.cookie || "");
const lifetime = 7 * 86400000;
const flowLifetime = 600000;

const providers = {
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    profile: "https://api.github.com/user",
    scope: "read:user",
  },
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    profile: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid profile",
  },
};
const providerName = z.enum(["github", "google"]);
type Provider = z.infer<typeof providerName>;
function config(provider: Provider) {
  if (process.env.PREVIEW_GITHUB_IDS !== undefined && provider !== "github") return null;
  const id = process.env[provider.toUpperCase() + "_CLIENT_ID"]?.trim();
  const secret = process.env[provider.toUpperCase() + "_CLIENT_SECRET"]?.trim();
  if (!id || !secret) return null;
  return { id, secret, callback: origin.origin + "/api/auth/" + provider + "/callback" };
}

async function identity(provider: Provider, code: string, verifier: string) {
  const client = config(provider);
  if (!client) throw new Error("Provider unavailable");
  const urls = providers[provider];
  const token = await fetch(urls.token, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id: client.id, client_secret: client.secret, redirect_uri: client.callback,
      code, code_verifier: verifier, grant_type: "authorization_code",
    }),
  });
  if (!token.ok) throw new Error("Token exchange failed");
  const { access_token } = z.object({ access_token: z.string().min(1) }).parse(await token.json());
  const profile = await fetch(urls.profile, {
    redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + access_token, Accept: "application/json" },
  });
  if (!profile.ok) throw new Error("Profile unavailable");
  const data = await profile.json();
  if (provider === "github") {
    const user = z.object({ id: z.int().positive(), login: z.string().min(1) }).parse(data);
    return { subject: String(user.id), name: user.login };
  }
  const user = z.object({ sub: z.string().min(1), name: z.string().optional() }).parse(data);
  return { subject: user.sub, name: user.name || "Google user" };
}

export const protectWrites: RequestHandler = (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("Origin") !== origin.origin) {
    res.status(403).json({ error: "Invalid request origin." });
    return;
  }
  next();
};

function canAccessPreview(provider: string, subject: string) {
  const allowed = process.env.PREVIEW_GITHUB_IDS;
  return allowed === undefined || (provider === "github" && allowed.split(",").includes(subject));
}

export const requireUser: RequestHandler = async (req, res, next) => {
  const token = cookies(req)[sessionKey];
  const session = token && await db.session.findUnique({
    where: { digest: digest(token), expiresAt: { gt: new Date() } },
    select: { userId: true, user: { select: { provider: true, subject: true } } },
  });
  if (!session || !canAccessPreview(session.user.provider, session.user.subject)) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }
  res.locals.userId = session.userId;
  next();
};

export const auth = Router();
auth.get("/providers", (_req, res) => {
  res.json({ github: !!config("github"), google: !!config("google") });
});
auth.get("/:provider/start", async (req, res) => {
  const provider = providerName.parse(req.params.provider);
  const client = config(provider);
  if (!client) {
    res.status(503).json({ error: "Sign-in provider is not configured." });
    return;
  }
  const state = random();
  const verifier = random();
  await db.oAuthFlow.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  await db.oAuthFlow.create({ data: {
    digest: digest(provider + state + verifier), expiresAt: new Date(Date.now() + flowLifetime)
  } });
  const params = new URLSearchParams({
    response_type: "code", client_id: client.id, redirect_uri: client.callback,
    scope: providers[provider].scope, state, code_challenge: digest(verifier), code_challenge_method: "S256",
  });
  res.cookie(flowKey, verifier, { ...options, maxAge: flowLifetime });
  res.redirect(providers[provider].authorize + "?" + params);
});

auth.get("/:provider/callback", async (req, res) => {
  const provider = providerName.parse(req.params.provider);
  const verifier = cookies(req)[flowKey];
  const { state, code } = req.query;
  const failure = origin.origin + "/?signin=failed";
  res.set("Referrer-Policy", "no-referrer");
  if (!verifier || typeof state !== "string" || state.length !== 43) return res.redirect(failure);
  const used = await db.oAuthFlow.deleteMany({ where: {
    digest: digest(provider + state + verifier), expiresAt: { gt: new Date() },
  } });
  if (!used.count) return res.redirect(failure);
  res.clearCookie(flowKey, options);
  if (!code || typeof code !== "string") return res.redirect(failure);
  try {
    const { subject, name } = await identity(provider, code, verifier);
    if (!canAccessPreview(provider, subject)) return res.redirect(failure);
    const token = random();
    const previous = cookies(req)[sessionKey];
    await db.$transaction(async tx => {
      const user = await tx.user.upsert({
        where: { provider_subject: { provider, subject } }, update: { name },
        create: { provider, subject, name, memberships: { create: {
          role: "OWNER", workspace: { create: { name: "Personal workspace" } }
        } } },
      });
      await tx.session.deleteMany({ where: { OR: [
        { expiresAt: { lte: new Date() } }, ...(previous ? [{ digest: digest(previous) }] : []),
      ] } });
      await tx.session.create({ data: {
        userId: user.id, digest: digest(token), expiresAt: new Date(Date.now() + lifetime),
      } });
    });
    res.cookie(sessionKey, token, { ...options, maxAge: lifetime });
    res.redirect(origin.origin + "/");
  } catch {
    res.redirect(failure);
  }
});

auth.get("/session", requireUser, async (_req, res) => {
  const user = await db.user.findUniqueOrThrow({
    where: { id: res.locals.userId },
    select: { id: true, provider: true, name: true, memberships: {
      orderBy: { joinedAt: "asc" },
      select: { role: true, workspace: { select: { id: true, name: true } } }
    } }
  });
  res.json(user);
});
auth.post("/logout", async (req, res) => {
  const token = cookies(req)[sessionKey];
  if (token) await db.session.deleteMany({ where: { digest: digest(token) } });
  res.clearCookie(sessionKey, options);
  res.sendStatus(204);
});
