import {
  LayoutDashboard, FolderKanban, ListChecks, BookMarked, Workflow, Rocket,
  Layers3, Activity, SquareTerminal, BookOpen, Settings,
} from "lucide-react";

export const pages = [
  { slug: "", title: "Overview", icon: LayoutDashboard, group: "Workspace", description: "" },
  { slug: "projects", title: "Projects", icon: FolderKanban, group: "Workspace", description: "Projects will bring tasks, repositories and deployments together." },
  { slug: "tasks", title: "Tasks", icon: ListChecks, group: "Workspace", description: "Plan work, assign owners and track progress across projects." },
  { slug: "repositories", title: "Repositories", icon: BookMarked, group: "Delivery", description: "Browse linked GitHub repositories, branches and pull requests." },
  { slug: "pipelines", title: "Pipelines", icon: Workflow, group: "Delivery", description: "Review CI runs, build stages and test results." },
  { slug: "deployments", title: "Deployments", icon: Rocket, group: "Delivery", description: "Track releases and deployment history by environment." },
  { slug: "infrastructure", title: "Infrastructure", icon: Layers3, group: "Operations", description: "Inspect cloud resources and containers linked to a project." },
  { slug: "monitoring", title: "Monitoring", icon: Activity, group: "Operations", description: "Review service health, alerts and application logs." },
  { slug: "environment", title: "Environment", icon: SquareTerminal, group: "Operations", description: "Manage environment variables for each project and deployment target." },
  { slug: "documentation", title: "Documentation", icon: BookOpen, group: "Resources", description: "Keep project guides, runbooks and checklists together." },
  { slug: "settings", title: "Settings", icon: Settings, group: "Preferences", description: "Workspace preferences and team permissions will appear here." },
];
