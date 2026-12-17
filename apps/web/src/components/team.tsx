"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Copy, UserMinus, UserPlus, Plus } from "lucide-react";
import { useAccount, switchWorkspace, type Role, type Person } from "./account";
import { Button } from "./ui/button";
import { request } from "@/lib/work";

type Member = { user: Person; role: Role };
const roles = { OWNER: "Owner", EDITOR: "Editor", VIEWER: "Viewer" };
const choices = <><option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option></>;

export function Team() {
  const { user, active } = useAccount();
  const id = active.workspace.id;
  const owner = active.role === "OWNER";
  const [members, setMembers] = useState<Member[]>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    request<Member[]>(id, "workspaces/members")
      .then(rows => { if (current) setMembers(rows); })
      .catch(() => { if (current) setError("Could not load members. Reload to try again."); });
    return () => { current = false; };
  }, [id]);

  async function update(path: string, method: string, data?: object) {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ id: string } | undefined>(id, path, { method, body: JSON.stringify(data) });
      if (path === "workspaces" && result) switchWorkspace(result.id);
      else setMembers(await request<Member[]>(id, "workspaces/members"));
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update workspace.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await update(path, "POST", Object.fromEntries(new FormData(form)))) form.reset();
  }

  return (
    <div className="space-y-5">
      <h1>Settings</h1>
      <section className="panel space-y-3 p-5">
        <h2>Account</h2>
        <p className="wrap-anywhere">{user.name} · {user.provider === "github" ? "GitHub" : "Google"}</p>
        <p className="text-xs text-muted-foreground">Share your account ID with a workspace owner to join their team.</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="text-xs wrap-anywhere">{user.id}</code>
          <Button variant="outline" disabled={busy} onClick={async () => {
            try { await navigator.clipboard.writeText(user.id); setCopied(true); }
            catch { setError("Select and copy the account ID manually."); }
          }}><Copy/>{copied ? "Copied" : "Copy ID"}</Button>
        </div>
      </section>
      {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
      <section className="panel">
        <div className="space-y-3 border-b p-5">
          <h2 className="wrap-anywhere">{active.workspace.name} · Members</h2>
          {owner && <p className="text-xs wrap-anywhere text-muted-foreground">Workspace ID <code>{id}</code></p>}
          <p className="text-xs leading-5 text-muted-foreground">Owners manage members. Editors can change projects and tasks. Viewers have read-only access.</p>
          {owner && <form onSubmit={e => submit(e, "workspaces/members")} className="flex flex-wrap gap-2">
            <input className="field min-w-0 grow" name="userId" aria-label="Account ID" placeholder="DevOrbit account ID" required maxLength={36}/>
            <select className="field" aria-label="New member role" name="role">{choices}</select>
            <Button disabled={busy}><UserPlus/>Add member</Button>
          </form>}
        </div>
        {!members && !error && <p role="status" className="p-5">Loading members…</p>}
        {members?.map(member => (
          <div key={member.user.id} className="flex flex-wrap items-center gap-2 border-b p-5 last:border-0">
            <div className="min-w-0 grow">
              <p className="font-medium wrap-anywhere">{member.user.name}{member.user.id === user.id && " (you)"}</p>
              <p className="mt-1 font-mono text-xs wrap-anywhere text-muted-foreground">{member.user.provider} · {member.user.id}</p>
            </div>
            {owner && member.role !== "OWNER" ? <>
              <select className="field" value={member.role} disabled={busy} aria-label={"Role for " + member.user.name}
                onChange={e => update("workspaces/members/" + member.user.id, "PATCH", { role: e.target.value })}>{choices}</select>
              <Button variant="ghost" size="icon" disabled={busy} aria-label={"Remove " + member.user.name} onClick={() => {
                if (confirm("Remove " + member.user.name + " from this workspace?")) void update("workspaces/members/" + member.user.id, "DELETE");
              }}><UserMinus/></Button>
            </> : <span className="text-muted-foreground">{roles[member.role]}</span>}
          </div>
        ))}
      </section>
      <section className="panel space-y-3 p-5">
        <h2>New workspace</h2>
        <form onSubmit={e => submit(e, "workspaces")} className="flex flex-wrap gap-2">
          <input name="name" className="field min-w-0 grow" required maxLength={100} placeholder="Workspace name" aria-label="Workspace name"/>
          <Button disabled={busy} variant="outline"><Plus/>Create workspace</Button>
        </form>
      </section>
    </div>
  );
}
