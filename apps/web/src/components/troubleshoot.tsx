"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ListPlus, ScanSearch, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { request } from "@/lib/work";
import { useAccount } from "./account";
import { message } from "./project-picker";
import { Button } from "./ui/button";

type Context = { project: string; kind: "alert" | "log" | "run"; id: string };
type Preview = { input: string; model: string; receipt: string };
const titles = { alert: "Investigate monitoring alert", log: "Investigate application log", run: "Investigate failed delivery run" };

export function Troubleshoot(props: Context) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium text-brand hover:bg-accent">
      <ScanSearch size={15}/>Troubleshoot
    </Dialog.Trigger>
    {open && <Review {...props}/>}
  </Dialog.Root>;
}

function Review({ project, kind, id }: Context) {
  const { active } = useAccount();
  const [preview, setPreview] = useState<Preview>();
  const [consent, setConsent] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [editing, setEditing] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const workspace = active.workspace.id;
  const path = "assistance/" + project;
  async function analyze() {
    if (busy || (preview && !consent)) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        setPreview(await request<Preview>(workspace, path + "/preview", {
          method: "POST", body: JSON.stringify({ kind, id }),
        }));
      } else {
        const response = await request<{ suggestion: string }>(workspace, path + "/diagnose", {
          method: "POST", body: JSON.stringify({ kind, id, consent, receipt: preview.receipt }),
          signal: AbortSignal.timeout(30000),
        });
        setSuggestion(response.suggestion);
        setPreview(undefined);
      }
    } catch (e) {
      setPreview(undefined);
      setError(message(e));
    } finally { setBusy(false); setConsent(false); }
  }
  async function save(form: FormData) {
    if (!reviewed || busy) return;
    setBusy(true);
    setError("");
    try {
      await request(workspace, "tasks", { method: "POST", body: JSON.stringify({
        projectId: project, title: form.get("title"), description: form.get("description"),
      }) });
      setSaved(true);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50"/>
    <Dialog.Content className="panel fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto p-5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <Dialog.Title>{saved ? "Task created" : editing ? "Review task" : suggestion ? "Review AI suggestion" : "Troubleshoot with AI"}</Dialog.Title>
        <Dialog.Close className="rounded p-1 hover:bg-accent" aria-label="Close"><X size={17}/></Dialog.Close>
      </div>
      <Dialog.Description className="text-muted-foreground">
        {saved ? "The task is visible to project members." : editing ? "Edit the draft before sharing it with your workspace. Remove sensitive details." :
          suggestion ? "AI can be wrong. Verify this advice against your system before using it. No changes have been made." :
          "Review the selected evidence before sending it to OpenAI. Nothing is shared externally during preview."}
      </Dialog.Description>
      {error && <p role="alert">{error}</p>}
      {saved ? <Link href={"/tasks?project=" + project} className="inline-block text-brand hover:underline">View tasks</Link> :
        editing ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}>
          <label className="block">Title<input required name="title" maxLength={160} defaultValue={titles[kind]}
            onChange={() => setReviewed(false)} className="field mt-1 w-full"/></label>
          <label className="block">Description<textarea name="description" required rows={7} maxLength={2000}
            defaultValue={suggestion} onChange={() => setReviewed(false)} className="field mt-1 w-full"/></label>
          {suggestion.length > 2000 && <p>Shorten the draft to 2,000 characters before saving.</p>}
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)}/>
            I reviewed this draft and approve sharing it with the workspace.
          </label>
          <Button disabled={!reviewed || busy}>{busy ? "Saving…" : "Create task"}</Button>
        </form> : suggestion ? <>
          <p className="rounded border bg-background p-3 leading-6 wrap-anywhere whitespace-pre-wrap">{suggestion}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close className="px-3 text-muted-foreground hover:underline">Discard</Dialog.Close>
            <Button onClick={() => setEditing(true)}><ListPlus/>Draft task</Button>
          </div>
        </> : <>
          {preview && <>
            <p className="text-xs wrap-anywhere">OpenAI · {preview.model} · One request</p>
            <pre className="rounded border bg-background p-3 font-mono text-xs wrap-anywhere whitespace-pre-wrap">{preview.input}</pre>
            <p className="text-xs text-muted-foreground">Check for secrets and personal data. Provider retention rules and API charges may apply.</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" disabled={busy} checked={consent} onChange={e => setConsent(e.target.checked)}/>
              I agree to send this evidence to OpenAI for this request.
            </label>
          </>}
          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close className="px-3 text-muted-foreground hover:underline">{busy ? "Close" : "Cancel"}</Dialog.Close>
            <Button onClick={analyze} disabled={busy || (!!preview && !consent)}>
              {busy ? (preview ? "Analyzing…" : "Loading…") : preview ? "Send to OpenAI" : "Preview evidence"}
            </Button>
          </div>
        </>}
    </Dialog.Content>
  </Dialog.Portal>;
}
