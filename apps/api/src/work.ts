import { Router, type ErrorRequestHandler } from "express";
import { Prisma, Status } from "@prisma/client";
import { db } from "./db";
import { requireUser } from "./oauth";
import { requireWorkspace } from "./team";
import { repositories, GitHubError } from "./github";
import { entries } from "./entries";
import { infrastructure } from "./infrastructure";
import { monitoring } from "./monitoring";
import { assistance } from "./assistance";
import { delivery, DeliveryError } from "./delivery";
import { z } from "zod";

export const work = Router();
work.use(["/projects", "/tasks"], requireUser, requireWorkspace);
work.use("/repositories", requireUser, requireWorkspace, repositories);
work.use("/entries", requireUser, requireWorkspace, entries);
work.use("/delivery", requireUser, requireWorkspace, delivery);
work.use("/infrastructure", requireUser, requireWorkspace, infrastructure);
work.use("/monitoring", requireUser, requireWorkspace, monitoring);
work.use("/assistance", requireUser, requireWorkspace, assistance);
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
    where: { workspaceId: res.locals.workspaceId }, orderBy, include: { tasks: { select: { status: true } } }
  });
  res.json(projects.map(({ tasks, ...item }) => ({
    ...item, total: tasks.length, done: tasks.filter(t => t.status === "DONE").length
  })));
});
work.post("/projects", async (req, res) => {
  res.status(201).json(await db.project.create({ data: { ...project.parse(req.body), workspaceId: res.locals.workspaceId } }));
});
work.get("/projects/:id", async (req, res) => {
  res.json(await db.project.findUniqueOrThrow({ where: { id: id.parse(req.params.id), workspaceId: res.locals.workspaceId } }));
});
work.patch("/projects/:id", async (req, res) => {
  const data = project.partial().refine(nonempty).parse(req.body);
  res.json(await db.project.update({ where: { id: id.parse(req.params.id), workspaceId: res.locals.workspaceId }, data }));
});
work.delete("/projects/:id", async (req, res) => {
  const key = id.parse(req.params.id);
  const where = { id: key, workspaceId: res.locals.workspaceId };
  const result = await db.project.deleteMany({ where: {
    ...where, tasks: { none: {} }, entries: { none: {} }, repositories: { none: {} },
    runs: { none: {} }, variables: { none: {} }
  } });
  if (!result.count) {
    await db.project.findUniqueOrThrow({ where });
    res.status(409).json({ error: "Projects with delivery history are retained. Otherwise remove tasks, files, variables and repository links first." });
    return;
  }
  res.sendStatus(204);
});

work.get("/tasks", async (req, res) => {
  const where = task.pick({ projectId: true, status: true }).partial().parse(req.query);
  res.json(await db.task.findMany({ where: { ...where, workspaceId: res.locals.workspaceId }, orderBy }));
});
work.post("/tasks", async (req, res) => {
  res.status(201).json(await db.task.create({ data: { ...task.parse(req.body), workspaceId: res.locals.workspaceId } }));
});
work.get("/tasks/:id", async (req, res) => {
  res.json(await db.task.findUniqueOrThrow({ where: { id: id.parse(req.params.id), workspaceId: res.locals.workspaceId } }));
});
work.patch("/tasks/:id", async (req, res) => {
  const data = task.partial().refine(nonempty).parse(req.body);
  res.json(await db.task.update({ where: { id: id.parse(req.params.id), workspaceId: res.locals.workspaceId }, data }));
});
work.delete("/tasks/:id", async (req, res) => {
  await db.task.delete({ where: { id: id.parse(req.params.id), workspaceId: res.locals.workspaceId } });
  res.sendStatus(204);
});

export const handleError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof GitHubError || error instanceof DeliveryError) {
    res.status(error.status).json({ error: error.message });
  } else if (error instanceof z.ZodError || error.type === "entity.parse.failed") {
    res.status(400).json({ error: "Check the request fields and try again." });
  } else if (error.type === "entity.too.large") {
    res.status(413).json({ error: "Request too large." });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    res.status(404).json({ error: "This record no longer exists." });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const message = req.path.startsWith("/repositories") ? "This repository is already linked to that project."
      : req.path.startsWith("/workspaces") ? "Already a member." : "That project name is already in use.";
    res.status(409).json({ error: message });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    res.status(409).json({ error: req.method === "DELETE"
      ? "Move or delete this project's tasks first." : "Choose an existing project." });
  } else {
    console.error("Workspace request failed", error instanceof Error ? error.name : "Unknown error");
    res.status(503).json({ error: "Workspace unavailable. Try again shortly." });
  }
};
