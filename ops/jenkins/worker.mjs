import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";

const { DEVORBIT_API, DEVORBIT_TOKEN, DEVORBIT_HANDLER, BUILD_NUMBER } = process.env;
const origin = new URL(DEVORBIT_API);
if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1"))
    || origin.origin !== DEVORBIT_API || !/^[a-f0-9]{64}$/.test(DEVORBIT_TOKEN ?? "")
    || !DEVORBIT_HANDLER || !isAbsolute(DEVORBIT_HANDLER)) {
  throw new Error("Check the Jenkins agent configuration.");
}

async function post(path, data) {
  const response = await fetch(origin.origin + "/worker/" + path, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + DEVORBIT_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, buildNumber: Number(BUILD_NUMBER) }),
  });
  if (!response.ok) throw new Error("Worker request failed (" + response.status + "). Check run history.");
  return response.status === 204 ? null : response.json();
}

const job = await post("claim", {});
if (job) {
  console.log("Claimed DevOrbit run", job.id);
  // Fixed, operator-installed executable. Never inherit Jenkins credentials or stream handler output.
  const success = await new Promise(resolve => {
    const child = spawn(DEVORBIT_HANDLER, [job.kind, job.githubId, job.sha, job.target, job.id], {
      shell: false, stdio: "ignore", env: { PATH: process.env.PATH, ...job.env },
    });
    child.once("error", () => resolve(false));
    child.once("close", code => resolve(code === 0));
  });
  await post("finish", { id: job.id, state: success ? "SUCCEEDED" : "FAILED" });
  if (!success) process.exitCode = 1;
} else console.log("No queued runs.");
