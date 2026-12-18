import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import { Router } from "express";
import { z } from "zod";
import { db } from "./db";

const execute = promisify(execFile);
const providers = ["docker", "aws", "terraform", "ansible"] as const;
type Provider = typeof providers[number];
type Resource = { kind: string; name: string; detail: string; state?: string };
type Reader = (command: string, args: string[], cwd?: string) => Promise<string>;

const read: Reader = async (command, args, cwd) => {
  // Pass only the host paths and provider settings needed by this command.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(PATH|HOME|USERPROFILE|SYSTEMROOT|APPDATA|LOCALAPPDATA|TEMP|TMP)$/i.test(key) ||
    (command === "aws" && key.startsWith("AWS_")) ||
    (command === "docker" && key.startsWith("DOCKER_"))));
  const result = await execute(command, args, {
    cwd, env, timeout: 7000, maxBuffer: 1024 * 1024, windowsHide: true, shell: false,
  });
  return result.stdout;
};

const text = z.string().min(1).max(512).regex(/^[^\x00-\x1f\x7f]+$/);
function lines(output: string) {
  return output.split(/\r?\n/).filter(Boolean);
}

export async function inventory(provider: Provider, project: string, setting: string, run = read): Promise<Resource[]> {
  if (provider === "docker") {
    if (setting !== "true") throw new Error("Invalid Docker setting");
    const filter = ["--filter", "label=devorbit.project=" + project, "--format", "{{json .}}"];
    const [containers, images] = await Promise.all([
      run("docker", ["container", "ls", "--all", ...filter]),
      run("docker", ["image", "ls", ...filter]),
    ]);
    return [
      ...lines(containers).map(line => {
        const row = z.object({ Names: text, Image: text, State: text }).parse(JSON.parse(line));
        return { kind: "Container", name: row.Names, detail: row.Image, state: row.State };
      }),
      ...lines(images).map(line => {
        const row = z.object({ ID: text, Repository: text, Tag: text, Size: text }).parse(JSON.parse(line));
        return { kind: "Image", name: row.Repository === "<none>" ? row.ID : row.Repository + ":" + row.Tag,
          detail: row.ID + " · " + row.Size };
      }),
    ];
  }
  if (provider === "aws") {
    const region = z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d+$/).parse(setting);
    const output = await run("aws", ["ec2", "describe-instances", "--region", region,
      "--filters", "Name=tag:devorbit.project,Values=" + project,
      "--query", "Reservations[].Instances[].[InstanceId,InstanceType,State.Name]", "--output", "json", "--no-cli-pager"]);
    return z.array(z.tuple([text, text, text])).parse(JSON.parse(output))
      .map(([name, type, state]) => ({ kind: "EC2", name, detail: type + " · " + region, state }));
  }
  if (!isAbsolute(setting)) throw new Error("Absolute directory required");
  if (provider === "terraform") {
    const addresses = await run("terraform", ["state", "list"], setting);
    return lines(addresses).map(address => {
      // for_each indexes can contain customer identifiers. Omit every instance key.
      const name = text.regex(/^[\w.-]+(?:\[\*\][\w.-]*)*$/).parse(
        address.replace(/\[(?:"(?:[^"\\]|\\.)*"|\d+)\]/g, "[*]"));
      return { kind: "Resource", name, detail: "Terraform state" };
    });
  }
  const files = await readdir(setting, { withFileTypes: true });
  return files.filter(file => file.isFile() && /\.ya?ml$/i.test(file.name))
    .map(file => ({ kind: "YAML", name: text.parse(file.name), detail: "Playbook directory" }));
}

export const infrastructure = Router();
const pending = new Map<Provider, Promise<Resource[]>>();
infrastructure.get("/:project/:provider", async (req, res) => {
  const id = z.uuid().parse(req.params.project);
  const provider = z.enum(providers).parse(req.params.provider);
  await db.project.findUniqueOrThrow({ where: { id, workspaceId: res.locals.workspaceId }, select: { id: true } });
  const settings = {
    docker: process.env.INFRA_DOCKER,
    aws: process.env.INFRA_AWS_REGION,
    terraform: process.env.INFRA_TERRAFORM_DIR,
    ansible: process.env.INFRA_ANSIBLE_DIR,
  };
  const setting = settings[provider];
  if (process.env.INFRA_PROJECT_ID !== id || !setting || (provider === "docker" && setting === "false")) {
    res.json({ configured: false, resources: [] });
    return;
  }
  try {
    const task = pending.get(provider) ?? inventory(provider, id, setting).finally(() => pending.delete(provider));
    pending.set(provider, task);
    const resources = await task;
    res.json({ configured: true, checkedAt: new Date(), resources });
  } catch {
    // Provider diagnostics can include local paths, credentials or state values.
    res.status(502).json({ error: "Inventory unavailable. Check the provider configuration and access on the API host." });
  }
});
