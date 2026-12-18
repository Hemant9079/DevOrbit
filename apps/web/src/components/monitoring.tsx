"use client";

import { useState } from "react";
import { Activity, Bell, Check, RefreshCw, ScrollText } from "lucide-react";
import { request, type Project } from "@/lib/work";
import { useAccount } from "./account";
import { message, ProjectPicker } from "./project-picker";
import { Button } from "./ui/button";
import { useRead } from "./use-read";
import { Troubleshoot } from "./troubleshoot";

type Reading = {
  id: string; service: string; source: string; status: string; detail: string;
  checkedAt: string; openedAt: string | null; acknowledgedAt: string | null; stale: boolean;
};
type Snapshot = {
  checks: Reading[];
  logs: { id: string; level: string; service: string; receivedAt: string; message: string }[];
  more: boolean;
  sources: { http: boolean; nagios: boolean; logs: boolean };
};
function tone(value: string) {
  if (value === "OK") return "text-ok";
  if (["ERROR", "CRITICAL"].includes(value)) return "text-red-700 dark:text-red-400";
  if (["UNKNOWN", "WARN", "WARNING"].includes(value)) return "text-amber-800 dark:text-amber-400";
  return "text-muted-foreground";
}
const time = (date: string) => new Date(date).toLocaleString();

function ProjectMonitor({ project }: { project: string }) {
  const { active } = useAccount();
  const [service, setService] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState("");
  const [failure, setFailure] = useState("");
  const path = "monitoring/" + project;
  const params = new URLSearchParams({ page: String(page) });
  if (level) params.set("level", level);
  if (service) params.set("service", service);
  const { data, error, retry } = useRead<Snapshot>(path + "?" + params);
  const alerts = data?.checks.filter(row => row.openedAt);
  async function acknowledge(row: Reading) {
    setPending(row.id);
    setFailure("");
    try {
      await request(active.workspace.id, path + "/alerts/" + row.id + "/acknowledge", {
        method: "POST", body: JSON.stringify({ openedAt: row.openedAt }),
      });
      retry();
    } catch (e) { setFailure(message(e)); }
    finally { setPending(""); }
  }
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-xs text-muted-foreground">Last 7 days · Refresh to see new reports</span>
      <Button className="ml-auto" variant="outline" disabled={!data && !error}
        onClick={() => { setFailure(""); retry(); }}><RefreshCw/>Refresh</Button>
    </div>
    {failure && <p role="alert">{failure}</p>}
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading monitoring data…</p> : <>
      <section className="panel divide-y">
        <h2 className="flex items-center gap-2 p-4"><Activity size={16}/>Health checks</h2>
        {!data.checks.length && <p className="p-4 text-muted-foreground">
          {data.sources.http || data.sources.nagios ? "Waiting for the first check." : "Configure HTTP or Nagios reporting for this project on the API host."}
        </p>}
        {data.checks.map(row => <article key={row.id} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-auto">
            <p className="font-medium wrap-anywhere">{row.service}</p>
            <p className="mt-1 text-xs text-muted-foreground">{row.source} · {row.detail} · {time(row.checkedAt)}</p>
          </div>
          <span className={"font-mono text-xs " + tone(row.stale ? "UNKNOWN" : row.status)}>
            {row.stale ? "STALE · last " : ""}{row.status}
          </span>
        </article>)}
      </section>
      <section className="panel divide-y">
        <h2 className="flex items-center gap-2 p-4"><Bell size={16}/>Open alerts</h2>
        {!alerts?.length && <p className="p-4 text-muted-foreground">No open alerts reported.</p>}
        {alerts?.map(row => <article key={row.id} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-auto">
            <p className="wrap-anywhere">{row.service} · <span className={tone(row.status)}>{row.status}</span></p>
            <p className="mt-1 text-xs text-muted-foreground">Opened {time(row.openedAt!)}{row.stale && " · Stale report"}</p>
          </div>
          {active.role !== "VIEWER" && <Troubleshoot project={project} kind="alert" id={row.id}/>}
          {row.acknowledgedAt ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Check size={14}/>Acknowledged {time(row.acknowledgedAt)}</span> :
            active.role !== "VIEWER" && <Button variant="outline" disabled={!!pending}
              onClick={() => acknowledge(row)}>Acknowledge</Button>}
        </article>)}
      </section>
      <section className="panel divide-y">
        <h2 className="flex items-center gap-2 p-4"><ScrollText size={16}/>Application logs</h2>
        <form className="flex flex-wrap gap-2 p-3" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setLevel(String(form.get("level")));
          setService(String(form.get("service")).trim());
          setPage(1);
        }}>
          <input className="field min-w-0 basis-full sm:basis-56" name="service" defaultValue={service}
            aria-label="Service name" placeholder="Filter by service" maxLength={80}/>
          <select className="field" name="level" defaultValue={level} aria-label="Log level">
            <option value="">All levels</option>
            {["DEBUG", "INFO", "WARN", "ERROR"].map(item => <option key={item}>{item}</option>)}
          </select>
          <Button variant="outline">Apply filters</Button>
          {(level || service) && <Button type="button" variant="ghost" onClick={() => {
            setService(""); setLevel(""); setPage(1);
          }}>Clear</Button>}
        </form>
        {!data.sources.logs && <p className="px-4 py-3 text-xs text-muted-foreground">External log ingestion is disabled for this project.</p>}
        {!data.logs.length && <p className="p-4 text-muted-foreground">{level || service ? "No matching logs." : "No log entries on this page."}</p>}
        {data.logs.map(row => <article className="grid items-start gap-1 p-3 text-xs lg:grid-cols-[11rem_4rem_8rem_minmax(0,1fr)]" key={row.id}>
          <time className="text-muted-foreground" dateTime={row.receivedAt}>{time(row.receivedAt)}</time>
          <code className={tone(row.level)}>{row.level}</code>
          <span className="wrap-anywhere">{row.service}</span>
          <div className="flex min-w-0 flex-wrap items-start gap-2">
            <code className="min-w-0 flex-auto wrap-anywhere whitespace-pre-wrap">{row.message}</code>
            {active.role !== "VIEWER" && ["WARN", "ERROR"].includes(row.level) && row.message !== "[redacted]" &&
              <Troubleshoot project={project} kind="log" id={row.id}/>}
          </div>
        </article>)}
        {(data.more || page > 1) && <div className="flex items-center justify-between p-3">
          <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
          Page {page}
          <Button variant="outline" disabled={!data.more} onClick={() => setPage(page + 1)}>Next</Button>
        </div>}
      </section>
    </>}
  </>;
}

export function Monitoring() {
  const { data, retry, error } = useRead<Project[]>("projects");
  const [selected, select] = useState("");
  const project = data?.find(p => p.id === selected) ?? data?.[0];
  return <div className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1>Monitoring</h1>
      {data && <ProjectPicker projects={data} value={project?.id ?? ""} change={select}/>}
    </header>
    {error ? <p role="alert">{error} <Button variant="outline" onClick={retry}>Retry</Button></p> :
      !data ? <p role="status">Loading projects…</p> : project ? <ProjectMonitor key={project.id} project={project.id}/> :
        <p className="panel p-6">Create a project to start monitoring.</p>}
  </div>;
}
