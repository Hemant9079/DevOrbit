"use client";

import { useEffect, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import * as Dialog from "@radix-ui/react-dialog";
import { CheckSquare, Copy, FileText, Pencil, Plus, Trash2, X } from "lucide-react";
import { request, type Project } from "@/lib/work";
import { Button } from "./ui/button";
import { useAccount } from "./account";
import { message, ProjectPicker } from "./project-picker";

type Kind = "DOCUMENT" | "CHECKLIST";
type Item = { text: string; done: boolean };
type Entry = {
  id: string; title: string; projectId: string | null; kind: Kind;
  body: string; items: Item[]; version: number; updatedAt: string;
};
type Draft = { type: "edit" | "create" | "copy"; kind: Kind; source?: Entry };
const labels = { DOCUMENT: "document", CHECKLIST: "checklist" };

function Preview({ body }: { body: string }) {
  return <div className="markdown wrap-anywhere">
    <Markdown skipHtml disallowedElements={["img"]} components={{
      a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    }}>{body}</Markdown>
  </div>;
}

function Editor({ draft, projects, project, close, saved }: {
  draft: Draft; projects: Project[]; project: string; close: () => void; saved: (row: Entry) => void;
}) {
  const { active } = useAccount();
  const { source, type, kind } = draft;
  const copying = type === "copy";
  const template = !project;
  const [destination, setDestination] = useState(projects[0]?.id ?? "");
  const [title, setTitle] = useState(source?.title ?? "");
  const [body, setBody] = useState(source?.body ?? "");
  const [items, setItems] = useState<Item[]>(source?.items ?? (kind === "CHECKLIST" ? [{ text: "", done: false }] : []));
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const action = copying ? (template ? "Use template" : "Save as template") :
    (source ? "Edit " : "New ") + labels[kind] + (template ? " template" : "");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim() || (!copying && (kind === "DOCUMENT" ? !body.trim() : items.some(item => !item.text.trim())))) {
      setError("Enter a title and complete the content."); return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = copying ? { title, projectId: template ? destination : null } :
        source ? { title, body, items, version: source.version } :
        { title, kind, projectId: project || null, body, items };
      const path = source ? "entries/" + source.id + (copying ? "/copy" : "") : "entries";
      saved(await request<Entry>(active.workspace.id, path, {
        method: type === "edit" ? "PUT" : "POST", body: JSON.stringify(payload)
      }));
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }

  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-30 bg-black/55"/>
      <Dialog.Content aria-describedby={undefined} className="panel fixed top-1/2 left-1/2 z-40 max-h-[92dvh] w-[min(94vw,680px)] -translate-1/2 overflow-auto p-5 sm:p-6">
        <Dialog.Title className="mb-4 text-base font-semibold">{action}</Dialog.Title>
        <form className="space-y-4" onSubmit={submit}>
          {copying && template && <ProjectPicker projects={projects} value={destination} change={setDestination}/>}
          <label className="block">Title
            <input className="field mt-1.5 w-full" maxLength={160} required value={title} onChange={e => setTitle(e.target.value)}/>
          </label>
          {copying ? <p className="text-muted-foreground">Creates an independent copy. All checklist items start unchecked.</p> : <>
            <div className="flex items-center justify-between">
              <label htmlFor="markdown">{kind === "DOCUMENT" ? "Markdown" : "Notes (optional)"}</label>
              <Button type="button" variant="ghost" onClick={() => setPreview(!preview)}>{preview ? "Write" : "Preview"}</Button>
            </div>
            {preview ? <div className="min-h-24 rounded-md border p-3"><Preview body={body}/></div> :
              <textarea id="markdown" rows={kind === "DOCUMENT" ? 12 : 3} maxLength={20000} className="field w-full font-mono text-[13px]"
                value={body} onChange={e => setBody(e.target.value)}/>}
            {kind === "CHECKLIST" && <div className="space-y-2">
              {items.map((item, i) => <div key={i} className="flex items-center gap-2">
                <input aria-label={"Item " + (i + 1)} placeholder={"Item " + (i + 1)} className="field min-w-0 flex-1" required maxLength={240}
                  value={item.text} onChange={e => setItems(items.map((row, j) => i === j ? { ...row, text: e.target.value } : row))}/>
                <Button type="button" variant="ghost" size="icon" disabled={items.length === 1} aria-label={"Remove item " + (i + 1)}
                  onClick={() => setItems(items.filter((_, j) => i !== j))}><X/></Button>
              </div>)}
              <Button type="button" variant="outline" disabled={items.length >= 100} onClick={() => setItems([...items, { text: "", done: false }])}><Plus/>Add item</Button>
            </div>}
          </>}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
            <Button disabled={busy || (copying && template && !destination)}>{busy ? "Saving…" : copying ? action : "Save"}</Button>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function Library() {
  const { active } = useAccount();
  const id = active.workspace.id;
  const writable = active.role !== "VIEWER";
  const [projects, setProjects] = useState<Project[]>();
  const [project, setProject] = useState("");
  const [templates, setTemplates] = useState(false);
  const [rows, setRows] = useState<Entry[]>();
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const entry = rows?.find(row => row.id === selected) ?? rows?.[0];
  const scope = templates ? "" : project;

  useEffect(() => {
    let current = true;
    request<Project[]>(id, "projects").then(data => {
      if (!current) return;
      setProjects(data);
      setProject(data[0]?.id ?? "");
      if (!data.length) setTemplates(true);
    }).catch(reason => { if (current) setError(message(reason)); });
    return () => { current = false; };
  }, [id]);

  useEffect(() => {
    if (!projects || (!templates && !project)) return;
    let current = true;
    request<Entry[]>(id, "entries" + (scope ? "?projectId=" + scope : ""))
      .then(data => { if (current) setRows(data); })
      .catch(reason => { if (current) setError(message(reason)); });
    return () => { current = false; };
  }, [projects, scope, project, templates, id, revision]);

  function navigate(template: boolean, projectId: string, entryId = "") {
    setRows(undefined); setError(""); setSelected(entryId);
    setProject(projectId); setTemplates(template); setRevision(n => n + 1);
  }
  function saved(row: Entry) {
    setDraft(undefined);
    navigate(!row.projectId, row.projectId ?? project, row.id);
  }
  async function change(row: Entry, index?: number) {
    const deleting = index === undefined;
    if (deleting && !confirm("Delete “" + row.title + "”? This cannot be undone.")) return;
    setBusy(true); setError("");
    const items = row.items.map((item, i) => i === index ? { ...item, done: !item.done } : item);
    try {
      const updated = await request<Entry | undefined>(id, "entries/" + row.id, {
        method: deleting ? "DELETE" : "PUT",
        body: JSON.stringify(deleting ? { version: row.version } : { title: row.title, body: row.body, version: row.version, items }),
      });
      setRows(current => current?.flatMap(r => r.id !== row.id ? [r] : updated ? [updated] : []));
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="mr-auto">Documentation</h1>
      {projects && !templates && <ProjectPicker projects={projects} value={project} change={p => navigate(false, p)}/>}
    </div>
    <div className="flex flex-wrap items-center gap-2 border-b pb-3">
      <Button variant={templates ? "ghost" : "outline"} disabled={busy || !project} onClick={() => navigate(false, project)}>Project files</Button>
      <Button variant={templates ? "outline" : "ghost"} disabled={busy} onClick={() => navigate(true, project)}>Templates</Button>
      {writable && projects && <div className="ml-auto flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setDraft({ type: "create", kind: "CHECKLIST" })}><CheckSquare/>New checklist</Button>
        <Button disabled={busy} onClick={() => setDraft({ type: "create", kind: "DOCUMENT" })}><Plus/>New document</Button>
      </div>}
    </div>
    {templates && <p className="text-muted-foreground">Templates are shared across this workspace. Use one to create a project file.</p>}
    {error && <p role="alert">{error} <button className="text-brand" onClick={() => location.reload()}>Reload</button></p>}
    {!rows && !error && <p role="status">Loading files…</p>}
    {rows && !entry && <section className="panel p-12 text-center">
      <FileText className="mx-auto mb-3 text-brand"/>
      <h2>{templates ? "No templates yet" : "No project files yet"}</h2>
      <p className="mt-2 text-muted-foreground">{templates ? "Reusable documents and checklists will appear here." : "Keep project notes, guides and checklists here."}</p>
    </section>}
    {rows && entry && <section className="panel grid lg:grid-cols-[minmax(200px,28%)_1fr]">
      <nav aria-label="Files" className="max-h-56 space-y-1 overflow-auto border-b p-2 lg:max-h-[70vh] lg:border-r lg:border-b-0">
        {rows.map(row => <button key={row.id} aria-pressed={entry.id === row.id} onClick={() => setSelected(row.id)}
          className="flex w-full items-center gap-2 rounded p-3 text-left hover:bg-accent aria-pressed:bg-selected aria-pressed:text-brand">
          {row.kind === "DOCUMENT" ? <FileText size={16} className="shrink-0"/> : <CheckSquare size={16} className="shrink-0"/>}
          <span className="truncate">{row.title}</span>
        </button>)}
      </nav>
      <article className="min-h-80 min-w-0 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center gap-2 border-b pb-4">
          <div className="mr-auto min-w-0">
            <h2 className="text-base wrap-anywhere">{entry.title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">Updated {new Date(entry.updatedAt).toLocaleString()}</p>
          </div>
          {writable && <>
            <Button variant="outline" disabled={busy} onClick={() => setDraft({ type: "copy", source: entry, kind: entry.kind })}>
              <Copy/>{templates ? "Use template" : "Save as template"}
            </Button>
            <Button variant="ghost" size="icon" aria-label="Edit file" disabled={busy} onClick={() => setDraft({ type: "edit", source: entry, kind: entry.kind })}><Pencil/></Button>
            <Button variant="ghost" size="icon" aria-label="Delete file" disabled={busy} onClick={() => change(entry)}><Trash2/></Button>
          </>}
        </div>
        <Preview body={entry.body}/>
        {entry.kind === "CHECKLIST" && <div className="mt-4">
          {!templates && <p className="mb-2 text-xs text-muted-foreground">{entry.items.filter(row => row.done).length} of {entry.items.length} done</p>}
          {entry.items.map((item, index) => <label key={index} className="flex items-center gap-3 border-b py-3 last:border-0">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" disabled={templates || busy || !writable}
              checked={item.done} onChange={() => change(entry, index)}/>
            <span className={item.done ? "text-muted-foreground line-through wrap-anywhere" : "wrap-anywhere"}>{item.text}</span>
          </label>)}
        </div>}
      </article>
    </section>}
    {draft && projects && <Editor draft={draft} projects={projects} project={scope} close={() => setDraft(undefined)} saved={saved}/>}
  </div>;
}
