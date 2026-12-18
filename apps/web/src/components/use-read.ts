"use client";
import { useEffect, useState } from "react";
import { request } from "@/lib/work";
import { useAccount } from "./account";
import { message } from "./project-picker";

export function useRead<T>(path: string) {
  const { active } = useAccount();
  const workspace = active.workspace.id;
  const [revision, setRevision] = useState(0);
  const key = [workspace, path, revision].join("/");
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    let live = true;
    request<T>(workspace, path)
      .then(data => { if (live) setResult({ key, data }); })
      .catch(error => { if (live) setResult({ key, error: message(error) }); });
    return () => { live = false; };
  }, [key, path, workspace]);
  return { ...(result?.key === key ? result : {}), retry: () => setRevision(n => n + 1) };
}
