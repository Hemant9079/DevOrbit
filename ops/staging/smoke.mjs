import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const compose = (...args) => execFileSync("docker", ["compose", ...args], { encoding: "utf8" }).trim();
const services = JSON.parse(compose("config", "--format", "json")).services;
for (const service of ["db", "api", "migrate"]) {
  assert.equal(services[service].ports?.length ?? 0, 0, service);
}
const ports = services.web.ports;
const isolatedProxy = services.proxy?.network_mode === "service:web" &&
  services.db.environment.POSTGRES_DB === "devorbit_test";
assert.deepEqual(ports.map(p => p.target).sort((a,b) => a-b), isolatedProxy ? [80, 443, 3000] : [3000]);
for (const binding of ports) assert.equal(binding.host_ip, "127.0.0.1");
const port = ports.find(p => p.target === 3000);
const origin = "http://127.0.0.1:" + port.published;
for (const service of ["api", "web"]) {
  assert.notEqual(compose("exec", "-T", service, "id", "-u"), "0");
}
const query = "SELECT current_user, count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL";
const result = compose("exec", "-T", "db", "psql", "-U", "devorbit", "-d",
  services.db.environment.POSTGRES_DB, "-Atc", query);
assert.match(result, /^devorbit\|[1-9]\d*$/);

async function check(path, status, options) {
  const response = await fetch(origin + path, {
    redirect: "manual", signal: AbortSignal.timeout(10000), ...options,
  });
  assert.equal(response.status, status, path + " returned " + response.status);
  return response;
}
const html = await (await check("/", 200)).text();
const css = html.match(/href="(\/_next\/static\/[^"]+\.css[^"]*)"/);
assert.ok(css, "Expected a stylesheet in the HTML");
await check(css[1], 200);
assert.deepEqual(await (await check("/api/health", 200)).json(), { status: "ok" });
// An unknown session forces a real Prisma lookup without writing a fixture.
await check("/api/auth/session", 401, {
  headers: { Cookie: "devorbit=staging-smoke; __Host-devorbit=staging-smoke" },
});
await check("/api/auth/logout", 403, { method: "POST", headers: { Origin: "https://invalid.example" } });
await check("/api/worker/claim", 404);
await check("/api/telemetry/logs", 404);
console.log("Staging smoke checks passed");
