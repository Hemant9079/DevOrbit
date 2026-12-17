import { Workspace } from "@/components/workspace";

export const metadata = { title: "Tasks" };
export default async function Tasks({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  return <Workspace key={project} mode="tasks" initialProject={typeof project === "string" ? project : ""} />;
}
