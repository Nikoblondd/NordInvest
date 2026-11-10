import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/app/PageHeader";
import { FindTabs } from "@/components/app/FindTabs";
import { UnderValue } from "@/components/brrrr/UnderValue";
import { appUser } from "@/lib/app/data";
import { readStore } from "@/lib/app/store";
import { tidyAgent, type Agent } from "@/lib/app/agents";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Under markedsværdi" };

export default async function UnderPage() {
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app/find/under");
  const agents = await readStore<Agent>("agents", me.user.id).then((l) => l.map(tidyAgent));
  const fresh = agents.reduce((n, a) => n + a.hits.filter((h) => h.status === "ny").length, 0);
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <PageHeader title="Find boliger" sub="Hele markedet regnet igennem med cash flow og afkast. Søg selv, eller opret en søgeagent." />
      <FindTabs active="under" fresh={fresh} />
      <div className="mt-6"><UnderValue /></div>
    </div>
  );
}
