import { Router } from "express";
import { z } from "zod";
import { db } from "./db";

const item = z.strictObject({ text: z.string().trim().min(1).max(240), done: z.boolean() });
const content = z.strictObject({
  title: z.string().trim().min(1).max(160),
  body: z.string().max(20000),
  items: z.array(item).max(100),
});
const kind = z.enum(["DOCUMENT", "CHECKLIST"]);
const version = z.int().positive();
const target = z.uuid().nullable();

function validate(data: z.infer<typeof content>, type: string, projectId: string | null) {
  if (type === "DOCUMENT") {
    z.string().trim().min(1).parse(data.body);
    z.array(item).max(0).parse(data.items);
  } else {
    z.array(item).min(1).parse(data.items);
    if (!projectId) data.items = data.items.map(row => ({ ...row, done: false }));
  }
  return data;
}

export const entries = Router();

entries.get("/", async (req, res) => {
  const { projectId } = z.strictObject({ projectId: z.uuid().optional() }).parse(req.query);
  res.json(await db.entry.findMany({
    where: { workspaceId: res.locals.workspaceId, projectId: projectId ?? null },
    orderBy: { updatedAt: "desc" },
  }));
});

entries.post("/", async (req, res) => {
  const { projectId, kind: type, ...fields } = content.extend({ projectId: target, kind }).parse(req.body);
  const data = validate(fields, type, projectId);
  res.status(201).json(await db.entry.create({
    data: { ...data, projectId, kind: type, workspaceId: res.locals.workspaceId },
  }));
});

// Copy in one operation. Later changes never propagate between templates and projects.
entries.post("/:id/copy", async (req, res) => {
  const workspaceId = res.locals.workspaceId;
  const { projectId, title } = z.strictObject({ projectId: target, title: content.shape.title }).parse(req.body);
  const source = await db.entry.findUniqueOrThrow({ where: { id: z.uuid().parse(req.params.id), workspaceId } });
  const items = z.array(item).parse(source.items).map(row => ({ ...row, done: false }));
  res.status(201).json(await db.entry.create({
    data: { workspaceId, projectId, title, kind: source.kind, body: source.body, items },
  }));
});

entries.put("/:id", async (req, res) => {
  const where = { id: z.uuid().parse(req.params.id), workspaceId: res.locals.workspaceId };
  const { version: expected, ...fields } = content.extend({ version }).parse(req.body);
  const existing = await db.entry.findUniqueOrThrow({ where });
  const data = validate(fields, existing.kind, existing.projectId);
  const [updated] = await db.entry.updateManyAndReturn({
    where: { ...where, version: expected }, data: { ...data, version: { increment: 1 } },
  });
  if (!updated) {
    res.status(409).json({ error: "This entry changed. Copy your edits and reload before saving." });
    return;
  }
  res.json(updated);
});

entries.delete("/:id", async (req, res) => {
  const { version: expected } = z.strictObject({ version }).parse(req.body);
  const where = { id: z.uuid().parse(req.params.id), workspaceId: res.locals.workspaceId };
  const result = await db.entry.deleteMany({ where: { ...where, version: expected } });
  if (!result.count) {
    await db.entry.findUniqueOrThrow({ where });
    res.status(409).json({ error: "This entry changed. Reload before deleting." });
    return;
  }
  res.sendStatus(204);
});
