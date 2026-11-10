import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appUser } from "@/lib/app/data";
import { listProjects } from "@/lib/brrrr/store";
import { ProjectList } from "@/components/brrrr/ProjectList";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Projekter" };

export default async function ProjectsPage() {
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app/projekter");
  const projects = await listProjects({ id: me.user.id, name: me.name, member: true }).catch(() => []);
  return <ProjectList me={me.user.id} firstName={me.firstName} projects={projects} />;
}
