import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, createHash, randomInt } from "node:crypto";
import { once } from "node:events";
import test from "node:test";

test("project and task lifecycle against migrated PostgreSQL", async t => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url && new URL(url).pathname.endsWith("_test") && url !== process.env.DATABASE_URL,
    "Set TEST_DATABASE_URL to a separate database ending in _test");
  process.env.DATABASE_URL = url;
  const site = "http://127.0.0.1:3000";
  process.env.APP_ORIGIN = site;
  for (const key of ["GITHUB", "GOOGLE"]) {
    process.env[key + "_CLIENT_ID"] = randomUUID();
    process.env[key + "_CLIENT_SECRET"] = randomUUID();
  }
  const { app } = await import("../src/app");
  const { db } = await import("../src/db");
  const server = app.listen(0, "127.0.0.1");
  const name = randomUUID();
  const githubId = randomInt(1, 1000000000);
  const userIds: string[] = [];
  const workspaceIds: string[] = [];
  t.after(async () => {
    server.close();
    const where = { workspaceId: { in: workspaceIds } };
    await db.task.deleteMany({ where });
    await db.project.deleteMany({ where });
    await db.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const http = globalThis.fetch;
  let challenge = "";
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (["https://github.com/login/oauth/access_token", "https://oauth2.googleapis.com/token"].includes(url)) {
      const body = options.body as URLSearchParams;
      assert.equal(createHash("sha256").update(body.get("code_verifier")!).digest("base64url"), challenge);
      return Response.json({ access_token: randomUUID() });
    }
    if (url === "https://api.github.com/user") return Response.json({ id: githubId, login: name });
    if (url === "https://openidconnect.googleapis.com/v1/userinfo") return Response.json({ sub: String(githubId), name });
    throw new Error("Unexpected provider URL");
  });
  async function login(provider: string) {
    const start = await http(origin + "/auth/" + provider + "/start", { redirect: "manual" });
    const target = new URL(start.headers.get("location")!);
    const flow = start.headers.get("set-cookie")!.split(";")[0];
    challenge = target.searchParams.get("code_challenge")!;
    const state = target.searchParams.get("state");
    const callback = origin + "/auth/" + provider + "/callback?code=test&state=" + state;
    const options = { redirect: "manual", headers: { Cookie: flow } } as const;
    assert.match((await http(callback + "x", options)).headers.get("location")!, /failed/);
    const success = await http(callback, options);
    assert.equal(success.headers.get("location"), site + "/");
    assert.match((await http(callback, options)).headers.get("location")!, /failed/);
    const session = success.headers.getSetCookie().find(c => c.startsWith("devorbit="))!;
    assert.match(session, /HttpOnly/);
    assert.match(session, /SameSite=Lax/);
    const cookie = session.split(";")[0];
    const user = await (await http(origin + "/auth/session", { headers: { cookie } })).json();
    userIds.push(user.id);
    assert.equal(user.memberships[0].role, "OWNER");
    const workspace = user.memberships[0].workspace.id;
    workspaceIds.push(workspace);
    return { cookie, id: user.id, workspace };
  }
  assert.equal((await http(origin + "/projects")).status, 401);
  const owner = await login("github");
  const member = await login("google");
  assert.notEqual(owner.id, member.id);
  let cookie = owner.cookie;
  let workspace = owner.workspace;

  async function request(path: string, method = "GET", status = 200, data?: object) {
    const response = await http(origin + path, {
      method, headers: { "Content-Type": "application/json", Origin: site, Cookie: cookie,
        "X-Workspace-Id": workspace }, body: JSON.stringify(data),
    });
    assert.equal(response.status, status, method + " " + path);
    if (status !== 204) return response.json();
  }
  await request("/projects", "POST", 400, { name: " " });
  const p = await request("/projects", "POST", 201, { name });
  await request("/projects", "POST", 409, { name });
  const projectPath = "/projects/" + p.id;
  await request(projectPath, "PATCH", 200, { description: "Planning" });
  assert.equal((await request(projectPath)).description, "Planning");
  await request("/tasks", "POST", 409, { title: "Missing", projectId: randomUUID() });
  const task = await request("/tasks", "POST", 201, { title: "Verify", projectId: p.id });
  const path = "/tasks/" + task.id;
  assert.equal((await request(path)).status, "TODO");
  await request(path, "PATCH", 400, { status: "INVALID" });
  await request(path, "PATCH", 200, { status: "DONE", title: "Checked" });
  assert.equal((await request("/tasks?status=DONE&projectId=" + p.id))[0].title, "Checked");
  const summary = (await request("/projects")).find((item: {id:string}) => item.id === p.id);
  assert.deepEqual([summary.done, summary.total], [1, 1]);
  await request(projectPath, "DELETE", 409);
  const members = "/workspaces/members";
  const target = members + "/" + member.id;
  assert.equal((await http(origin + "/auth/logout", {
    method: "POST", headers: { Cookie: cookie, Origin: "https://invalid.example" }
  })).status, 403);
  cookie = member.cookie;
  await request(projectPath, "GET", 403);
  workspace = member.workspace;
  await request(projectPath, "GET", 404);
  await request(path, "PATCH", 404, { title: "Wrong workspace" });
  await request("/tasks", "POST", 409, { title: "Cross-workspace", projectId: p.id });
  const other = await request("/projects", "POST", 201, { name });
  workspace = owner.workspace;
  cookie = owner.cookie;
  await request(path, "PATCH", 409, { projectId: other.id });
  await request(members, "POST", 201, { userId: member.id, role: "VIEWER" });
  await request(members + "/" + owner.id, "DELETE", 404);
  cookie = member.cookie;
  await request(projectPath);
  await request(path, "DELETE", 403);
  await request(target, "PATCH", 403, { role: "EDITOR" });
  cookie = owner.cookie;
  await request(target, "PATCH", 200, { role: "EDITOR" });
  cookie = member.cookie;
  await request(path, "PATCH", 200, { status: "IN_PROGRESS" });
  await request(target, "DELETE", 403);
  cookie = owner.cookie;
  await request(target, "DELETE", 204);
  cookie = member.cookie;
  await request(projectPath, "GET", 403);
  await request("/auth/logout", "POST", 204);
  await request("/auth/session", "GET", 401);
  cookie = owner.cookie;
  await request(path, "DELETE", 204);
  await request(path, "GET", 404);
  await request(projectPath, "DELETE", 204);
  await request(projectPath, "GET", 404);
  await db.session.updateMany({ where: { userId: owner.id }, data: { expiresAt: new Date(0) } });
  await request("/auth/session", "GET", 401);
});
