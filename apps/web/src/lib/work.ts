export const statuses = { TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done" };
export type Status = keyof typeof statuses;
type RecordBase = { id: string; description: string };
export type Project = RecordBase & { name: string; total: number; done: number };
export type Task = RecordBase & { title: string; projectId: string; status: Status };
export type Editor = { resource: "projects" | "tasks"; item?: Project | Task; deleting?: boolean };

export async function request<T = void>(workspaceId: string, path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/" + path, {
    cache: "no-store", signal: AbortSignal.timeout(10000), ...options,
    headers: { "X-Workspace-Id": workspaceId, "Content-Type": "application/json" }
  });
  if (!response.ok) {
    if ([401, 403].includes(response.status)) window.dispatchEvent(new Event("session-change"));
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Could not reach the workspace. Try again.");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
