import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const directory = new URL("./.env.secrets/", import.meta.url);
// Refuse to overwrite an existing database's credentials. Compose bind mounts
// files as-is, so keep the host directory private and allow container UID reads.
mkdirSync(directory, { mode: 0o700 });
for (const name of ["admin", "password"]) {
  writeFileSync(new URL(name, directory), randomBytes(32).toString("hex"), {
    flag: "wx", mode: 0o444,
  });
}
