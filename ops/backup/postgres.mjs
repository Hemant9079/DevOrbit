import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function run(tool, args, env, input) {
  const result = spawnSync(tool, args, { env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  // Child diagnostics can contain database data or connection details.
  if (result.status !== 0) throw new Error(`${tool} failed. Check the target and role permissions.`);
  return result.stdout.trim();
}

export function sql(env, statement) {
  return run("psql", ["-X", "-w", "-Atq", "-v", "ON_ERROR_STOP=1"], env, statement);
}

async function digest(file) {
  const sha256 = createHash("sha256");
  for await (const chunk of createReadStream(file)) sha256.update(chunk);
  return sha256.digest("hex");
}

export async function backup(directory, expected, env) {
  if (env.PGDATABASE !== expected || sql(env, "SELECT current_database();") !== expected) {
    throw new Error("Unexpected backup database");
  }
  // The destination must be new. An interrupted backup has no checksum and is unusable.
  mkdirSync(directory, { mode: 0o700 });
  const archive = join(directory, "database.dump");
  run("pg_dump", ["-w", "--format=custom", "--file", archive], env);
  run("pg_restore", ["--list", archive], env);
  writeFileSync(join(directory, "database.sha256"), await digest(archive) + "\n", { flag: "wx", mode: 0o600 });
}

export async function restore(directory, expected, env) {
  if (env.PGDATABASE !== expected || sql(env, "SELECT current_database();") !== expected) {
    throw new Error("Unexpected restore database");
  }
  const empty = sql(env, `SELECT NOT EXISTS (
      SELECT FROM pg_namespace WHERE nspname NOT IN ('public', 'information_schema')
        AND left(nspname, 3) <> 'pg_'
    ) AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
      AND NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
      AND NOT EXISTS (SELECT FROM pg_type WHERE typnamespace = 'public'::regnamespace)
      AND NOT EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql');`);
  if (empty !== "t") throw new Error("Restore requires a separate empty database");
  const archive = join(directory, "database.dump");
  if (await digest(archive) !== readFileSync(join(directory, "database.sha256"), "utf8").trim()) {
    throw new Error("Backup checksum mismatch");
  }
  run("pg_restore", ["-w", "--single-transaction", "--no-owner", "--no-acl", "--dbname", expected, archive], env);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [operation, directory, expected, ...extra] = process.argv.slice(2);
  if (!["backup", "restore"].includes(operation) || !directory || !/^[a-z][a-z0-9_]{0,62}$/.test(expected ?? "") || extra.length) {
    console.error("Usage: node ops/backup/postgres.mjs backup|restore NEW_OR_EXISTING_DIRECTORY EXPECTED_DATABASE");
    process.exitCode = 1;
  } else {
    try {
      await (operation === "backup" ? backup : restore)(directory, expected, process.env);
      console.log(`PostgreSQL ${operation} verified for ${expected}.`);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
