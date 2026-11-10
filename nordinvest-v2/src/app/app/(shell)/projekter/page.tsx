import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appUser } from "@/lib/app/data";
import { backfillStats, listProjects, pruneDrafts, readPrices } from "@/lib/brrrr/store";
import { derive } from "@/lib/brrrr/model";
import { priceList } from "@/lib/brrrr/renovation";
import { ProjectList } from "@/components/brrrr/ProjectList";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Projekter" };

export default async function ProjectsPage() {
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app/projekter");
  const v = { id: me.user.id, name: me.name, member: true };
  await pruneDrafts().catch(() => 0);
  let projects = await listProjects(v).catch(() => []);
  const drafts = await listProjects(v, { drafts: true }).catch(() => []);
  if (projects.some((p) => p.stats === undefined)) {
    const prices = priceList((await readPrices()).overrides);
    projects = await backfillStats(projects, (p) => {
      const d = derive(p, prices);
      return { value: d.value?.after.mid ?? null, renovation: d.renovation, peakCash: d.result?.peakCash ?? null, cashLeft: d.result?.cashLeft ?? null, cashflow: d.result?.monthly.cashflowExPrincipal ?? null, equityCreated: d.result?.equityCreated ?? null };
    }).catch(() => projects);
  }
  return <ProjectList me={me.user.id} firstName={me.firstName} projects={projects} drafts={drafts} />;
}
