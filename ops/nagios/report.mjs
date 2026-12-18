import { readFile } from "node:fs/promises";

// Run with a protected configuration file path. Never interpolate service names into a shell command.
async function report() {
  const { origin, token } = JSON.parse(await readFile(process.argv[2], "utf8"));
  const url = new URL(origin);
  const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
  if (url.origin !== origin || (!local && url.protocol !== "https:") || !/^[0-9a-f]{64}$/.test(token)) {
    throw new Error();
  }
  const { NAGIOS_HOSTNAME: host, NAGIOS_SERVICEDESC: service, NAGIOS_SERVICESTATEID: state } = process.env;
  if (!host || !service || !/^[0-3]$/.test(state ?? "")) throw new Error();
  const response = await fetch(origin + "/telemetry/nagios", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ host, service, state: Number(state) }),
  });
  if (response.status !== 204) throw new Error();
}

report().catch(() => {
  console.error("Nagios report failed. Check the service macros, endpoint and credentials.");
  process.exitCode = 1;
});
