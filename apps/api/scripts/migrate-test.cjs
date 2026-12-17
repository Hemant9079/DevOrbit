import("dotenv/config").then(async () => {
  const { execFileSync } = await import("node:child_process");
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("_test") || url === process.env.DATABASE_URL) {
    throw new Error("Provide a separate TEST_DATABASE_URL ending in _test");
  }
  const { dirname, join } = await import("node:path");
  const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");
  execFileSync(process.execPath, [cli, "migrate", "deploy"], {
    stdio: "inherit", env: { ...process.env, DATABASE_URL: url }
  });
});
