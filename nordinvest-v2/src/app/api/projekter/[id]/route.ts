import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { deleteProject, getProject, saveProject, cleanStats } from "@/lib/brrrr/store";
import { importListing } from "@/lib/brrrr/listing";
import { enrich } from "@/lib/brrrr/compute";
import type { Project } from "@/lib/brrrr/project";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  return p ? NextResponse.json({ ok: true, project: p, me: v.id }) : NextResponse.json({ ok: false }, { status: 404 });
}

/** Save the whole project. `baseVersion` guards against overwriting the partner's edit. */
export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { project?: Project; baseVersion?: number; verdict?: string | null; stats?: unknown } | null;
  if (!body?.project || body.project.id !== params.id || typeof body.baseVersion !== "number") return NextResponse.json({ ok: false }, { status: 400 });
  const r = await saveProject(v, body.project, body.baseVersion, body.verdict ?? null, cleanStats(body.stats));
  if (!r.ok) return NextResponse.json({ ok: false, current: r.current ?? null }, { status: r.status });
  return NextResponse.json({ ok: true, project: r.project });
}

/** Recompute register data and valuation. */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  // Projects imported before the whole page was read get the broker's figures now.
  let base = p;
  if (p.listing.url && p.listing.facts === undefined) {
    const imp = await importListing(p.listing.url, req.headers.get("cookie")).catch(() => null);
    if (imp?.ok) base = { ...p, listing: { ...p.listing, facts: imp.listing.facts ?? null, area: p.listing.area ?? imp.listing.area } };
  }
  const next = await enrich(base);
  const r = await saveProject(v, next, p.version);
  return r.ok ? NextResponse.json({ ok: true, project: r.project }) : NextResponse.json({ ok: false }, { status: r.status });
}

export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  return (await deleteProject(v, params.id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ ok: false }, { status: 403 });
}
