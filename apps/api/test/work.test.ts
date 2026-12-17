import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";

test("project and task lifecycle against migrated PostgreSQL", async t => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url && new URL(url).pathname.endsWith("_test") && url !== process.env.DATABASE_URL,
    "Set TEST_DATABASE_URL to a separate database ending in _test");
  process.env.DATABASE_URL = url;
  const { app } = await import("../src/app");
  const { db } = await import("../src/work");
  const server = app.listen(0, "127.0.0.1");
  const name = randomUUID();
  t.after(async () => {
    server.close();
    await db.task.deleteMany({ where: { project: { name } } });
    await db.project.deleteMany({ where: { name } });
    await db.$disconnect();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;

  async function request(path: string, method = "GET", status = 200, data?: object) {
    const response = await fetch(origin + path, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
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
  await request(path, "DELETE", 204);
  await request(path, "GET", 404);
  await request(projectPath, "DELETE", 204);
  await request(projectPath, "GET", 404);
});
