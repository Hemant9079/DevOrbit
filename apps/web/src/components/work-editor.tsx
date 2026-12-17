import * as Dialog from "@radix-ui/react-dialog";
import { useState, type FormEvent } from "react";
import { type Editor, type Project, request, statuses } from "@/lib/work";
import { Button } from "./ui/button";
import { useAccount } from "./account";

type Props = {
  editor: Editor;
  projects: Project[];
  projectId: string;
  close: () => void;
  saved: () => void;
};

export function WorkEditor({ editor, projects, projectId, close, saved }: Props) {
  const { resource, item, deleting } = editor;
  const { active } = useAccount();
  const isTask = resource === "tasks";
  const task = item && "title" in item ? item : undefined;
  const label = isTask ? "task" : "project";
  const action = deleting ? "Delete" : item ? "Edit" : "Create";
  const name = item && ("name" in item ? item.name : item.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (!deleting && !String(data[isTask ? "title" : "name"]).trim()) {
      return setError("Enter a " + label + " name.");
    }
    setBusy(true);
    setError("");
    try {
      await request(active.workspace.id, resource + (item ? "/" + item.id : ""), {
        method: deleting ? "DELETE" : item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: deleting ? undefined : JSON.stringify(data),
      });
      saved();
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : "Could not save changes.");
    }
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !busy) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/55"/>
        <Dialog.Content className="panel fixed top-1/2 left-1/2 z-40 max-h-[90dvh] w-[min(92vw,460px)] -translate-1/2 overflow-auto p-6 shadow-xl">
          <Dialog.Title className="text-base font-semibold">{action} {label}</Dialog.Title>
          <Dialog.Description className="mt-2 text-muted-foreground wrap-anywhere">
            {deleting ? `Delete “${name}”? This cannot be undone.` : isTask ? "Assign this task to a project and set its status." : "Use a unique name for this project."}
          </Dialog.Description>
          <form onSubmit={submit} className="mt-5 space-y-4">
            {!deleting && <>
              <label className="block">{isTask ? "Task title" : "Project name"}
                <input className="field mt-1.5 w-full" name={isTask ? "title" : "name"} required maxLength={isTask ? 160 : 100} defaultValue={name}/>
              </label>
              {isTask && <>
                <label className="block">Project
                  <select className="field mt-1.5 w-full" required name="projectId" defaultValue={task?.projectId || projectId || projects[0]?.id}>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="block">Status
                  <select className="field mt-1.5 w-full" name="status" defaultValue={task?.status ?? "TODO"}>
                    {Object.entries(statuses).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
                  </select>
                </label>
              </>}
              <label className="block">Description <span className="text-muted-foreground">(optional)</span>
                <textarea className="field mt-1.5 w-full" name="description" rows={3} maxLength={2000} defaultValue={item?.description}/>
              </label>
            </>}
            {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
              <Button disabled={busy} className={deleting ? "bg-red-700" : ""}>
                {busy ? "Saving…" : deleting ? "Delete " + label : item ? "Save changes" : "Create " + label}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
