import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, createHash, randomInt } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { writeFile, unlink, mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The inventory module also imports the shared Prisma client. Bind it before any application import.
const testUrl = process.env.TEST_DATABASE_URL;
assert.ok(testUrl, "Set TEST_DATABASE_URL to a separate database ending in _test");
const testDatabase = decodeURIComponent(new URL(testUrl).pathname.slice(1));
const developmentUrl = process.env.DATABASE_URL;
assert.ok(testDatabase.endsWith("_test") &&
  (!developmentUrl || testDatabase !== decodeURIComponent(new URL(developmentUrl).pathname.slice(1))),
  "Use a distinct test database name ending in _test");
process.env.DATABASE_URL = testUrl;

test("read-only inventory filters, schema validation and redaction", async () => {
  const { inventory } = await import("../src/infrastructure");
  const project = randomUUID();
  const docker = await inventory("docker", project, "true", async (command, args) => {
    assert.equal(command, "docker");
    assert.equal(args[1], "ls");
    assert.ok(args.includes("label=devorbit.project=" + project));
    return JSON.stringify(args[0] === "image"
      ? { Repository: "fixture", Tag: "v1", ID: "123", Size: "5MB" }
      : { Names: "web", State: "running", Image: "fixture:v1", Command: "private", Labels: "private" });
  });
  assert.equal(docker[0].state, "running");
  assert.equal(docker[1].name, "fixture:v1");
  assert.ok(!JSON.stringify(docker).includes("private"));
  const aws = await inventory("aws", project, "us-east-1", async (command, args) => {
    assert.equal(command, "aws");
    assert.equal(args[1], "describe-instances");
    assert.ok(args.includes("Name=tag:devorbit.project,Values=" + project));
    return JSON.stringify([["i-123", "t3.micro", "stopped"]]);
  });
  assert.equal(aws[0].state, "stopped");
  await assert.rejects(inventory("aws", project, "us-east-1", async () => "invalid"));
  const terraform = await inventory("terraform", project, tmpdir(), async (command, args) => {
    assert.equal(command, "terraform");
    assert.deepEqual(args, ["state", "list"]);
    return 'module.web[0].aws_instance.app["private"]';
  });
  assert.equal(terraform[0].name, "module.web[*].aws_instance.app[*]");
});

test("workspace, source, documents and delivery lifecycle against migrated PostgreSQL", async t => {
  const site = "http://127.0.0.1:3000";
  process.env.APP_ORIGIN = site;
  delete process.env.PREVIEW_GITHUB_IDS;
  for (const key of ["GITHUB", "GOOGLE"]) {
    process.env[key + "_CLIENT_ID"] = randomUUID();
    process.env[key + "_CLIENT_SECRET"] = randomUUID();
  }
  const { app } = await import("../src/app");
  const { db } = await import("../src/db");
  const [connected] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(connected.name, testDatabase, "Refusing to write outside the dedicated test database");
  const name = randomUUID();
  const githubId = randomInt(1, 1000000000);
  const userIds: string[] = [];
  const workspaceIds: string[] = [];
  const keyFile = join(tmpdir(), name + ".pem");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  await writeFile(keyFile, privateKey.export({ format: "pem", type: "pkcs8" }), { flag: "wx", mode: 0o600 });
  process.env.GITHUB_APP_KEY_FILE = keyFile;
  process.env.GITHUB_APP_INSTALLATION_ID = "123";
  process.env.GITHUB_APP_CLIENT_ID = randomUUID();
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await unlink(keyFile);
    const where = { workspaceId: { in: workspaceIds } };
    await db.deliveryRun.deleteMany({ where });
    await db.deliveryVariable.deleteMany({ where });
    await db.entry.deleteMany({ where });
    await db.repository.deleteMany({ where });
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
  const outbound: { input: string; store: boolean; model: string }[] = [];
  let providerFails = false;
  let challenge = "";
  const sample = { id: 99, full_name: "fixture/public", private: false };
  const restricted = { id: 100, full_name: "fixture/private", private: true };
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://api.openai.com/v1/responses") {
      const payload = JSON.parse(String(options.body));
      assert.equal(options.redirect, "error");
      assert.equal(new Headers(options.headers).get("Authorization"), "Bearer " + process.env.OPENAI_API_KEY);
      assert.deepEqual(Object.keys(payload).sort(), ["input", "instructions", "max_output_tokens", "model", "store"]);
      outbound.push(payload);
      if (providerFails) return new Response("private provider diagnostic", { status: 429 });
      return Response.json({ status: "completed", output: [{ type: "message",
        content: [{ type: "output_text", text: "Check available disk space." }] }] });
    }
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/fixture-health") {
      assert.equal(options.redirect, "manual");
      return new Response("sensitive body", { status: 503 });
    }
    if (pathname === "/app/installations/123/access_tokens") {
      const permissions = JSON.parse(String(options.body));
      assert.deepEqual(permissions.permissions, { contents: "read", pull_requests: "read" });
      if (permissions.repository_ids) assert.deepEqual(permissions.repository_ids, [100]);
      return Response.json({ token: randomUUID() });
    }
    if (pathname === "/installation/repositories") return Response.json({ repositories: [restricted] });
    if (pathname === "/users/fixture/repos") return Response.json([sample]);
    if (pathname === "/repos/fixture/limited") return new Response(null, { status: 429, headers: { "retry-after": "90" } });
    if (pathname === "/repos/fixture/public") return Response.json(sample);
    if (pathname === "/repos/fixture/private") {
      assert.ok(new Headers(options.headers).get("Authorization"));
      return Response.json(restricted);
    }
    if (pathname.endsWith("/branches")) return Response.json([{ name: "main", protected: true }]);
    if (pathname.endsWith("/pulls")) return Response.json([{ number: 2, title: "Fix", user: null, merged_at: "today", state: "closed" }]);
    if (pathname.endsWith("/commits")) {
      assert.equal(searchParams.get("sha"), "feature/a");
      return Response.json([{ sha: "a".repeat(40), commit: { message: "Test", author: null } }]);
    }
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
  process.env.PREVIEW_GITHUB_IDS = String(githubId);
  const owner = await login("github");
  assert.equal((await http(origin + "/auth/google/start", { redirect: "manual" })).status, 503);
  process.env.PREVIEW_GITHUB_IDS = String(githubId + 1);
  const ownerSession = () => http(origin + "/auth/session", { headers: { cookie: owner.cookie } });
  assert.equal((await ownerSession()).status, 401);
  const deniedStart = await http(origin + "/auth/github/start", { redirect: "manual" });
  const deniedTarget = new URL(deniedStart.headers.get("location")!);
  challenge = deniedTarget.searchParams.get("code_challenge")!;
  const denied = await http(origin + "/auth/github/callback?code=test&state=" + deniedTarget.searchParams.get("state"), {
    redirect: "manual", headers: { cookie: deniedStart.headers.get("set-cookie")!.split(";")[0] },
  });
  assert.match(denied.headers.get("location")!, /failed/);
  assert.ok(!denied.headers.getSetCookie().some(cookie => cookie.startsWith("devorbit=")));
  delete process.env.PREVIEW_GITHUB_IDS;
  process.env.GITHUB_APP_WORKSPACE_ID = owner.workspace;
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
  const infra = "/infrastructure/" + p.id + "/";
  const folder = await mkdtemp(join(tmpdir(), "devorbit-playbooks-"));
  const file = join(folder, "site.yml");
  await writeFile(file, "private contents");
  t.after(async () => { await unlink(file); await rmdir(folder); });
  process.env.INFRA_PROJECT_ID = randomUUID();
  process.env.INFRA_ANSIBLE_DIR = folder;
  assert.equal((await request(infra + "ansible")).configured, false);
  process.env.INFRA_PROJECT_ID = p.id;
  process.env.INFRA_TERRAFORM_DIR = "relative";
  const unavailable = await request(infra + "terraform", "GET", 502);
  assert.ok(!JSON.stringify(unavailable).includes("relative"));
  const snapshot = await request(infra + "ansible");
  assert.equal(snapshot.resources[0].name, "site.yml");
  assert.ok(!JSON.stringify(snapshot).includes("private contents"));
  await request(infra + "unknown", "GET", 400);
  await request(infra + "ansible", "POST", 404);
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
  const repoInput = { projectId: p.id, fullName: sample.full_name };
  const privateInput = { projectId: p.id, fullName: restricted.full_name, installation: true };
  await request("/repositories", "POST", 400, { ...repoInput, fullName: "fixture/.." });
  const limited = await request("/repositories", "POST", 429, { ...repoInput, fullName: "fixture/limited" });
  assert.match(limited.error, /2 minutes/);
  assert.equal((await request("/repositories/discover?owner=fixture"))[0].fullName, sample.full_name);
  assert.equal((await request("/repositories/discover"))[0].private, true);
  const repo = await request("/repositories", "POST", 201, repoInput);
  await request("/repositories", "POST", 409, repoInput);
  const privateRepo = await request("/repositories", "POST", 201, privateInput);
  const repoPath = "/repositories/" + repo.id;
  const delivery = "/delivery/" + p.id;
  const runs = delivery + "/runs";
  const ci = { kind: "CI", sha: "a".repeat(40), repositoryId: repo.id };
  const secret = { name: "APP_KEY", target: "staging", value: randomUUID() };
  const token = () => randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");
  const monitor = "/monitoring/" + p.id;
  const { sampleHealth, purgeExpired } = await import("../src/monitoring");
  const logKey = process.env.MONITOR_LOG_TOKEN = token();
  const nagiosKey = process.env.MONITOR_NAGIOS_TOKEN = token();
  process.env.MONITOR_PROJECT_ID = p.id;
  const send = async (kind: string, key: string, data: object, browser = false) => {
    const response = await http(origin + "/telemetry/" + kind, { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key, ...(browser ? { Origin: site } : {}) },
      body: JSON.stringify(data) });
    return response.status;
  };
  const event = { service: "api", level: "INFO", message: "Request completed" };
  assert.equal((await http(origin + monitor)).status, 401);
  assert.equal(await send("logs", nagiosKey, [event]), 401);
  assert.equal(await send("logs", logKey, [event], true), 401);
  assert.equal(await send("logs", logKey, [{ ...event, extra: "private" }]), 400);
  assert.equal(await send("logs", logKey, [event, { ...event, level: "ERROR", message: "Authorization: Bearer private" }]), 204);
  assert.equal((await request(monitor + "?level=ERROR")).logs[0].message, "[redacted]");
  assert.equal((await db.monitorLog.count({ where: { projectId: p.id, message: { contains: "private" } } })), 0);
  assert.equal(await send("logs", logKey, Array(50).fill(event)), 204);
  assert.equal((await request(monitor + "?service=api")).more, true);
  assert.equal((await request(monitor + "?page=2")).logs.length, 2);
  await request(monitor + "?level=INVALID", "GET", 400);
  process.env.MONITOR_HEALTH_URL = "http://example.invalid/blocked";
  await sampleHealth();
  assert.equal((await request(monitor)).checks[0].status, "UNKNOWN");
  process.env.MONITOR_HEALTH_URL = "https://example.invalid/fixture-health";
  await sampleHealth();
  const health = await request(monitor);
  assert.equal(health.checks[0].status, "CRITICAL");
  assert.match(health.checks[0].detail, /503/);
  assert.ok(!JSON.stringify(health).includes("sensitive body"));
  const report = (state: number) => send("nagios", nagiosKey, { host: "web", service: "disk", state });
  assert.equal(await report(4), 400);
  assert.equal(await report(2), 204);
  const incident = (await request(monitor)).checks.find((row: { source: string }) => row.source === "Nagios");
  const ack = monitor + "/alerts/" + incident.id + "/acknowledge";
  const version = { openedAt: incident.openedAt };
  const ai = "/assistance/" + p.id;
  const preview = ai + "/preview";
  const diagnose = ai + "/diagnose";
  const alertSource = { kind: "alert", id: incident.id };
  const share = (receipt: string) => ({ ...alertSource, receipt, consent: true });
  process.env.AI_PROJECT_ID = member.workspace;
  process.env.OPENAI_API_KEY = randomUUID();
  process.env.OPENAI_MODEL = "fixture-model";
  await request(preview, "POST", 503, alertSource);
  process.env.AI_PROJECT_ID = p.id;
  assert.equal((await http(origin + preview, { method: "POST", headers: { Origin: site } })).status, 401);
  await request(preview, "POST", 400, { ...alertSource, prompt: "extra" });
  const blockedLog = (await request(monitor + "?service=api&level=ERROR")).logs[0];
  await request(preview, "POST", 409, { kind: "log", id: blockedLog.id });
  const draft = await request(preview, "POST", 200, alertSource);
  assert.deepEqual(JSON.parse(draft.input), { source: "Nagios", service: "disk", status: "CRITICAL", detail: "Service state 2" });
  assert.equal(JSON.stringify(draft).includes(process.env.OPENAI_API_KEY), false);
  await request(diagnose, "POST", 400, { ...alertSource, receipt: draft.receipt });
  await request(diagnose, "POST", 400, { ...share(draft.receipt), consent: false });
  await request(diagnose, "POST", 400, { ...share(draft.receipt), input: "override" });
  await request(diagnose, "POST", 409, share(randomUUID()));
  assert.equal(outbound.length, 0);
  const tasksBefore = await request("/tasks");
  const answer = await request(diagnose, "POST", 200, share(draft.receipt));
  assert.equal(answer.suggestion, "Check available disk space.");
  assert.deepEqual(await request("/tasks"), tasksBefore);
  assert.equal(outbound[0].input, draft.input);
  assert.equal(outbound[0].store, false);
  assert.equal(outbound[0].model, "fixture-model");
  await request(diagnose, "POST", 409, share(draft.receipt));
  const stale = await request(preview, "POST", 200, alertSource);
  await request(ack, "POST", 204, version);
  await report(2);
  await request(ack, "POST", 409, version);
  await report(0);
  const check = () => db.monitorCheck.findUniqueOrThrow({ where: { id: incident.id } });
  assert.equal((await check()).openedAt, null);
  await report(1);
  await request(diagnose, "POST", 409, share(stale.receipt));
  assert.equal(outbound.length, 1);
  providerFails = true;
  const retry = await request(preview, "POST", 200, alertSource);
  const failedAdvice = await request(diagnose, "POST", 502, share(retry.receipt));
  assert.ok(!JSON.stringify(failedAdvice).includes("private provider diagnostic"));
  await request(diagnose, "POST", 409, share(retry.receipt));
  providerFails = false;
  const ownerPreview = await request(preview, "POST", 200, alertSource);
  assert.equal(await send("logs", logKey, [{ ...event, level: "WARN", message: "Queue delayed" }]), 204);
  const warning = (await request(monitor + "?level=WARN&service=api")).logs[0];
  const logPreview = await request(preview, "POST", 200, { kind: "log", id: warning.id });
  assert.deepEqual(JSON.parse(logPreview.input), { level: "WARN", message: "Queue delayed" });
  assert.equal((await check()).acknowledgedAt, null);
  await request(ack, "POST", 409, version);
  const newVersion = { openedAt: (await check()).openedAt };
  const expired = await db.monitorLog.create({ data: { ...event, projectId: p.id, workspaceId: owner.workspace, receivedAt: new Date(0) } });
  await purgeExpired();
  assert.equal(await db.monitorLog.findUnique({ where: { id: expired.id } }), null);
  assert.ok((await request(monitor)).logs.length);
  const build = process.env.DELIVERY_CI_TOKEN = token();
  const release = process.env.DELIVERY_RELEASE_TOKEN = token();
  process.env.DELIVERY_ENCRYPTION_KEY = token();
  process.env.DELIVERY_PROJECT_ID = p.id;
  process.env.DELIVERY_GITHUB_ID = repo.githubId;
  const worker = (key: string, result?: object) => http(origin + "/worker/" + (result ? "finish" : "claim"), {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ buildNumber: 12, ...result }),
  });
  await request(delivery + "/variables", "PUT", 400, { ...secret, name: "PATH" });
  await request(delivery + "/variables", "PUT", 204, secret);
  const deliverySummary = await request(delivery);
  assert.equal(deliverySummary.variables[0].name, secret.name);
  assert.equal(JSON.stringify(deliverySummary).includes(secret.value), false);
  assert.equal(deliverySummary.variables[0].encrypted, undefined);
  const stored = await db.deliveryVariable.findFirstOrThrow({ where: { projectId: p.id } });
  assert.ok(!stored.encrypted.includes(secret.value));
  await request(runs, "POST", 400, { ...ci, sha: "main" });
  const first = await request(runs, "POST", 201, ci);
  await request(runs, "POST", 409, ci);
  const deploy = { kind: "DEPLOY", target: "staging", sourceId: first.id };
  await request(runs, "POST", 409, deploy);
  assert.equal((await worker(token())).status, 401);
  assert.equal((await worker(release)).status, 204);
  const claims = await Promise.all([worker(build), worker(build)]);
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 204]);
  const claimed = await claims.find(r => r.status === 200)!.json();
  assert.deepEqual(claimed.env, {});
  assert.equal(claimed.id, first.id);
  const finish = { id: first.id, state: "SUCCEEDED" };
  assert.equal((await worker(release, finish)).status, 409);
  assert.equal((await worker(build, finish)).status, 204);
  assert.equal((await worker(build, finish)).status, 409);
  const promotion = await request(runs, "POST", 201, deploy);
  assert.equal((await worker(release)).status, 204);
  await request(delivery + "/variables", "PUT", 409, { ...secret, value: null });
  async function approve(id: string) {
    await request(runs + "/" + id, "POST", 204, { decision: "approve" });
    await request(runs + "/" + id, "POST", 409, { decision: "approve" });
    assert.equal((await worker(build)).status, 204);
    const job = await (await worker(release)).json();
    assert.equal(job.id, id);
    assert.equal(job.env.APP_KEY, secret.value);
    assert.equal((await worker(release, { id, state: "SUCCEEDED" })).status, 204);
    return job;
  }
  await approve(promotion.id);
  const rollback = { kind: "ROLLBACK", sourceId: promotion.id };
  await request(runs, "POST", 409, rollback);
  const second = await request(runs, "POST", 201, { ...ci, sha: "b".repeat(40) });
  assert.equal((await worker(build)).status, 200);
  assert.equal((await worker(build, { ...finish, id: second.id })).status, 204);
  await approve((await request(runs, "POST", 201, { ...deploy, sourceId: second.id })).id);
  assert.equal((await approve((await request(runs, "POST", 201, rollback)).id)).sha, ci.sha);
  await request(delivery + "/variables", "PUT", 204, { ...secret, value: null });
  const failed = await request(runs, "POST", 201, { ...ci, sha: "c".repeat(40) });
  assert.equal((await worker(build)).status, 200);
  assert.equal((await worker(build, { id: failed.id, state: "FAILED", buildNumber: 13 })).status, 409);
  await request(runs + "/" + failed.id, "POST", 409, { decision: "cancel" });
  await request(runs + "/" + failed.id, "POST", 204, { decision: "abandon" });
  assert.equal((await worker(build, { ...finish, id: failed.id })).status, 409);
  await request(runs, "POST", 409, { ...deploy, sourceId: failed.id });
  const runPreview = await request(preview, "POST", 200, { kind: "run", id: failed.id });
  assert.deepEqual(Object.keys(JSON.parse(runPreview.input)).sort(),
    ["durationSeconds", "jenkinsBuildAssigned", "operation", "status", "target"]);
  await request(preview, "POST", 404, { kind: "run", id: first.id });
  assert.equal((await request(repoPath + "/branches"))[0].name, "main");
  assert.equal((await request(repoPath + "/commits?branch=feature%2Fa"))[0].title, "Test");
  assert.equal((await request("/repositories/" + privateRepo.id + "/pulls"))[0].state, "merged");
  const fields = { title: "Release", body: "# Prepare", items: [{ text: "Run tests", done: true }] };
  const doc = await request("/entries", "POST", 201, { ...fields, kind: "DOCUMENT", items: [], projectId: p.id });
  const list = await request("/entries", "POST", 201, { ...fields, kind: "CHECKLIST", projectId: p.id });
  const entry = "/entries/" + list.id;
  const template = await request(entry + "/copy", "POST", 201, { title: "Reusable", projectId: null });
  assert.equal(template.items[0].done, false);
  const copy = await request("/entries/" + template.id + "/copy", "POST", 201, { title: "Copy", projectId: p.id });
  assert.equal(copy.items[0].done, false);
  await request(entry, "PUT", 200, { ...fields, version: 1 });
  await request(entry, "PUT", 409, { ...fields, version: 1 });
  await request(entry, "DELETE", 409, { version: 1 });
  assert.equal((await request("/entries?projectId=" + p.id)).length, 3);
  const target = members + "/" + member.id;
  assert.equal((await http(origin + "/auth/logout", {
    method: "POST", headers: { Cookie: cookie, Origin: "https://invalid.example" }
  })).status, 403);
  cookie = member.cookie;
  await request(projectPath, "GET", 403);
  workspace = member.workspace;
  await request(delivery, "GET", 404);
  await request(infra + "ansible", "GET", 404);
  await request(monitor, "GET", 404);
  await request(preview, "POST", 404, alertSource);
  await request(ack, "POST", 409, newVersion);
  await request(runs, "POST", 404, ci);
  assert.equal((await request("/entries")).length, 0);
  await request(entry + "/copy", "POST", 404, { projectId: null, title: "Blocked" });
  await request("/entries", "POST", 409, { ...fields, kind: "CHECKLIST", projectId: p.id });
  await request(repoPath + "/branches", "GET", 404);
  await request("/repositories", "POST", 404, repoInput);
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
  await request(delivery);
  await request(infra + "ansible");
  await request(infra + "ansible", "POST", 403);
  await request(monitor);
  await request(ack, "POST", 403, newVersion);
  await request(preview, "POST", 403, alertSource);
  await request(diagnose, "POST", 403, share(ownerPreview.receipt));
  await request(runs, "POST", 403, ci);
  await request(entry, "DELETE", 403, { version: 2 });
  await request(repoPath, "DELETE", 403);
  await request("/repositories/discover", "GET", 403);
  await request(repoPath + "/branches");
  await request(path, "DELETE", 403);
  await request(target, "PATCH", 403, { role: "EDITOR" });
  cookie = owner.cookie;
  await request(target, "PATCH", 200, { role: "EDITOR" });
  cookie = member.cookie;
  await request(path, "PATCH", 200, { status: "IN_PROGRESS" });
  await request(ack, "POST", 204, newVersion);
  await request(diagnose, "POST", 409, share(ownerPreview.receipt));
  const editorPreview = await request(preview, "POST", 200, alertSource);
  assert.equal(outbound.length, 2);
  await request(delivery + "/variables", "PUT", 403, secret);
  const review = await request(runs, "POST", 201, { ...deploy, target: "production" });
  await request(runs + "/" + review.id, "POST", 403, { decision: "approve" });
  await request(runs + "/" + review.id, "POST", 204, { decision: "cancel" });
  await request("/repositories", "POST", 403, privateInput);
  await request(entry, "PUT", 200, { ...fields, version: 2 });
  await request(target, "DELETE", 403);
  cookie = owner.cookie;
  await request(target, "DELETE", 204);
  cookie = member.cookie;
  await request(delivery, "GET", 403);
  await request(infra + "ansible", "GET", 403);
  await request(monitor, "GET", 403);
  await request(diagnose, "POST", 403, share(editorPreview.receipt));
  assert.equal(outbound.length, 2);
  await request(projectPath, "GET", 403);
  await request("/auth/logout", "POST", 204);
  await request("/auth/session", "GET", 401);
  cookie = owner.cookie;
  await request(path, "DELETE", 204);
  await request(path, "GET", 404);
  await request(projectPath, "DELETE", 409);
  await request(repoPath, "DELETE", 204);
  await request("/repositories/" + privateRepo.id, "DELETE", 204);
  await request(projectPath, "DELETE", 409);
  await request(entry, "DELETE", 204, { version: 3 });
  for (const record of [template, copy, doc]) {
    await request("/entries/" + record.id, "DELETE", 204, { version: 1 });
  }
  await request(projectPath, "DELETE", 409);
  await db.deliveryRun.deleteMany({ where: { workspaceId: owner.workspace, projectId: p.id } });
  await request(projectPath, "DELETE", 204);
  await request(projectPath, "GET", 404);
  await db.session.updateMany({ where: { userId: owner.id }, data: { expiresAt: new Date(0) } });
  await request("/auth/session", "GET", 401);
});
