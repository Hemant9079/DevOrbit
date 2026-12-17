export const statuses = { TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done" };
export type Status = keyof typeof statuses;
type RecordBase = { id: string; description: string };
export type Project = RecordBase & { name: string; total: number; done: number };
export type Task = RecordBase & { title: string; projectId: string; status: Status };
export type Editor = { resource: "projects" | "tasks"; item?: Project | Task; deleting?: boolean };

export function request<T>(path: string): Promise<T>;
export function request(path: string, options: RequestInit): Promise<void>;
export async function request(path: string, options?: RequestInit): Promise<unknown> {
  const response = await fetch("/api/" + path, {
    cache: "no-store", signal: AbortSignal.timeout(10000), ...options
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Could not reach the workspace. Try again.");
  }
  if (!options) return response.json();
}
