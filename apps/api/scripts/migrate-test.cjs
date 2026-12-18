import("dotenv/config").then(async () => {
  const { execFileSync } = await import("node:child_process");
  const url = process.env.TEST_DATABASE_URL;
  const name = url && decodeURIComponent(new URL(url).pathname.slice(1));
  const developmentUrl = process.env.DATABASE_URL;
  if (!name || !name.endsWith("_test") ||
      (developmentUrl && name === decodeURIComponent(new URL(developmentUrl).pathname.slice(1)))) {
    throw new Error("Provide a separate TEST_DATABASE_URL ending in _test");
  }
  const { dirname, join } = await import("node:path");
  const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");
  execFileSync(process.execPath, [cli, "migrate", "deploy"], {
    stdio: "inherit", env: { ...process.env, DATABASE_URL: url }
  });
});
