import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { pages } from "@/lib/navigation";

type Props = { params: Promise<{ module: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => pages
  .filter(page => !["", "projects", "tasks", "settings", "repositories", "documentation", "pipelines", "deployments", "environment", "infrastructure"].includes(page.slug))
  .map(page => ({ module: page.slug }));

async function getModule({ params }: Props) {
  const slug = (await params).module;
  return pages.find(page => page.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props) {
  return { title: (await getModule(props)).title };
}

export default async function ModulePage(props: Props) {
  const { title, icon: Icon, description } = await getModule(props);
  return (
    <>
      <h1>{title}</h1>
      <section className="panel mt-6 flex min-h-80 flex-col items-center justify-center p-6 text-center">
        <Icon className="mb-4 text-brand" size={32} />
        <h2>Planned for a future release</h2>
        <p className="mt-2 text-muted-foreground">{description}</p>
        <Link className="mt-6 inline-flex items-center gap-2 text-brand hover:underline" href="/">
          <ArrowLeft size={15} /> Back to overview
        </Link>
      </section>
    </>
  );
}
