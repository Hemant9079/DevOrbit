import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export function previewConfig(env) {
  const { RENDER_EXTERNAL_URL: origin, PORT: port, PREVIEW_GITHUB_IDS: ids,
    PREVIEW_DATABASE_URL: database, GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = env;
  if (!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)) throw new Error("Expected the Render HTTPS origin");
  if (!/^\d+$/.test(port) || +port < 1024 || +port > 65535 || +port === 4000) throw new Error("Invalid web port");
  if (!/^[1-9]\d*(,[1-9]\d*)*$/.test(ids)) throw new Error("Set numeric PREVIEW_GITHUB_IDS");
  if (Boolean(id) !== Boolean(secret)) throw new Error("Configure both GitHub OAuth values together");
  const url = URL.parse(database);
  if (!url || url.protocol !== "postgresql:" || !url.hostname.endsWith(".neon.tech") ||
      !url.username || !url.password || url.pathname.length < 2 || url.searchParams.get("sslmode") !== "require") {
    throw new Error("Expected a TLS-enabled Neon PostgreSQL connection");
  }
  url.search = "sslmode=require&sslaccept=strict&connection_limit=3&connect_timeout=15";
  return {
    origin, port, host: "0.0.0.0",
    api: { APP_ORIGIN: origin, DATABASE_URL: url.href, PREVIEW_GITHUB_IDS: ids,
      GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret },
  };
}

// Run both processes in one instance. Only Next.js listens on the public port.
export function launch({ port, host, api }) {
  const shared = { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
  const children = [];
  let stopping = false;
  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  }
  function start(args, env) {
    const child = spawn(process.execPath, args, { env, stdio: "inherit", windowsHide: true });
    children.push(child);
    child.once("error", () => stop(1));
    child.once("exit", () => stop(1));
  }
  const next = require.resolve("next/dist/bin/next");
  start(["apps/api/dist/server.js"], { ...shared, ...api, API_BIND_HOST: "127.0.0.1", PORT: "4000" });
  start([next, "start", "apps/web", "-H", host, "-p", port], shared);
  process.once("SIGTERM", () => stop());
  process.once("SIGINT", () => stop());
  return stop;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  launch(previewConfig(process.env));
}
