import "dotenv/config";
import { app } from "./app";
import { startMonitoring } from "./monitoring";

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer from 1 to 65535");
}

const host = process.env.API_BIND_HOST ?? "127.0.0.1";
if (host !== "127.0.0.1" && host !== "0.0.0.0") {
  throw new Error("API_BIND_HOST must be 127.0.0.1 or 0.0.0.0");
}

app.listen(port, host, (error?: Error) => {
  if (error) {
    console.error("API startup failed", error.message);
    process.exitCode = 1;
    return;
  }
  console.log(`DevOrbit API listening at http://${host}:${port}`);
  startMonitoring();
});
