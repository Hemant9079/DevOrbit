"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";

export function Health() {
  const [status, setStatus] = useState("Checking API");
  const [attempt, setAttempt] = useState(0);
  const checking = status === "Checking API";

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch("/api/health", {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
        });
        if (!response.ok || (await response.json()).status !== "ok") throw new Error("Unavailable");
        if (!controller.signal.aborted) setStatus("API online");
      } catch {
        if (!controller.signal.aborted) setStatus("API unavailable");
      }
    }
    void check();
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="flex items-center gap-1.5">
      <span role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className={`size-2 rounded-full ${checking ? "bg-muted-foreground" : status === "API online" ? "bg-ok" : "bg-amber-500"}`}/>
        {status}
      </span>
      <Button size="icon" variant="ghost" disabled={checking} aria-label="Refresh API status" title="Refresh API status"
        onClick={() => { setStatus("Checking API"); setAttempt(attempt + 1); }}>
        <RefreshCw className={checking ? "motion-safe:animate-spin" : ""}/>
      </Button>
    </div>
  );
}
