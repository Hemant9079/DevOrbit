"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, FolderKanban, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { type Editor, type Project, type Task, statuses, request } from "@/lib/work";
import { Button } from "./ui/button";
import { WorkEditor } from "./work-editor";
import { useAccount } from "./account";

type Props = {
  mode: "projects" | "tasks" | "overview";
  initialProject?: string;
  children?: React.ReactNode;
};

export function Workspace({ mode, initialProject = "", children }: Props) {
  const [data, setData] = useState<{ projects: Project[]; tasks: Task[] }>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const [projectId, setProjectId] = useState(initialProject);
  const [status, setStatus] = useState("");
  const overview = mode === "overview";
  const { active } = useAccount();
  const workspaceId = active.workspace.id;
  const writable = active.role !== "VIEWER";
  const taskView = mode === "tasks";

  useEffect(() => {
    let current = true;
    Promise.all([
      request<Project[]>(workspaceId, "projects"),
      mode === "projects" ? [] : request<Task[]>(workspaceId, "tasks")
    ]).then(([projects, tasks]) => {
      if (current) setData({ projects, tasks });
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [revision, mode, workspaceId]);

  function refresh() {
    setEditor(undefined);
    setFailed(false);
    setData(undefined);
    setRevision(value => value + 1);
  }

  if (failed) return (
    <div role="alert" className="panel flex items-center justify-between gap-4 p-5">
      Could not load workspace data. <Button variant="outline" onClick={refresh}>Retry</Button>
    </div>
  );
  if (!data) return <p role="status" className="panel p-6 text-muted-foreground">Loading workspace…</p>;
  const { projects, tasks } = data;
  const names = new Map(projects.map(p => [p.id, p.name]));
  const selected = names.has(projectId) ? projectId : "";
  const filtered = tasks.filter(task =>
    (!selected || task.projectId === selected) && (!status || task.status === status));
  const needsProject = taskView && !projects.length;
  const createTask = taskView && !needsProject;
  const create = writable && (
    <Button onClick={() => setEditor({ resource: createTask ? "tasks" : "projects" })}>
      <Plus/>{createTask ? "Create task" : "Create project"}
    </Button>
  );

  function actions(item: Project | Task, name: string) {
    if (!writable) return null;
    const resource = "name" in item ? "projects" : "tasks";
    return (
      <div className="flex shrink-0 gap-1">
        <Button size="icon" variant="ghost" aria-label={"Edit " + name} onClick={() => setEditor({ resource, item })}><Pencil/></Button>
        <Button size="icon" variant="ghost" aria-label={"Delete " + name} onClick={() => setEditor({ resource, item, deleting: true })}><Trash2/></Button>
      </div>
    );
  }

  return (
    <>
      {!overview && <div className="mb-6 flex items-center justify-between gap-2">
        <h1>{taskView ? "Tasks" : "Projects"}</h1>{create}
      </div>}
      {taskView && projects.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <select aria-label="Filter by project" className="field max-w-full" value={selected}
            onChange={e => setProjectId(e.target.value)}>
            <option value="">All projects</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select aria-label="Filter by status" className="field" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      )}
      {!taskView && <section className="panel">
        <h2 className="flex items-center gap-2 border-b px-5 py-4">
          <FolderKanban size={17}/>Projects
          <span className="ml-auto text-xs font-normal text-muted-foreground">Tasks completed</span>
        </h2>
        {!projects.length && <div className="flex flex-col items-center px-6 py-9 text-center">
          {children}
          <h3 className="font-semibold">No projects yet</h3>
          <p className="mt-2 text-muted-foreground">{writable ? "Create a project to start tracking tasks." : "Projects shared by your team will appear here."}</p>
          {overview && <div className="mt-5">{create}</div>}
        </div>}
        {(overview ? projects.slice(0, 5) : projects).map(p => (
          <div key={p.id} className="flex items-center gap-3 border-b px-4 py-4 last:border-0 sm:px-5">
            <div className="min-w-0 flex-1">
              <Link className="font-medium wrap-anywhere hover:text-brand" href={"/tasks?project=" + p.id}>{p.name}</Link>
              {p.description && <p className="mt-1 line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{p.description}</p>}
            </div>
            <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
              <progress className="hidden h-1.5 w-24 accent-primary sm:block" aria-label={p.name + " progress"} value={p.done} max={p.total || 1}/>
              {p.done}/{p.total}
            </div>
            {!overview && actions(p, p.name)}
          </div>
        ))}
        {overview && projects.length > 0 && <More href="/projects" label="View all projects"/>}
      </section>}
      {(taskView || (overview && projects.length > 0)) && (
        <section className={overview ? "panel mt-5" : "panel"}>
          <h2 className="flex items-center gap-2 border-b px-5 py-4">
            <ListChecks size={17}/>{overview ? "Recently updated tasks" : "Task list"}
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              {filtered.filter(t => t.status === "DONE").length} of {filtered.length} done
            </span>
          </h2>
          {!filtered.length && <p className="p-8 text-center text-muted-foreground">
            {needsProject && writable ? "Create a project before adding tasks." : tasks.length ? "No tasks match your filters." : "No tasks yet."}
          </p>}
          {(overview ? filtered.slice(0, 5) : filtered).map(task => (
            <div key={task.id} className="flex items-center gap-3 border-b px-4 py-4 last:border-0 sm:px-5">
              <div className="min-w-0 flex-1">
                {writable ? <button className="text-left font-medium wrap-anywhere hover:text-brand" onClick={() => setEditor({ resource: "tasks", item: task })}>{task.title}</button>
                  : <span className="font-medium wrap-anywhere">{task.title}</span>}
                <p className="mt-1 truncate text-xs text-muted-foreground">{names.get(task.projectId)}</p>
                {!overview && task.description && <p className="mt-2 line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{task.description}</p>}
              </div>
              <span className={"shrink-0 text-xs " + (task.status === "DONE" ? "text-ok" : task.status === "IN_PROGRESS" ? "text-brand" : "text-muted-foreground")}>{statuses[task.status]}</span>
              {!overview && actions(task, task.title)}
            </div>
          ))}
          {overview && <More href="/tasks" label="View all tasks"/>}
        </section>
      )}
      {editor && <WorkEditor editor={editor} projects={projects} projectId={selected} close={() => setEditor(undefined)} saved={refresh}/>}
    </>
  );
}

function More({ href, label }: { href: string; label: string }) {
  return <Link className="flex items-center gap-2 px-5 py-3 text-xs font-medium text-brand hover:underline" href={href}>{label}<ArrowRight size={14}/></Link>;
}
