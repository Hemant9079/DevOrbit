import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, restore, run, sql } from "./postgres.mjs";

const testUrl = URL.parse(process.env.TEST_DATABASE_URL);
if (!testUrl || !["postgres:", "postgresql:"].includes(testUrl.protocol) ||
  testUrl.hostname !== "127.0.0.1" || !testUrl.port ||
  !/^\/[a-z][a-z0-9_]*_test$/.test(testUrl.pathname) || testUrl.search || testUrl.hash) {
  throw new Error("Provide a plain loopback TEST_DATABASE_URL with an explicit port and a database ending in _test");
}

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)));
Object.assign(env, {
  PGHOST: testUrl.hostname, PGPORT: testUrl.port, PGDATABASE: testUrl.pathname.slice(1),
  PGUSER: decodeURIComponent(testUrl.username), PGPASSWORD: decodeURIComponent(testUrl.password),
  PGSSLMODE: "disable", PGCONNECT_TIMEOUT: "10",
});
assert.equal(sql(env, "SELECT current_database();"), env.PGDATABASE);

const tag = randomBytes(8).toString("hex");
const source = `devorbit_${tag}_source_test`;
const target = `devorbit_${tag}_restore_test`;
const staged = mkdtempSync(join(tmpdir(), "devorbit-recovery-"));
const archive = join(staged, "baseline");
const created = [];
const connection = name => ({ ...env, PGDATABASE: name });
function prisma(name, ...args) {
  const url = new URL(testUrl);
  url.pathname = "/" + name;
  run(process.execPath, ["node_modules/prisma/build/index.js", ...args, "--schema", "apps/api/prisma/schema.prisma"],
    { ...env, DATABASE_URL: url.href });
}

try {
  for (const name of [source, target]) {
    sql(env, `CREATE DATABASE "${name}" TEMPLATE template0;`);
    created.push(name);
    assert.equal(sql(connection(name), "SELECT current_database();"), name);
  }
  const sourceEnv = connection(source);
  const targetEnv = connection(target);
  prisma(source, "migrate", "deploy");
  sql(sourceEnv, `
    INSERT INTO "Workspace" (id, name) VALUES ('10000000-0000-4000-8000-000000000001', 'Synthetic workspace');
    INSERT INTO "Project" (id, name, "workspaceId", "updatedAt")
      VALUES ('20000000-0000-4000-8000-000000000001', 'Baseline project', '10000000-0000-4000-8000-000000000001', now());
    INSERT INTO "Task" (id, title, "projectId", "workspaceId", "updatedAt")
      VALUES ('30000000-0000-4000-8000-000000000001', 'Baseline task', '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001', now());
  `);
  await backup(archive, source, sourceEnv);
  await assert.rejects(backup(archive, source, sourceEnv), /EEXIST/);
  await assert.rejects(restore(archive, target, sourceEnv), /Unexpected restore database/);
  await assert.rejects(restore(archive, source, sourceEnv), /separate empty database/);
  const checksum = join(archive, "database.sha256");
  const original = readFileSync(checksum);
  appendFileSync(checksum, "incorrect");
  await assert.rejects(restore(archive, target, targetEnv), /checksum mismatch/);
  writeFileSync(checksum, original);

  sql(sourceEnv, `
    ALTER TABLE "Task" ADD COLUMN release_marker text;
    UPDATE "Task" SET title = 'After candidate release', release_marker = 'candidate';
  `);
  await restore(archive, target, targetEnv);
  prisma(target, "migrate", "status");
  const task = `SELECT w.name, p.name, t.title FROM "Task" t JOIN "Project" p ON p.id = t."projectId"
    JOIN "Workspace" w ON w.id = t."workspaceId";`;
  assert.equal(sql(targetEnv, task), "Synthetic workspace|Baseline project|Baseline task");
  assert.equal(sql(targetEnv, `SELECT count(*) FROM information_schema.columns WHERE table_schema='public'
    AND table_name='Task' AND column_name='release_marker';`), "0");
  assert.equal(sql(sourceEnv, task), "Synthetic workspace|Baseline project|After candidate release");
  assert.throws(() => sql(targetEnv, 'DELETE FROM "Project";'), /psql failed/);
  assert.equal(sql(targetEnv, task), "Synthetic workspace|Baseline project|Baseline task");
  const restoredUrl = new URL(testUrl);
  restoredUrl.pathname = "/" + target;
  console.log(run(process.execPath, ["ops/preview/smoke.mjs"], {
    ...env, TEST_DATABASE_URL: restoredUrl.href,
  }));
  console.log("Backup, restore and rollback rehearsal passed. The candidate database remained intact.");
} finally {
  try {
    for (const name of created.reverse()) sql(env, `DROP DATABASE "${name}";`);
  } finally {
    rmSync(staged, { recursive: true, force: true });
  }
}
