import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, readPrices } from "@/lib/brrrr/store";
import { ProjectApp } from "@/components/brrrr/ProjectApp";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Projekt" };

export default async function ProjectPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ trin?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const v = await viewer();
  if (!v) redirect(`/auth/login?next=/app/projekter/${params.id}`);
  const [p, prices] = await Promise.all([getProject(v, params.id), readPrices()]);
  if (!p) notFound();
  return <ProjectApp initial={p} me={v.id} overrides={prices.overrides} aiReady={!!(process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY)} initialStep={searchParams.trin} />;
}
