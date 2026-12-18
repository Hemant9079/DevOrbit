import assert from "node:assert/strict";
import test from "node:test";
import { previewConfig } from "./start.mjs";

const sample = {
  PORT: "10000", RENDER_EXTERNAL_URL: "https://demo.onrender.com", PREVIEW_GITHUB_IDS: "123,456",
  PREVIEW_DATABASE_URL: "postgresql://fixture:synthetic@demo.neon.tech/preview?sslmode=require",
};

test("preview fixes the public origin and only forwards selected API settings", () => {
  const { api, host } = previewConfig({ ...sample, OPENAI_API_KEY: "ignored", APP_ORIGIN: "http://localhost" });
  assert.equal(host, "0.0.0.0");
  assert.equal(api.APP_ORIGIN, sample.RENDER_EXTERNAL_URL);
  assert.equal(api.PREVIEW_GITHUB_IDS, sample.PREVIEW_GITHUB_IDS);
  assert.equal(api.OPENAI_API_KEY, undefined);
  const url = new URL(api.DATABASE_URL);
  assert.equal(url.searchParams.get("sslaccept"), "strict");
  assert.equal(url.searchParams.get("connection_limit"), "3");
});

test("reject invalid targets and credentials without disclosing connection data", () => {
  for (const change of [
    { PORT: "4000" }, { RENDER_EXTERNAL_URL: "http://demo.onrender.com" },
    { PREVIEW_GITHUB_IDS: "" }, { PREVIEW_GITHUB_IDS: "123,*" }, { GITHUB_CLIENT_ID: "only" },
    { PREVIEW_DATABASE_URL: sample.PREVIEW_DATABASE_URL.replace("require", "disable") },
    { PREVIEW_DATABASE_URL: sample.PREVIEW_DATABASE_URL.replace("neon.tech", "neon.tech.invalid") },
  ]) assert.throws(() => previewConfig({ ...sample, ...change }), error => !error.message.includes("synthetic"));
});
