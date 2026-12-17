import { Router } from "express";
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import type { DeliveryVariable, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";

export class DeliveryError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

const target = z.enum(["staging", "production"]);
const variable = z.strictObject({ target, name: z.string().regex(/^APP_[A-Z0-9_]{1,60}$/) });
const action = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("CI"), repositoryId: z.uuid(), sha: z.string().regex(/^[a-f0-9]{40}$/) }),
  z.strictObject({ kind: z.literal("DEPLOY"), sourceId: z.uuid(), target }),
  z.strictObject({ kind: z.literal("ROLLBACK"), sourceId: z.uuid() }),
]);
type Scope = { workspaceId: string; projectId: string };
type Tx = Prisma.TransactionClient;

// Serialize changes for one project, including approvals, worker claims and key rotation.
async function locked<T>(scope: Scope, operation: (tx: Tx) => Promise<T>) {
  return db.$transaction(async tx => {
    const rows = await tx.$queryRaw<unknown[]>`SELECT id FROM "Project"
      WHERE id = ${scope.projectId}::uuid AND "workspaceId" = ${scope.workspaceId}::uuid FOR UPDATE`;
    if (!rows.length) throw new DeliveryError("Project not found.", 404);
    return operation(tx);
  });
}

const hex = /^[0-9a-f]{64}$/;
function encryptionKey() {
  const key = process.env.DELIVERY_ENCRYPTION_KEY ?? "";
  if (!hex.test(key)) throw new DeliveryError("Configure the delivery encryption key first.", 503);
  return Buffer.from(key, "hex");
}

function context(row: Scope & { target: string; name: string }) {
  return Buffer.from(JSON.stringify([row.workspaceId, row.projectId, row.target, row.name]));
}
function encrypt(row: Scope & z.infer<typeof variable>, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(context(row));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(row: DeliveryVariable) {
  const bytes = Buffer.from(row.encrypted, "base64");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), bytes.subarray(0, 12));
  cipher.setAAD(context(row));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
}

function binding() {
  const { DELIVERY_PROJECT_ID: projectId, DELIVERY_GITHUB_ID: githubId,
    DELIVERY_CI_TOKEN: ci, DELIVERY_RELEASE_TOKEN: release, DELIVERY_ENCRYPTION_KEY: key } = process.env;
  if (!projectId || !z.uuid().safeParse(projectId).success || !githubId || !/^[1-9]\d*$/.test(githubId)
    || !ci || !release || !hex.test(ci) || !hex.test(release) || new Set([ci, release, key]).size !== 3) return;
  return { projectId, githubId, ci, release };
}

export const delivery = Router();
delivery.param("project", (_req, res, next, value) => {
  res.locals.scope = { projectId: z.uuid().parse(value), workspaceId: res.locals.workspaceId };
  next();
});
delivery.get("/:project", async (_req, res) => {
  const scope: Scope = res.locals.scope;
  const project = await db.project.findUniqueOrThrow({
    where: { id: scope.projectId, workspaceId: scope.workspaceId },
    select: {
      repositories: { select: { id: true, fullName: true, githubId: true } },
      runs: { orderBy: { createdAt: "desc" } },
      variables: { select: { name: true, target: true, updatedAt: true }, orderBy: { name: "asc" } },
    },
  });
  const config = binding();
  res.json({ ...project, encryption: hex.test(process.env.DELIVERY_ENCRYPTION_KEY ?? ""),
    workerRepository: config?.projectId === scope.projectId ? config.githubId : null });
});

delivery.put("/:project/variables", async (req, res) => {
  if (res.locals.role !== "OWNER") throw new DeliveryError("Owner access required.", 403);
  const { value, ...input } = variable.extend({
    value: z.string().min(1).max(4096).refine(v => !v.includes("\0")).nullable(),
  }).parse(req.body);
  const scope: Scope = res.locals.scope;
  await locked(scope, async tx => {
    const key = { ...scope, ...input };
    if (await tx.deliveryRun.count({ where: { ...scope, target: input.target,
      state: { in: ["REVIEW", "QUEUED", "RUNNING"] } } }))
      throw new DeliveryError("Finish or cancel pending releases before changing variables.");
    const where = { workspaceId_projectId_target_name: key };
    if (value === null) await tx.deliveryVariable.delete({ where });
    else {
      const encrypted = encrypt(key, value);
      await tx.deliveryVariable.upsert({ where, create: { ...key, encrypted }, update: { encrypted } });
    }
  });
  res.sendStatus(204);
});

delivery.post("/:project/runs", async (req, res) => {
  const scope: Scope = res.locals.scope;
  const input = action.parse(req.body);
  const requester: string = res.locals.userId;
  const run = await locked(scope, async tx => {
    const base = { ...scope, requester, kind: input.kind };
    if (input.kind === "CI") {
      const repo = await tx.repository.findUniqueOrThrow({ where: { ...scope, id: input.repositoryId } });
      if (await tx.deliveryRun.count({ where: { ...scope, githubId: repo.githubId, sha: input.sha,
        kind: "CI", state: { in: ["QUEUED", "RUNNING"] } } }))
        throw new DeliveryError("This commit already has an active pipeline.");
      return tx.deliveryRun.create({ data: { ...base, githubId: repo.githubId, repository: repo.fullName,
        sha: input.sha, target: "ci", state: "QUEUED", queuedAt: new Date() } });
    }
    const source = await tx.deliveryRun.findUniqueOrThrow({ where: { ...scope, id: input.sourceId } });
    if (source.state !== "SUCCEEDED" || (input.kind === "DEPLOY") !== (source.kind === "CI"))
      throw new DeliveryError("Choose a successful source run.");
    const environment = input.kind === "DEPLOY" ? input.target : source.target;
    const destination = { ...scope, target: environment };
    if (await tx.deliveryRun.count({ where: { ...destination, state: { in: ["REVIEW", "QUEUED", "RUNNING"] } } }))
      throw new DeliveryError("This target already has a pending release.");
    const current = await tx.deliveryRun.findFirst({ where: { ...destination, state: "SUCCEEDED" },
      orderBy: { finishedAt: "desc" } });
    if (current?.sha === source.sha && current.githubId === source.githubId)
      throw new DeliveryError("This revision is already deployed.");
    if (input.kind === "ROLLBACK" && current?.githubId !== source.githubId)
      throw new DeliveryError("Choose a previous release of the same repository.");
    return tx.deliveryRun.create({ data: { ...base, githubId: source.githubId, repository: source.repository,
      sha: source.sha, sourceId: source.id, target: environment, state: "REVIEW" } });
  });
  res.status(201).json(run);
});

delivery.post("/:project/runs/:id", async (req, res) => {
  const scope: Scope = res.locals.scope;
  const { decision } = z.strictObject({ decision: z.enum(["approve", "cancel", "abandon"]) }).parse(req.body);
  const id = z.uuid().parse(req.params.id);
  await locked(scope, async tx => {
    const where = { ...scope, id };
    const run = await tx.deliveryRun.findUniqueOrThrow({ where });
    if (res.locals.role !== "OWNER" && !(decision === "cancel" && run.requester === res.locals.userId))
      throw new DeliveryError("Owner access required.", 403);
    if (decision === "approve" && run.state === "REVIEW") {
      await tx.deliveryRun.update({ where, data: { state: "QUEUED", approver: res.locals.userId, queuedAt: new Date() } });
    } else if (decision === "cancel" && ["REVIEW", "QUEUED"].includes(run.state)) {
      await tx.deliveryRun.update({ where, data: { state: "CANCELLED", finishedAt: new Date() } });
    } else if (decision === "abandon" && run.state === "RUNNING") {
      await tx.deliveryRun.update({ where, data: { state: "FAILED", finishedAt: new Date() } });
    } else throw new DeliveryError("Run state changed. Refresh and try again.");
  });
  res.sendStatus(204);
});

// Separate worker identities. A compromised CI agent cannot retrieve release variables.
export const worker = Router();
worker.use(async (req, res, next) => {
  const config = binding();
  const token = req.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const matches = (expected: string) => !!token && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  if (!config || (!matches(config.ci) && !matches(config.release)) || req.get("Origin")) {
    res.sendStatus(401);
    return;
  }
  const project = await db.project.findUniqueOrThrow({ where: { id: config.projectId }, select: { workspaceId: true } });
  res.locals.scope = { ...project, projectId: config.projectId };
  res.locals.filter = { githubId: config.githubId, kind: matches(config.ci) ? "CI" : { not: "CI" } };
  next();
});
worker.post("/claim", async (req, res) => {
  const { buildNumber } = z.strictObject({ buildNumber: z.int().positive().max(2147483647) }).parse(req.body);
  const scope: Scope = res.locals.scope;
  const job = await locked(scope, async tx => {
    const run = await tx.deliveryRun.findFirst({ where: { ...scope, ...res.locals.filter, state: "QUEUED" },
      orderBy: { queuedAt: "asc" } });
    if (!run) return;
    if (run.kind !== "CI" && !run.approver) throw new DeliveryError("Approval required.");
    const variables = run.kind === "CI" ? [] : await tx.deliveryVariable.findMany({ where: { ...scope, target: run.target } });
    const env = Object.fromEntries(variables.map(v => [v.name, decrypt(v)]));
    await tx.deliveryRun.update({ where: { ...scope, id: run.id }, data: { buildNumber, startedAt: new Date(), state: "RUNNING" } });
    return { id: run.id, kind: run.kind, sha: run.sha, target: run.target, githubId: run.githubId, env };
  });
  if (!job) res.sendStatus(204);
  else res.json(job);
});
worker.post("/finish", async (req, res) => {
  const { id, state, buildNumber } = z.strictObject({
    id: z.uuid(), state: z.enum(["FAILED", "SUCCEEDED"]), buildNumber: z.int().positive().max(2147483647),
  }).parse(req.body);
  const changed = await db.deliveryRun.updateMany({ where: {
    ...res.locals.scope, ...res.locals.filter, id, buildNumber, state: "RUNNING",
  }, data: { state, finishedAt: new Date() } });
  if (!changed.count) throw new DeliveryError("No matching running build.");
  res.sendStatus(204);
});
