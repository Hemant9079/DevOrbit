import Link from "next/link";
import type { Project } from "@/lib/work";

export function ProjectPicker({ projects, value, change }: {
  projects: Project[]; value: string; change: (id: string) => void;
}) {
  if (!projects.length) return <Link className="text-brand hover:underline" href="/projects">Go to Projects</Link>;
  return (
    <select className="field min-w-0 max-w-full sm:max-w-60" aria-label="Project" value={value}
      onChange={event => change(event.target.value)}>
      {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : "Could not complete the request.";
}
