import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AppShell, type Theme } from "@/components/app/AppShell";
import { appUser } from "@/lib/app/data";
import { listProjects } from "@/lib/brrrr/store";
import { readStore } from "@/lib/app/store";
import { tidyAgent, type Agent } from "@/lib/app/agents";

export const dynamic = "force-dynamic";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app");
  // First login: password, name and phone before anything else.
  if (!me.onboarded) redirect("/app/velkommen");

  const [projects, agents] = await Promise.all([
    listProjects({ id: me.user.id, name: me.name, member: true }).catch(() => []),
    readStore<Agent>("agents", me.user.id).then((l) => l.map(tidyAgent)).catch(() => [] as Agent[]),
  ]);
  const fresh = agents.reduce((n, a) => n + a.hits.filter((h) => h.status === "ny").length, 0);

  const t = (await cookies()).get("ni_theme")?.value;
  const theme: Theme = t === "light" || t === "dark" ? t : "auto";

  return (
    <AppShell
      theme={theme}
      user={{ name: me.name, email: me.user.email ?? "", admin: me.admin, tour: me.tour }}
      props={projects.map((p) => ({ id: p.id, address: p.address }))}
      counts={{ projects: projects.length, fresh }}
    >
      {children}
    </AppShell>
  );
}
