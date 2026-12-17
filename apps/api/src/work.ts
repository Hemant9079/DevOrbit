import { Router, type ErrorRequestHandler } from "express";
import { Prisma, PrismaClient, Status } from "@prisma/client";
import { z } from "zod";

export const db = new PrismaClient();
export const work = Router();
const id = z.uuid();
const description = z.string().trim().max(2000).optional();
const project = z.strictObject({ name: z.string().trim().min(1).max(100), description });
const task = z.strictObject({
  title: z.string().trim().min(1).max(160), projectId: id, status: z.enum(Status).optional(), description
});
const nonempty = (value: object) => Object.keys(value).length > 0;
const orderBy = { updatedAt: "desc" } as const;

work.get("/projects", async (_req, res) => {
  const projects = await db.project.findMany({
    orderBy, include: { tasks: { select: { status: true } } }
  });
  res.json(projects.map(({ tasks, ...item }) => ({
    ...item, total: tasks.length, done: tasks.filter(t => t.status === "DONE").length
  })));
});
work.post("/projects", async (req, res) => {
  res.status(201).json(await db.project.create({ data: project.parse(req.body) }));
});
work.get("/projects/:id", async (req, res) => {
  res.json(await db.project.findUniqueOrThrow({ where: { id: id.parse(req.params.id) } }));
});
work.patch("/projects/:id", async (req, res) => {
  const data = project.partial().refine(nonempty).parse(req.body);
  res.json(await db.project.update({ where: { id: id.parse(req.params.id) }, data }));
});
work.delete("/projects/:id", async (req, res) => {
  const key = id.parse(req.params.id);
  const result = await db.project.deleteMany({ where: { id: key, tasks: { none: {} } } });
  if (!result.count) {
    await db.project.findUniqueOrThrow({ where: { id: key } });
    res.status(409).json({ error: "Move or delete this project's tasks first." });
    return;
  }
  res.sendStatus(204);
});

work.get("/tasks", async (req, res) => {
  const where = task.pick({ projectId: true, status: true }).partial().parse(req.query);
  res.json(await db.task.findMany({ where, orderBy }));
});
work.post("/tasks", async (req, res) => {
  res.status(201).json(await db.task.create({ data: task.parse(req.body) }));
});
work.get("/tasks/:id", async (req, res) => {
  res.json(await db.task.findUniqueOrThrow({ where: { id: id.parse(req.params.id) } }));
});
work.patch("/tasks/:id", async (req, res) => {
  const data = task.partial().refine(nonempty).parse(req.body);
  res.json(await db.task.update({ where: { id: id.parse(req.params.id) }, data }));
});
work.delete("/tasks/:id", async (req, res) => {
  await db.task.delete({ where: { id: id.parse(req.params.id) } });
  res.sendStatus(204);
});

export const handleError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof z.ZodError || error.type === "entity.parse.failed") {
    res.status(400).json({ error: "Check the request fields and try again." });
  } else if (error.type === "entity.too.large") {
    res.status(413).json({ error: "Request too large." });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    res.status(404).json({ error: "This record no longer exists." });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    res.status(409).json({ error: "That project name is already in use." });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    res.status(409).json({ error: req.method === "DELETE"
      ? "Move or delete this project's tasks first." : "Choose an existing project." });
  } else {
    console.error("Workspace request failed", error instanceof Error ? error.name : "Unknown error");
    res.status(503).json({ error: "Workspace unavailable. Try again shortly." });
  }
};
