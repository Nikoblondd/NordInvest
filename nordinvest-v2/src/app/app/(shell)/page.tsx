import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appUser } from "@/lib/app/data";
import { listProjects } from "@/lib/brrrr/store";
import { readStore } from "@/lib/app/store";
import { tidyAgent, type Agent } from "@/lib/app/agents";
import { Dashboard, type DashHit } from "@/components/app/Dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overblik" };

/* The first page in the app: what is in progress, what is new, and where to go next. */
export default async function OverviewPage() {
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app");
  const [projects, agents] = await Promise.all([
    listProjects({ id: me.user.id, name: me.name, member: true }).catch(() => []),
    readStore<Agent>("agents", me.user.id).then((l) => l.map(tidyAgent)).catch(() => [] as Agent[]),
  ]);
  const hits: DashHit[] = agents
    .flatMap((a) => a.hits.filter((h) => h.status === "ny").map((h) => ({ id: h.id, agentId: a.id, agent: a.name, address: h.address, price: h.price, area: h.area, image: h.image, url: h.url, foundAt: h.foundAt, signals: h.signals ?? [] })))
    .sort((a, b) => (a.foundAt < b.foundAt ? 1 : -1));

  return (
    <Dashboard
      me={me.user.id}
      firstName={me.firstName}
      projects={projects}
      hits={hits.slice(0, 5)}
      freshCount={hits.length}
      agentCount={agents.filter((a) => a.active).length}
    />
  );
}
