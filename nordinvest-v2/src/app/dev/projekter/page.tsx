import { notFound } from "next/navigation";
import { readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProjectList } from "@/components/brrrr/ProjectList";
import { summary } from "@/lib/brrrr/store";
import type { Project } from "@/lib/brrrr/project";

export const dynamic = "force-dynamic";

/* Development only: the project list with the preview projects (open /dev/projekt?zip=… first to make them). */
export default async function DevProjects() {
  if (process.env.NODE_ENV !== "development") notFound();
  const files = (await readdir(tmpdir())).filter((f) => /^ni-preview-\d{4}\.json$/.test(f));
  const ps: Project[] = (await Promise.all(files.map((f) => readFile(join(tmpdir(), f), "utf8").then((s) => JSON.parse(s)).catch(() => null)))).filter(Boolean);
  return <ProjectList me="dev" firstName="Niko" projects={ps.map((p, i) => ({ ...summary(p, i % 2 ? "Lad være" : "Køb"), id: "dev" }))} />;
}
