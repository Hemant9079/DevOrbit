import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "./db";

const cutoff = () => new Date(Date.now() - 7 * 86400000);
const levels = z.enum(["DEBUG", "INFO", "WARN", "ERROR"]);
const label = z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9][a-zA-Z0-9 _.:/-]*$/);
const log = z.strictObject({
  service: label, level: levels, message: z.string().trim().min(1).max(1000),
});
const nagios = z.strictObject({ host: label, service: label, state: z.int().min(0).max(3) });
const states = ["OK", "WARNING", "CRITICAL", "UNKNOWN"] as const;
type Scope = { projectId: string; workspaceId: string };
type Reading = { source: "HTTP" | "Nagios"; service: string; status: typeof states[number]; detail: string };

function projectId() {
  return z.uuid().safeParse(process.env.MONITOR_PROJECT_ID).data;
}
function credential(kind: "logs" | "nagios") {
  const { MONITOR_LOG_TOKEN: logs, MONITOR_NAGIOS_TOKEN: nagios } = process.env;
  const key = kind === "logs" ? logs : nagios;
  if (!key || !/^[a-f0-9]{64}$/.test(key) || logs === nagios ||
    [process.env.DELIVERY_RELEASE_TOKEN, process.env.DELIVERY_CI_TOKEN, process.env.DELIVERY_ENCRYPTION_KEY].includes(key)) return;
  return key;
}

// Drop entire sensitive messages so quoted, multiline and nested values never leak fragments.
export function redact(value: string) {
  const sensitive = /authorization|bearer|cookie|pass(?:word|wd)|secret|token|api[-_ ]?key|private[-_ ]?key|credential|session[-_ ]?id|:\/\/|[?&]\w+=|[\w.+-]+@[\w.-]+|[a-z0-9_+/=-]{32,}/i;
  return sensitive.test(value) ? "[redacted]" : value.replace(/\p{Cc}/gu, " ");
}

async function record(scope: Scope, reading: Reading) {
  await db.$transaction(async tx => {
    const { projectId, workspaceId } = scope;
    // Concurrent reports must agree on whether this is a new incident.
    await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${projectId}::uuid AND "workspaceId" = ${workspaceId}::uuid FOR UPDATE`;
    const key = { ...scope, source: reading.source, service: reading.service };
    const where = { workspaceId_projectId_source_service: key };
    const previous = await tx.monitorCheck.findUnique({ where });
    const checkedAt = new Date();
    const changed = previous?.status !== reading.status || previous.checkedAt < cutoff();
    const data = {
      ...reading, checkedAt,
      ...(changed ? { openedAt: reading.status === "OK" ? null : checkedAt, acknowledgedAt: null, acknowledgedBy: null } : {}),
    };
    await tx.monitorCheck.upsert({ where, create: { ...scope, ...data }, update: data });
    if (changed) await tx.monitorLog.create({ data: {
      ...scope, service: reading.service, level: reading.status === "OK" ? "INFO" : reading.status === "CRITICAL" ? "ERROR" : "WARN",
      message: reading.source + " · " + reading.status + " · " + reading.detail,
    } });
  });
}

export const telemetry = Router();
telemetry.post("/:kind", async (req, res) => {
  const kind = z.enum(["logs", "nagios"]).parse(req.params.kind);
  const id = projectId();
  const key = credential(kind);
  const token = req.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!id || !key || !token || req.get("Origin") || !timingSafeEqual(Buffer.from(token), Buffer.from(key))) {
    res.sendStatus(401);
    return;
  }
  const project = await db.project.findUniqueOrThrow({ where: { id }, select: { workspaceId: true } });
  const scope = { ...project, projectId: id };
  if (kind === "logs") {
    const entries = z.array(log).min(1).max(50).parse(req.body);
    await db.monitorLog.createMany({ data: entries.map(entry => ({
      ...scope, level: entry.level, service: redact(entry.service), message: redact(entry.message),
    })) });
  } else {
    const input = nagios.parse(req.body);
    const service = input.host + " / " + input.service;
    if (service.length > 80 || redact(service) !== service) {
      res.status(400).json({ error: "Use short, non-sensitive Nagios identifiers." });
      return;
    }
    await record(scope, { source: "Nagios", service, status: states[input.state], detail: "Service state " + input.state });
  }
  res.sendStatus(204);
});

export async function sampleHealth() {
  const id = projectId();
  const endpoint = process.env.MONITOR_HEALTH_URL;
  if (!id || !endpoint) return;
  const project = await db.project.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!project) return;
  const url = URL.parse(endpoint);
  const reading: Reading = { source: "HTTP", service: "Health endpoint", status: "UNKNOWN", detail: "Invalid endpoint configuration" };
  if (url && !url.username && !url.password && !url.search && !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
    try {
      const start = performance.now();
      const result = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      reading.status = result.ok ? "OK" : "CRITICAL";
      reading.detail = "HTTP " + result.status + " · " + Math.round(performance.now() - start) + " ms";
      await result.body?.cancel();
    } catch {
      reading.status = "CRITICAL";
      reading.detail = "Endpoint unreachable or timed out";
    }
  }
  await record({ ...project, projectId: id }, reading);
}

export async function purgeExpired() {
  const before = cutoff();
  await db.monitorLog.deleteMany({ where: { receivedAt: { lt: before } } });
  await db.monitorCheck.deleteMany({ where: { checkedAt: { lt: before } } });
}

export function startMonitoring() {
  function schedule(task: () => Promise<void>, interval: number) {
    async function tick() {
      try { await task(); }
      catch { console.error("Monitoring task failed", task.name); }
      finally { setTimeout(tick, interval).unref(); }
    }
    void tick();
  }
  schedule(sampleHealth, 60000);
  schedule(purgeExpired, 3600000);
}

export const monitoring = Router();
monitoring.get("/:project", async (req, res) => {
  const id = z.uuid().parse(req.params.project);
  const scope = { projectId: id, workspaceId: res.locals.workspaceId as string };
  await db.project.findUniqueOrThrow({ where: { id, workspaceId: scope.workspaceId }, select: { id: true } });
  const { level, service, page } = z.strictObject({
    level: levels.optional(), service: z.string().trim().min(1).max(80).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  }).parse(req.query);
  const since = cutoff();
  const [checks, logs] = await Promise.all([
    db.monitorCheck.findMany({ where: { ...scope, checkedAt: { gte: since } }, orderBy: { service: "asc" } }),
    db.monitorLog.findMany({ where: { ...scope, receivedAt: { gte: since }, level,
      service: service ? { contains: service, mode: "insensitive" } : undefined },
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }], take: 51, skip: (page - 1) * 50 }),
  ]);
  const bound = id === projectId();
  res.json({
    sources: { http: bound && !!process.env.MONITOR_HEALTH_URL, nagios: bound && !!credential("nagios"), logs: bound && !!credential("logs") },
    checks: checks.map(check => ({ ...check, stale: Date.now() - check.checkedAt.getTime() > (check.source === "HTTP" ? 180000 : 900000) })),
    logs: logs.slice(0, 50), more: logs.length > 50 && page < 10000,
  });
});

monitoring.post("/:project/alerts/:id/acknowledge", async (req, res) => {
  const { openedAt } = z.strictObject({ openedAt: z.iso.datetime() }).parse(req.body);
  const updated = await db.monitorCheck.updateMany({
    where: { workspaceId: res.locals.workspaceId, projectId: z.uuid().parse(req.params.project),
      id: z.uuid().parse(req.params.id), openedAt: new Date(openedAt), acknowledgedAt: null, checkedAt: { gte: cutoff() } },
    data: { acknowledgedBy: res.locals.userId, acknowledgedAt: new Date() },
  });
  if (!updated.count) { res.status(409).json({ error: "Alert changed or unavailable. Refresh monitoring." }); return; }
  res.sendStatus(204);
});
