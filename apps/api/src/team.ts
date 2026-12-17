import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { db } from "./db";
import { requireUser } from "./oauth";

export const requireWorkspace: RequestHandler = async (req, res, next) => {
  const workspaceId = z.uuid().parse(req.get("X-Workspace-Id"));
  const userId = res.locals.userId;
  const member = await db.membership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!member || (member.role === "VIEWER" && !["GET", "HEAD"].includes(req.method))) {
    res.status(403).json({ error: "You do not have access to this operation." });
    return;
  }
  res.locals.workspaceId = workspaceId;
  res.locals.role = member.role;
  next();
};

export const team = Router();
team.use(requireUser);
team.post("/", async (req, res) => {
  const { name } = z.strictObject({ name: z.string().trim().min(1).max(100) }).parse(req.body);
  const workspace = await db.workspace.create({
    data: { name, memberships: { create: { userId: res.locals.userId, role: "OWNER" } } }
  });
  res.status(201).json(workspace);
});
team.use("/members", requireWorkspace);
team.get("/members", async (_req, res) => {
  res.json(await db.membership.findMany({
    where: { workspaceId: res.locals.workspaceId },
    select: { role: true, user: { select: { id: true, name: true, provider: true } } },
    orderBy: { joinedAt: "asc" },
  }));
});

const role = z.enum(["EDITOR", "VIEWER"]);
team.use("/members", (req, res, next) => {
  if (res.locals.role !== "OWNER") {
    res.status(403).json({ error: "Only owners can manage members." });
    return;
  }
  next();
});
team.post("/members", async (req, res) => {
  const data = z.strictObject({ userId: z.uuid(), role }).parse(req.body);
  await db.user.findUniqueOrThrow({ where: { id: data.userId } });
  res.status(201).json(await db.membership.create({
    data: { ...data, workspaceId: res.locals.workspaceId },
  }));
});
team.patch("/members/:id", async (req, res) => {
  const userId = z.uuid().parse(req.params.id);
  const data = z.strictObject({ role }).parse(req.body);
  const workspaceId = res.locals.workspaceId;
  res.json(await db.membership.update({
    where: { workspaceId_userId: { workspaceId, userId }, role: { not: "OWNER" } }, data,
  }));
});
team.delete("/members/:id", async (req, res) => {
  const userId = z.uuid().parse(req.params.id);
  const workspaceId = res.locals.workspaceId;
  await db.membership.delete({
    where: { workspaceId_userId: { workspaceId, userId }, role: { not: "OWNER" } },
  });
  res.sendStatus(204);
});
