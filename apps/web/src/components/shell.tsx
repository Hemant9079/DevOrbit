"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Menu, Moon, Orbit, PanelLeft, Search, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { pages } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

function Sidebar({ compact = false, close }: { compact?: boolean; close?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex h-full flex-col overflow-y-auto bg-sidebar">
      <div className={cn("flex h-14 shrink-0 items-center gap-2.5 px-5", compact && "justify-center px-0")}>
        <Orbit size={26} strokeWidth={2.25} className="text-brand" />
        {!compact && <span className="text-lg font-semibold tracking-tight">DevOrbit</span>}
        {close && <Dialog.Close className="ml-auto" aria-label="Close navigation"><X size={18}/></Dialog.Close>}
      </div>
      {Array.from(new Set(pages.map(p => p.group))).map(group => (
        <div key={group} className={cn("space-y-1 px-3 pt-6", group === "Preferences" && "mt-auto pb-4")}>
          {!compact && group !== "Preferences" && (
            <div className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{group}</div>
          )}
          {pages.filter(p => p.group === group).map(({ slug, title, icon: Icon }) => (
            <Link key={slug} href={"/" + slug} title={compact ? title : undefined} aria-label={title}
              aria-current={path === "/" + slug ? "page" : undefined} onClick={close}
              className={cn("flex h-9 items-center gap-3 rounded-md px-3 text-nav hover:bg-accent aria-[current=page]:bg-selected aria-[current=page]:font-medium aria-[current=page]:text-brand", compact && "justify-center px-0")}>
              <Icon size={17} />{!compact && title}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function NavigationSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(value => !value);
        setQuery("");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const matches = pages.filter(p => p.title.toLowerCase().includes(query.toLowerCase().trim()));
  return (
    <Dialog.Root open={open} onOpenChange={value => { setQuery(""); setOpen(value); }}>
      <Dialog.Trigger asChild>
        <Button variant="outline" aria-label="Search pages" className="h-8 border-transparent px-2 sm:w-52 sm:border-border sm:text-xs">
          <Search/><span className="hidden sm:inline">Search pages…</span>
          <kbd className="ml-auto hidden rounded border px-1 text-[10px] sm:inline">Ctrl K</kbd>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-black/50"/>
        <Dialog.Content aria-describedby={undefined} className="panel fixed top-[12vh] left-1/2 z-30 w-[min(92vw,460px)] -translate-x-1/2 shadow-xl">
          <Dialog.Title className="sr-only">Search pages</Dialog.Title>
          <div className="flex items-center gap-3 border-b p-4">
            <Search size={16}/>
            <input aria-label="Page name" placeholder="Search pages…" className="min-w-0 flex-1 outline-none" value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.closest('[role="dialog"]')?.querySelector("a")?.click(); }}/>
            <Dialog.Close aria-label="Close search"><X size={16}/></Dialog.Close>
          </div>
          <div className="max-h-[60vh] overflow-auto p-2">
            {matches.map(({ title, slug, icon: Icon }) => (
              <Link key={slug} href={"/" + slug} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded p-2.5 hover:bg-accent focus:bg-accent">
                <Icon size={16}/>{title}
              </Link>
            ))}
            {!matches.length && <p className="p-4 text-muted-foreground">No matching pages</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const path = usePathname();
  const current = pages.find(p => "/" + p.slug === path);
  return (
    <div className="flex min-h-dvh">
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 border-r md:block", compact ? "w-16" : "w-56 lg:w-60")}>
        <Sidebar compact={compact}/>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex h-14 items-center gap-2 border-b px-3 sm:px-6">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild><Button size="icon" variant="ghost" className="md:hidden" aria-label="Open navigation"><Menu/></Button></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-10 bg-black/50"/>
              <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-20 w-64">
                <Dialog.Title className="sr-only">Navigation</Dialog.Title>
                <Sidebar close={() => setOpen(false)}/>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <Button variant="ghost" size="icon" className="hidden md:flex" aria-label="Toggle sidebar" aria-expanded={!compact} onClick={() => setCompact(!compact)}><PanelLeft/></Button>
          <span className="hidden border-l pl-4 text-muted-foreground sm:inline">Workspace</span>
          <span className="mx-1 hidden text-muted-foreground sm:inline">/</span>
          <span className="mr-auto truncate font-medium">{current?.title ?? "Page unavailable"}</span>
          <NavigationSearch/>
          <Button variant="ghost" size="icon" aria-label="Toggle color theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <Sun className="hidden dark:block"/><Moon className="dark:hidden"/>
          </Button>
        </header>
        <main className="mx-auto max-w-[1260px] p-4 sm:p-7 lg:p-10">{children}</main>
      </div>
    </div>
  );
}
