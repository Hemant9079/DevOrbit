"use client";

import { useEffect, useState } from "react";
import { Box, Cloud, FileCode, Layers, RefreshCw } from "lucide-react";
import { request, type Project } from "@/lib/work";
import { useAccount } from "./account";
import { ProjectPicker, message } from "./project-picker";
import { Button } from "./ui/button";

const sources = [
  { id: "docker", title: "Docker", icon: Box, description: "Containers and images labeled for this project." },
  { id: "aws", title: "AWS", icon: Cloud, description: "EC2 instances tagged for this project in the configured region." },
  { id: "terraform", title: "Terraform", icon: Layers, description: "Resource addresses in state. Instance keys are hidden." },
  { id: "ansible", title: "Ansible", icon: FileCode, description: "YAML files in the playbook directory. Contents are not inspected." },
];
type Resource = { kind: string; name: string; detail: string; state?: string };
type Snapshot = { configured: boolean; checkedAt?: string; resources: Resource[] };

function useRead<T>(path: string) {
  const { active } = useAccount();
  const workspace = active.workspace.id;
  const [revision, setRevision] = useState(0);
  const key = [workspace, path, revision].join("/");
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    let live = true;
    request<T>(workspace, path)
      .then(data => { if (live) setResult({ key, data }); })
      .catch(error => { if (live) setResult({ key, error: message(error) }); });
    return () => { live = false; };
  }, [key, path, workspace]);
  return { ...(result?.key === key ? result : {}), retry: () => setRevision(n => n + 1) };
}

function Resources({ path }: { path: string }) {
  const { data, error, retry } = useRead<Snapshot>(path);
  const [filter, setFilter] = useState("");
  const rows = data?.resources.filter(row =>
    [row.name, row.kind, row.state, row.detail].join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  return <>
    <div className="flex flex-wrap items-center gap-3 border-b p-3">
      {data?.resources.length ? <input type="search" className="field min-w-0 flex-1 sm:max-w-72"
        aria-label="Filter resources" placeholder="Filter resources" value={filter} onChange={event => setFilter(event.target.value)}/> : null}
      {data?.checkedAt && <span className="text-xs text-muted-foreground">Checked {new Date(data.checkedAt).toLocaleTimeString()}</span>}
      <Button className="ml-auto" variant="outline" onClick={retry} disabled={!error && !data}><RefreshCw/>Refresh</Button>
    </div>
    {error ? <p className="p-5" role="alert">{error}</p> :
      !data ? <p className="p-5" role="status">Reading inventory…</p> :
      !data.configured ? <div className="space-y-1 p-5"><h2>Not configured for this project</h2>
        <p className="text-muted-foreground">Ask the API administrator to enable this source using the infrastructure setup in the README.</p></div> :
      !rows?.length ? <p role="status" className="p-5">{data.resources.length ? "No matching resources." : "No resources found."}</p> :
      <ul className="divide-y">{rows.map((row, index) => <li key={index}
        className="grid items-center gap-1 px-4 py-3 sm:grid-cols-[6rem_minmax(0,2fr)_minmax(0,1fr)_6rem] sm:gap-4">
        <span className="text-xs text-muted-foreground">{row.kind}</span>
        <code className="text-xs wrap-anywhere">{row.name}</code>
        <span className="text-xs wrap-anywhere text-muted-foreground">{row.detail}</span>
        {row.state && <span className="text-xs wrap-anywhere sm:text-right">{row.state}</span>}
      </li>)}</ul>}
  </>;
}

export function Inventory() {
  const { data: projects, error, retry } = useRead<Project[]>("projects");
  const [selected, select] = useState("");
  const [source, choose] = useState(sources[0]);
  const project = projects?.find(p => p.id === selected) ?? projects?.[0];
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1>Infrastructure</h1>
      {projects && <ProjectPicker projects={projects} value={project?.id ?? ""} change={select}/>}
    </header>
    {error ? <p role="alert">{error} <Button variant="outline" onClick={retry}>Retry</Button></p> :
      !projects ? <p role="status">Loading projects…</p> : !project ?
        <p className="panel p-6">Create a project to view infrastructure.</p> :
        <section className="panel">
          <div className="flex flex-wrap gap-1 border-b p-2" role="group" aria-label="Inventory source">
            {sources.map(item => <Button key={item.id} variant="ghost" aria-pressed={item === source}
              className="aria-pressed:bg-selected aria-pressed:text-brand" onClick={() => choose(item)}>
              <item.icon/>{item.title}</Button>)}
          </div>
          <div className="space-y-1 border-b p-4">
            <h2>{source.title} inventory</h2>
            <p className="text-muted-foreground">{source.description}</p>
          </div>
          <Resources key={project.id + source.id} path={"infrastructure/" + project.id + "/" + source.id}/>
        </section>}
  </div>;
}
