"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { KeyRound, LogOut, Moon, Orbit, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "./ui/button";

export type Role = "OWNER" | "EDITOR" | "VIEWER";
export type Person = { id: string; name: string; provider: string };
type Membership = { role: Role; workspace: { id: string; name: string } };
type Account = Person & { memberships: Membership[] };
const Context = createContext<{ user: Account; active: Membership } | null>(null);

export function useAccount() {
  const account = useContext(Context);
  if (!account) throw new Error("Missing session");
  return account;
}

export function switchWorkspace(id: string) {
  sessionStorage.setItem("workspace", id);
  // Discard any open editor and cached workspace data before changing scope.
  window.location.reload();
}

export function AccountMenu() {
  const { user, active } = useAccount();
  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      sessionStorage.removeItem("workspace");
      window.location.replace("/");
    } catch {
      window.alert("Sign out failed. Try again.");
    }
  }
  return <>
    <select className="min-w-0 max-w-36 truncate rounded border bg-card px-1.5 py-1.5 text-xs sm:max-w-48"
      aria-label="Workspace" value={active.workspace.id} onChange={e => switchWorkspace(e.target.value)}>
      {user.memberships.map(({ workspace, role }) => (
        <option key={workspace.id} value={workspace.id}>{workspace.name} · {role.toLowerCase()}</option>
      ))}
    </select>
    <Button variant="ghost" size="icon" title="Sign out" aria-label="Sign out" onClick={logout}><LogOut/></Button>
  </>;
}

function SignIn() {
  const { resolvedTheme, setTheme } = useTheme();
  const [providers, setProviders] = useState<Record<string, boolean>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/auth/providers").then(async response => {
      if (!response.ok) throw new Error();
      setProviders(await response.json());
    }).catch(() => setError(true));
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <Button variant="ghost" size="icon" className="absolute top-5 right-5" aria-label="Toggle color theme"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        <Sun className="hidden dark:block"/><Moon className="dark:hidden"/>
      </Button>
      <section className="panel w-full max-w-sm p-7">
        <div className="mb-7 flex items-center gap-2 text-lg font-semibold"><Orbit className="text-brand"/>DevOrbit</div>
        <h1 className="text-xl">Sign in to your workspace</h1>
        <p className="mt-2 mb-6 text-muted-foreground">Use the same provider each time to access your projects and team.</p>
        {new URLSearchParams(window.location.search).has("signin") &&
          <p role="alert" className="mb-4">Sign-in failed or expired. Please try again.</p>}
        {error ? <Button onClick={() => location.reload()}>Retry connection</Button> :
          !providers ? <p role="status">Checking sign-in options…</p> :
          <div className="space-y-3">
            {["GitHub", "Google"].map(label => {
              const key = label.toLowerCase();
              return providers[key]
                ? <Button key={key} asChild className="w-full"><a href={"/api/auth/" + key + "/start"}><KeyRound/>Continue with {label}</a></Button>
                : <p key={key} className="flex items-center justify-between border-b pb-3">{label}<span className="text-xs text-muted-foreground">Not configured</span></p>;
            })}
            {!providers.github && !providers.google && <p className="pt-2 text-xs leading-5 text-muted-foreground">
              To enable sign-in, configure an OAuth provider in <code>apps/api/.env</code> and restart the API.
            </p>}
          </div>}
      </section>
    </main>
  );
}

export function AccountGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Account | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", signal: AbortSignal.timeout(10000) });
        if (!response.ok && response.status !== 401) throw new Error();
        const account = response.ok ? await response.json() : null;
        if (current === generation) {
          setSession(account);
          setFailed(false);
        }
      } catch {
        if (current === generation) setFailed(true);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("session-change", refresh);
    return () => {
      generation++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("session-change", refresh);
    };
  }, []);
  if (failed) return <main className="p-8">Could not check your session. <Button variant="outline" onClick={() => location.reload()}>Retry</Button></main>;
  if (session === undefined) return <p role="status" className="p-8 text-muted-foreground">Checking session…</p>;
  if (!session) return <SignIn/>;
  const active = session.memberships.find(m => m.workspace.id === sessionStorage.getItem("workspace")) ?? session.memberships[0];
  return <Context.Provider key={active.workspace.id + active.role} value={{ user: session, active }}>{children}</Context.Provider>;
}
