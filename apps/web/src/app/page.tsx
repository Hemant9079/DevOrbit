import Link from "next/link";
import { ArrowRight, FolderKanban, Rocket, Workflow, type LucideIcon } from "lucide-react";
import { Health } from "@/components/health";
import { Button } from "@/components/ui/button";

function PanelHeader({ title, href, icon: Icon }: { title: string; href: string; icon: LucideIcon }) {
  return (
    <h2 className="border-b">
      <Link className="group flex h-13 items-center gap-2.5 px-5 hover:text-brand" href={href}>
        <Icon size={17} className="text-muted-foreground"/>{title}
        <ArrowRight size={16} className="ml-auto text-muted-foreground group-hover:text-brand"/>
      </Link>
    </h2>
  );
}

function ProjectIllustration() {
  return (
    <svg aria-hidden="true" viewBox="0 0 280 125" className="mb-3 w-64 max-w-full text-brand" fill="none" stroke="currentColor" strokeLinejoin="round">
      <defs>
        <pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="0.8" fill="currentColor" stroke="none"/>
        </pattern>
        <path id="layer" d="M95 39 Q90 36 95 33 L135 12 Q140 9 145 12 L185 33 Q190 36 185 39 L145 60 Q140 63 135 60 Z"/>
      </defs>
      <rect x="12" y="10" width="256" height="105" fill="url(#dots)" stroke="none" opacity=".32"/>
      <path d="M30 72 140 16 250 72 140 124Z M55 40 206 118 M225 40 74 118" strokeDasharray="4 5" opacity=".38"/>
      <g fill="var(--card)" strokeWidth="1.4">
        <use href="#layer" y="44"/><use href="#layer" y="22"/><use href="#layer"/>
      </g>
      <g fill="currentColor" stroke="none">
        <use href="#layer" y="44" opacity=".09"/><use href="#layer" y="22" opacity=".14"/><use href="#layer" opacity=".26"/>
      </g>
      <path d="m133 31-10 5 10 5m14-10 10 5-10 5m-3-14-8 18" strokeWidth="2" strokeLinecap="round"/>
      <path d="M66 27v10m-5-5h10m141 51v10m-5-5h10M227 25v6m-3-3h6M78 91v6m-3-3h6"/>
    </svg>
  );
}

export default function Overview() {
  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <h1>Overview</h1>
        <Health/>
      </div>
      <section className="panel">
        <PanelHeader title="Projects" href="/projects" icon={FolderKanban}/>
        <div className="flex flex-col items-center px-5 pt-6 pb-9 text-center">
          <ProjectIllustration/>
          <h3 className="text-base font-semibold">No projects yet</h3>
          <p className="mt-1.5 mb-5 text-muted-foreground">Your projects will bring tasks, repositories and deployments together.</p>
          <Button asChild><Link href="/projects">View projects <ArrowRight/></Link></Button>
        </div>
      </section>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {[
          { title: "Pipeline runs", icon: Workflow, href: "/pipelines", empty: "No pipeline runs", detail: "Build and test results will appear here." },
          { title: "Recent deployments", icon: Rocket, href: "/deployments", empty: "No deployments yet", detail: "Release history will appear here." },
        ].map(({ title, href, icon: Icon, empty, detail }) => (
          <section className="panel" key={href}>
            <PanelHeader title={title} href={href} icon={Icon}/>
            <div className="flex flex-col items-center px-3 py-9 text-center">
              <Icon size={26} className="mb-4 text-muted-foreground"/>
              <h3 className="font-medium">{empty}</h3>
              <p className="mt-1.5 text-[13px] text-muted-foreground">{detail}</p>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
