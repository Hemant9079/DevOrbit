"use client";

import Link from "next/link";

import { useEffect, useState, type FormEvent } from "react";
import { BookMarked, ExternalLink, GitBranch, GitCommitHorizontal, GitPullRequest, Link2, RefreshCw, Unlink } from "lucide-react";
import { request, type Project } from "@/lib/work";
import { useAccount } from "./account";
import { Button } from "./ui/button";
import { ProjectPicker, message } from "./project-picker";

type Repo = { fullName: string; private: boolean; githubId: string };
type Linked = Repo & { projectId: string; id: string };
type Source = { links: Linked[]; installed: boolean };
type Row = { name: string; protected: boolean } |
  { title: string; author?: string; sha: string; date?: string } |
  { title: string; author?: string; number: number; state: string };
const sections = [
  { path: "branches", label: "Branches", icon: GitBranch },
  { path: "commits", label: "Commits", icon: GitCommitHorizontal },
  { path: "pulls", label: "Pull requests", icon: GitPullRequest },
];

function Pager({ count, page, change }: { count: number; page: number; change: (page: number) => void }) {
  if (page === 1 && count < 20) return null;
  return <div className="flex items-center justify-between border-t p-3 text-xs">
    <Button variant="outline" disabled={page === 1} onClick={() => change(page - 1)}>Previous</Button>
    Page {page}
    <Button variant="outline" disabled={count < 20} onClick={() => change(page + 1)}>Next</Button>
  </div>;
}

function Activity({ repo }: { repo: Linked }) {
  const { active } = useAccount();
  const [section, setSection] = useState("branches");
  const [branch, setBranch] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; rows: Row[]; error?: string }>();
  const path = "repositories/" + repo.id + "/" + section + "?page=" + page +
    (branch ? "&branch=" + encodeURIComponent(branch) : "");
  const key = path + ":" + revision;
  const url = "https://github.com/" + repo.fullName;
  useEffect(() => {
    let current = true;
    request<Row[]>(active.workspace.id, path)
      .then(rows => { if (current) setResult({ key, rows }); })
      .catch(error => { if (current) setResult({ key, rows: [], error: message(error) }); });
    return () => { current = false; };
  }, [active.workspace.id, path, key]);

  function navigate(path: string, ref = "") {
    setPage(1);
    setSection(path);
    setBranch(ref);
  }
  return <div className="min-w-0">
    <div className="flex flex-wrap items-center gap-2 border-b p-4">
      <a href={url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 font-semibold hover:text-brand">
        <span className="wrap-anywhere">{repo.fullName}</span><ExternalLink size={14}/>
      </a>
      <Button className="ml-auto" size="icon" variant="ghost" aria-label="Refresh GitHub" onClick={() => setRevision(revision + 1)}><RefreshCw/></Button>
    </div>
    <div className="flex flex-wrap gap-1 border-b p-2">
      {sections.map(({ path, label, icon: Icon }) =>
        <Button key={path} variant="ghost" aria-pressed={section === path} className="px-2 text-xs aria-pressed:bg-selected aria-pressed:text-brand"
          onClick={() => navigate(path)}><Icon/>{label}</Button>)}
    </div>
    {branch && <button className="max-w-full p-4 text-xs wrap-anywhere text-brand" onClick={() => navigate("commits")}>
      Branch: {branch} · Clear filter
    </button>}
    {result?.key !== key ? <p role="status" className="p-5">Loading from GitHub…</p> :
      result.error ? <p role="alert" className="p-5">{result.error}</p> : <>
        {!result.rows.length && <p className="p-5 text-muted-foreground">No results on this page.</p>}
        {result.rows.map(row => "name" in row ?
          <button key={row.name} className="flex w-full items-center gap-3 border-b p-4 text-left hover:bg-accent"
            title="View branch commits" onClick={() => navigate("commits", row.name)}>
            <GitBranch className="shrink-0" size={15}/><code className="text-xs wrap-anywhere">{row.name}</code>
            {row.protected && <span className="ml-auto text-xs text-muted-foreground">Protected</span>}
          </button> :
          <div key={"sha" in row ? row.sha : row.number} className="flex flex-wrap items-center border-b">
          <a target="_blank" rel="noreferrer"
            href={url + ("sha" in row ? "/commit/" + row.sha : "/pull/" + row.number)}
            className="min-w-0 flex-1 p-4 hover:bg-accent">
            <p className="wrap-anywhere">{row.title}</p>
            <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
              <code>{"sha" in row ? row.sha.slice(0, 8) : "#" + row.number + " · " + row.state}</code>
              {row.author && " · " + row.author}
              {"date" in row && row.date && " · " + new Date(row.date).toLocaleDateString()}
            </p>
          </a>
          {"sha" in row && active.role !== "VIEWER" && <Link className="p-4 text-xs text-brand hover:underline"
            href={"/pipelines?project=" + repo.projectId + "&repo=" + repo.id + "&sha=" + row.sha}>Prepare CI</Link>}
          </div>)}
        <Pager count={result.rows.length} page={page} change={setPage}/>
      </>}
  </div>;
}

export function RepositoryBrowser() {
  const { active } = useAccount();
  const id = active.workspace.id;
  const [projects, setProjects] = useState<Project[]>();
  const [source, setSource] = useState<Source>();
  const [project, setProject] = useState("");
  const [selected, setSelected] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<{ rows: Repo[]; page: number; owner: string }>();
  const links = source?.links.filter(link => link.projectId === project) ?? [];
  const repo = links.find(link => link.id === selected) ?? links[0];
  const writable = active.role !== "VIEWER";
  useEffect(() => {
    let current = true;
    Promise.all([request<Project[]>(id, "projects"), request<Source>(id, "repositories")])
      .then(([projects, source]) => {
        if (!current) return;
        setProjects(projects);
        setSource(source);
        setProject(source.links[0]?.projectId ?? projects[0]?.id ?? "");
      }).catch(reason => { if (current) setError(message(reason)); });
    return () => { current = false; };
  }, [id]);

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await action(); } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }
  function discover(owner: string, page = 1) {
    return run(async () => {
      setMatches(undefined);
      const path = "repositories/discover?page=" + page + (owner ? "&owner=" + encodeURIComponent(owner) : "");
      setMatches({ rows: await request<Repo[]>(id, path), page, owner });
    });
  }
  function link(fullName: string, installation = false) {
    return run(async () => {
      const row = await request<Linked>(id, "repositories", {
        method: "POST", body: JSON.stringify({ projectId: project, fullName, installation })
      });
      setSource(current => current && { ...current, links: [...current.links, row] });
      setSelected(row.id);
      setMatches(undefined);
      setAdding(false);
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("repo")).trim()
      .replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, "").replace(/\.git$/, "");
    if (text.includes("/")) void link(text);
    else if (text) void discover(text);
  }
  function unlink(row: Linked) {
    if (!confirm("Unlink " + row.fullName + " from this project? The repository on GitHub will stay intact.")) return;
    void run(async () => {
      await request(id, "repositories/" + row.id, { method: "DELETE" });
      setSource(current => current && { ...current, links: current.links.filter(r => r.id !== row.id) });
    });
  }
  if (!projects || !source) return <p role="status">{error || "Loading repositories…"}</p>;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="mr-auto">Repositories</h1>
      <ProjectPicker projects={projects} value={project} change={value => {
        setProject(value); setSelected(""); setMatches(undefined); setError(""); setAdding(false);
      }}/>
      {writable && project && <Button disabled={busy} onClick={() => { setAdding(!adding); setError(""); }}>
        <Link2/>{adding ? "Cancel" : "Link repository"}
      </Button>}
    </div>
    {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
    {adding && <section className="panel space-y-3 p-4">
      <p className="text-muted-foreground">Enter a GitHub username to browse public repositories, or paste a public repository URL to link it.</p>
      <form className="flex flex-wrap gap-2" onSubmit={submit}>
        <input required name="repo" aria-label="GitHub username or repository" placeholder="Username or owner/repository" className="field min-w-0 flex-1"/>
        <Button disabled={busy}>Continue</Button>
        {source.installed && <Button type="button" variant="outline" disabled={busy} onClick={() => discover("")}>Browse GitHub App</Button>}
      </form>
      {!source.installed && active.role === "OWNER" && <p className="text-xs text-muted-foreground">Private repositories require a GitHub App installation for this workspace.</p>}
      {matches && <>
        {!matches.owner && <p>Linking shares repository activity with every workspace member.</p>}
        {!matches.rows.length && <p>No repositories found.</p>}
        {matches.rows.map(row => <div key={row.githubId} className="flex items-center gap-2 border-t pt-3">
          <span className="mr-auto wrap-anywhere">{row.fullName}{row.private && " · Private"}</span>
          <Button variant="outline" disabled={busy || links.some(link => link.githubId === row.githubId)}
            onClick={() => link(row.fullName, !matches.owner)}>{links.some(link => link.githubId === row.githubId) ? "Linked" : "Link"}</Button>
        </div>)}
        <Pager count={matches.rows.length} page={matches.page} change={page => discover(matches.owner, page)}/>
      </>}
    </section>}
    {busy && <p role="status">Contacting GitHub…</p>}
    {!repo ? <section className="panel p-10 text-center">
      <BookMarked className="mx-auto mb-3 text-brand"/><h2>No linked repositories</h2>
      <p className="mt-2 text-muted-foreground">{project ? "Linked branches, commits and pull requests will appear here." : "Create a project first."}</p>
    </section> : <section className="panel grid lg:grid-cols-[minmax(200px,30%)_1fr]">
      <div className="border-b p-2 lg:border-r lg:border-b-0">
        {links.map(row => <div key={row.id} className="flex items-center">
          <button onClick={() => setSelected(row.id)} aria-pressed={row.id === repo.id}
            className="flex-1 rounded p-3 text-left wrap-anywhere hover:bg-accent aria-pressed:bg-selected aria-pressed:text-brand">
            {row.fullName}{row.private && <span className="block text-xs">Private</span>}
          </button>
          {writable && (!row.private || active.role === "OWNER") &&
            <Button size="icon" variant="ghost" disabled={busy} aria-label={"Unlink " + row.fullName} onClick={() => unlink(row)}><Unlink/></Button>}
        </div>)}
      </div>
      <Activity key={repo.id} repo={repo}/>
    </section>}
  </div>;
}
