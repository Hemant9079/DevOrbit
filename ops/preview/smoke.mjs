import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { launch } from "./start.mjs";

const testUrl = process.env.TEST_DATABASE_URL;
const name = decodeURIComponent(new URL(testUrl).pathname.slice(1));
assert.ok(name.endsWith("_test") && (!process.env.DATABASE_URL ||
  name !== decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1))));
process.env.DATABASE_URL = testUrl;
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
try {
  const [row] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(row.name, name);
} finally {
  await db.$disconnect();
}

const origin = "https://demo.onrender.com";
const stop = launch({ host: "127.0.0.1", port: "13080",
  api: { DATABASE_URL: testUrl, APP_ORIGIN: origin, PREVIEW_GITHUB_IDS: "123" } });
const get = (path, options) => fetch("http://127.0.0.1:13080" + path,
  { signal: AbortSignal.timeout(5000), redirect: "manual", ...options });
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    const health = await get("/api/health").catch(() => null);
    if (health?.ok) break;
    await delay(500);
  }
  assert.deepEqual(await (await get("/api/health")).json(), { status: "ok" });
  assert.equal((await get("/")).status, 200);
  assert.deepEqual(await (await get("/api/auth/providers")).json(), { github: false, google: false });
  assert.equal((await get("/api/auth/session", { headers: { Cookie: "__Host-devorbit=synthetic" } })).status, 401);
  for (const path of ["/api/worker/claim", "/api/telemetry/logs"]) assert.equal((await get(path)).status, 404);
  const logout = await get("/api/auth/logout", { method: "POST", headers: { Origin: origin } });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /__Host-devorbit=.*; Secure/);
  console.log("Public preview loopback checks passed");
} finally {
  stop();
}
