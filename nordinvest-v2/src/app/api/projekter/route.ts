import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { createProject, listProjects, newProjectId } from "@/lib/brrrr/store";
import { importListing } from "@/lib/brrrr/listing";
import { newProject, type Project } from "@/lib/brrrr/project";
import { createOnce } from "@/lib/brrrr/create";
import { deleteDoc, readDoc, writeDoc } from "@/lib/app/store";
import { enrich } from "@/lib/brrrr/compute";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  return NextResponse.json({ ok: true, projects: await listProjects(v) });
}

/** Create a project from a listing link: import, BBR, comparable sales, rent level. */
export async function POST(req: NextRequest) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false, error: "Log ind først." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { url?: string; shared?: boolean };
  const url = (body.url ?? "").trim();
  if (!/^https?:\/\/\S+$/i.test(url)) return NextResponse.json({ ok: false, error: "Indsæt et helt link til boligen (https://…)." }, { status: 400 });
  const cookie = req.headers.get("cookie");
  const r = await createOnce<Project>(v.id, url, newProjectId, {
    read: (k) => readDoc(k), write: (k, m) => writeDoc(k, m), del: (k) => deleteDoc(k),
    exists: async (id) => !!(await readDoc(`projects/${id}`)),
    build: async (id) => {
      const imp = await importListing(url, cookie);
      if (!imp.ok) return { ok: false, error: imp.error, status: 422 };
      const p = newProject(id, { id: v.id, name: v.name }, imp.listing);
      p.shared = !!body.shared;
      // Every new analysis starts as a draft; it joins "Mine projekter" when the member saves it.
      p.draft = true;
      // BBR, sales and rent are extras: when they fail, the project still opens with the listing's facts.
      return { ok: true, project: await enrich(p).catch(() => p) };
    },
    save: createProject,
  });
  return r.ok ? NextResponse.json({ ok: true, id: r.id }) : NextResponse.json({ ok: false, error: r.error }, { status: r.status });
}
