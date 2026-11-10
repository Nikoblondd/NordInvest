import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { createProject, listProjects, newProjectId } from "@/lib/brrrr/store";
import { importListing } from "@/lib/brrrr/listing";
import { newProject } from "@/lib/brrrr/project";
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
  const imp = await importListing(url, req.headers.get("cookie"));
  if (!imp.ok) return NextResponse.json({ ok: false, error: imp.error }, { status: 422 });
  let p = newProject(newProjectId(), { id: v.id, name: v.name }, imp.listing);
  p.shared = !!body.shared;
  // Every new analysis starts as a draft; it joins "Mine projekter" when the member saves it.
  p.draft = true;
  p = await enrich(p);
  if (!(await createProject(p))) return NextResponse.json({ ok: false, error: "Projektet kunne ikke gemmes." }, { status: 500 });
  return NextResponse.json({ ok: true, id: p.id });
}
