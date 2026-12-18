"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CircleCheck, CircleDashed, CircleX, RefreshCw, RotateCcw, Trash2, Workflow } from "lucide-react";
import { type Project, request } from "@/lib/work";
import { useAccount } from "./account";
import { Troubleshoot } from "./troubleshoot";
import { ProjectPicker, message } from "./project-picker";
import { Button } from "./ui/button";

type Page = "Pipelines" | "Deployments" | "Environment";
type Run = {
  id: string; kind: "CI" | "DEPLOY" | "ROLLBACK"; repository: string; githubId: string;
  sha: string; target: string; requester: string; approver: string | null;
  state: "REVIEW" | "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  createdAt: string; startedAt: string | null; finishedAt: string | null; buildNumber: number | null;
};
type Data = {
  repositories: { id: string; fullName: string; githubId: string }[];
  variables: { name: string; target: string; updatedAt: string }[];
  runs: Run[]; workerRepository: string | null; encryption: boolean;
};
const labels = { REVIEW: "Needs approval", QUEUED: "Queued", RUNNING: "Running", SUCCEEDED: "Succeeded",
  FAILED: "Failed", CANCELLED: "Cancelled" };

function Status({ state }: Pick<Run, "state">) {
  const Icon = state === "SUCCEEDED" ? CircleCheck : state === "FAILED" ? CircleX : CircleDashed;
  const color = state === "SUCCEEDED" ? "text-ok" : state === "FAILED" ? "text-red-500" : "text-muted-foreground";
  return <span className={"inline-flex items-center gap-1.5 text-xs " + color}><Icon size={15}/>{labels[state]}</span>;
}

export function Delivery({ page }: { page: Page }) {
  const { active } = useAccount();
  const workspace = active.workspace.id;
  const query = useSearchParams();
  const [projects, setProjects] = useState<Project[]>();
  const [error, setError] = useState("");
  const [selected, select] = useState(query.get("project"));
  useEffect(() => {
    let live = true;
    request<Project[]>(workspace, "projects").then(rows => { if (live) setProjects(rows); })
      .catch(e => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [workspace]);
  const project = projects?.find(row => row.id === selected) ?? projects?.[0];
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1>{page}</h1>
      {projects && <ProjectPicker projects={projects} value={project?.id ?? ""} change={select}/>}
    </header>
    {error ? <p role="alert">{error}</p> : !projects ? <p role="status">Loading projects…</p> :
      project ? <ProjectDelivery key={project.id} id={project.id} page={page}/> :
        <p className="panel p-6">Create a project to manage delivery.</p>}
  </div>;
}

function ProjectDelivery({ id, page }: { id: string; page: Page }) {
  const query = useSearchParams();
  const { user, active } = useAccount();
  const owner = active.role === "OWNER";
  const writable = active.role !== "VIEWER";
  const workspace = active.workspace.id;
  const path = "delivery/" + id;
  const [data, setData] = useState<Data>();
  const [target, setTarget] = useState("staging");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const [notice, setNotice] = useState("");
  const pipeline = page === "Pipelines";
  const environment = page === "Environment";
  const prefill = query.get("project") === id;

  useEffect(() => {
    let live = true;
    request<Data>(workspace, path).then(result => {
      if (live) { setData(result); setError(""); }
    }).catch(e => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [workspace, path, revision]);

  async function write(route: string, body: object, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(workspace, path + route, {
        method: route === "/variables" ? "PUT" : "POST", body: JSON.stringify(body),
      });
      setNotice(success);
      refresh(n => n + 1);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  if (!data) return error ? <div role="alert">{error} <Button variant="outline" onClick={() => refresh(n => n + 1)}>Retry</Button></div>
    : <p role="status">Loading delivery history…</p>;
  const runs = data.runs.filter(r => pipeline ? r.kind === "CI" : r.target === target);
  const variables = data.variables.filter(v => v.target === target);
  const current = runs.find(r => r.state === "SUCCEEDED");
  const passed = data.runs.filter(r => r.kind === "CI" && r.state === "SUCCEEDED");
  const unbound = !data.workerRepository || runs.some(r => r.state === "QUEUED" && r.githubId !== data.workerRepository);
  const selectedRun = passed.find(r => prefill && r.id === query.get("run"));
  function decide(row: Run, decision: "approve" | "cancel" | "abandon") {
    const prompt = decision === "approve" ? "Approve " + row.kind.toLowerCase() + " of " + row.repository + " at " + row.sha + " to " + row.target + "?" :
      decision === "cancel" ? "Cancel this request?" : "Confirm Jenkins has stopped. Marking this run failed will not stop the job.";
    if (window.confirm(prompt)) void write("/runs/" + row.id, { decision }, "Run updated.");
  }
  return <>
    <div className="flex flex-wrap items-center gap-3">
      {!pipeline && <select aria-label="Environment" className="field" value={target}
        onChange={event => { setTarget(event.target.value); setNotice(""); setError(""); }}>
        <option value="staging">Staging</option><option value="production">Production</option>
      </select>}
      <Link className="text-brand hover:underline" href={pipeline ? "/repositories" : (environment ? "/deployments" : "/environment") + "?project=" + id}>
        {pipeline ? "Browse commits" : environment ? "View deployments" : "Manage variables"}
      </Link>
      <Button className="ml-auto" variant="outline" disabled={busy} onClick={() => { setNotice(""); refresh(n => n + 1); }}><RefreshCw/> Refresh</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p className="text-ok" role="status">{notice}</p>}
    {environment ? <section className="panel divide-y">
      <div className="space-y-3 p-4">
        <h2>Deployment variables</h2>
        <p className="text-muted-foreground">Values are write-only. Only the release worker receives them. Saving an existing name replaces its value.</p>
        {!data.encryption ? <p>Configure the API encryption key to save variables.</p> : owner &&
          <form key={target} className="flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            const name = fields.get("name");
            if (variables.some(v => v.name === name) && !window.confirm("Replace " + name + " in " + target + "?")) return;
            void write("/variables", { name, target, value: fields.get("value") }, "Variable saved.");
            form.reset();
          }}>
            <input required className="field min-w-0 flex-1 font-mono" name="name" aria-label="Variable name" placeholder="APP_NAME"
              pattern="APP_[A-Z0-9_]{1,60}" title="Use APP_ followed by 1–60 uppercase letters, digits or underscores"/>
            <input required className="field min-w-0 flex-1" name="value" type="password" maxLength={4096} autoComplete="new-password" aria-label="Secret value" placeholder="Value"/>
            <Button disabled={busy}>Save variable</Button>
          </form>}
      </div>
      {!variables.length && <p className="p-4 text-muted-foreground">No variables for {target}.</p>}
      {variables.map(v => <div key={v.name} className="flex flex-wrap items-center gap-3 p-4">
        <code className="wrap-anywhere">{v.name}</code>
        <span className="text-xs text-muted-foreground">Updated {new Date(v.updatedAt).toLocaleString()}</span>
        {owner && <Button disabled={busy} variant="ghost" size="icon" className="ml-auto" aria-label={"Delete " + v.name}
          onClick={() => { if (window.confirm("Delete " + v.name + " from " + target + "?"))
            void write("/variables", { name: v.name, target, value: null }, "Variable removed."); }}><Trash2/></Button>}
      </div>)}
    </section> : <>
      {unbound && <p className="text-sm text-muted-foreground">Jenkins is unconfigured for {data.workerRepository ? "a queued repository" : "this project"}. Unmatched runs stay queued.</p>}
      {writable && <section className="panel space-y-3 p-4">
        <h2>{pipeline ? "Run a pipeline" : "Request deployment to " + target}</h2>
        {pipeline ? !data.repositories.length ? <Link className="text-brand" href="/repositories">Link a GitHub repository to start CI</Link> :
          <form className="flex flex-wrap gap-2" onSubmit={e => {
            e.preventDefault();
            void write("/runs", { kind: "CI", ...Object.fromEntries(new FormData(e.currentTarget)) }, "Pipeline queued.");
          }}>
            <select required className="field min-w-0 max-w-full" aria-label="Repository" name="repositoryId" defaultValue={prefill ? query.get("repo") ?? "" : ""}>
              <option value="">Select repository</option>
              {data.repositories.map(repo => <option key={repo.id} value={repo.id}>{repo.fullName}{data.workerRepository !== repo.githubId && " (no worker)"}</option>)}
            </select>
            <input className="field min-w-0 flex-auto font-mono text-xs" aria-label="Commit SHA" name="sha" required pattern="[a-f0-9]{40}"
              title="40 lowercase hexadecimal characters" placeholder="Full commit SHA" defaultValue={prefill ? query.get("sha") ?? "" : ""}/>
            <Button disabled={busy}><Workflow/>Queue CI</Button>
          </form> : !passed.length ? <Link className="text-brand" href={"/pipelines?project=" + id}>Run CI successfully before requesting deployment</Link> :
          <form className="flex flex-wrap gap-2" onSubmit={e => {
            e.preventDefault();
            const sourceId = new FormData(e.currentTarget).get("sourceId");
            void write("/runs", { kind: "DEPLOY", sourceId, target }, "Deployment requested. Owner approval required.");
          }}>
            <select className="field min-w-0 max-w-full" required name="sourceId" aria-label="Successful pipeline" defaultValue={selectedRun?.id ?? ""}>
              <option value="">Select successful pipeline</option>
              {passed.map(r => <option key={r.id} value={r.id}>{r.repository} · {r.sha.slice(0, 10)} · #{r.buildNumber}</option>)}
            </select>
            <Button disabled={busy}>Request approval</Button>
          </form>}
      </section>}
      <section className="panel divide-y">
        <h2 className="px-4 py-3">{pipeline ? "Pipeline runs" : "Deployment history"}</h2>
        {!runs.length && <p className="p-6 text-muted-foreground">{pipeline ? "No CI runs for this project." : "No releases for " + target + "."}</p>}
        {runs.map(row => <article key={row.id} className="flex flex-wrap items-center gap-4 p-4">
          <div className="min-w-0 flex-auto space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium wrap-anywhere">{row.repository}</span>
              <code className="text-xs" title={row.sha}>{row.sha.slice(0, 10)}</code>
              <Status state={row.state}/>
              {!pipeline && current === row && <span className="text-xs text-brand">Current</span>}
            </div>
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">{row.kind} · {new Date(row.createdAt).toLocaleString()}{row.buildNumber && " · Jenkins #" + row.buildNumber}</summary>
              <div className="mt-2 space-y-1 wrap-anywhere">
                <p>Commit <code>{row.sha}</code></p><p>Run {row.id}</p>
                <p>Requested by {row.requester}</p>
                {row.approver && <p>Approved by {row.approver}</p>}
                {row.startedAt && <p>Started {new Date(row.startedAt).toLocaleString()}</p>}
                {row.finishedAt && <p>Finished {new Date(row.finishedAt).toLocaleString()}</p>}
              </div>
            </details>
          </div>
          {writable && <div className="flex flex-wrap gap-2">
            {row.state === "FAILED" && <Troubleshoot project={id} kind="run" id={row.id}/>}
            {row.state === "REVIEW" && owner && <Button disabled={busy} onClick={() => decide(row, "approve")}>Approve</Button>}
            {["REVIEW", "QUEUED"].includes(row.state) && (owner || user.id === row.requester) &&
              <Button disabled={busy} variant="outline" onClick={() => decide(row, "cancel")}>Cancel</Button>}
            {owner && row.state === "RUNNING" && <Button disabled={busy} variant="outline" onClick={() => decide(row, "abandon")}>Mark failed</Button>}
            {row.state === "SUCCEEDED" && (pipeline ?
              <Button asChild variant="outline"><Link href={"/deployments?project=" + id + "&run=" + row.id}>Deploy</Link></Button> :
              current?.githubId === row.githubId && current.sha !== row.sha &&
                <Button disabled={busy} variant="outline" onClick={() => void write("/runs", { kind: "ROLLBACK", sourceId: row.id }, "Rollback requested. Owner approval required.")}>
                  <RotateCcw/>Request rollback</Button>)}
          </div>}
        </article>)}
      </section>
    </>}
  </>;
}
