import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, planImagePath } from "@/lib/brrrr/store";
import { readBlob, writeBlob } from "@/lib/app/store";
import { cropOfBytes } from "@/lib/brrrr/plan-filter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = ["image/jpeg", "image/webp", "image/png"];
const MAX = 1_500_000;

/**
 * The member's own floor-plan image for a project: one per project, replaced on
 * each upload. The browser shrinks it first (about 1600 px, ~200–400 KB), so
 * storage stays small. Only members with access to the project can read it.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ ok: false, error: "Billedet skal være JPG, PNG eller WebP." }, { status: 415 });
  const bytes = await req.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX) return NextResponse.json({ ok: false, error: "Billedet er for stort (max 1,5 MB efter komprimering)." }, { status: 413 });
  if (!(await writeBlob(planImagePath(p.id), bytes, type))) return NextResponse.json({ ok: false, error: "Billedet kunne ikke gemmes. Prøv igen." }, { status: 500 });
  return NextResponse.json({ ok: true, url: `/api/projekter/${p.id}/plantegning/billede?v=${Date.now()}`, crop: await cropOfBytes(Buffer.from(bytes)) });
}

export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const v = await viewer();
  if (!v) return new NextResponse(null, { status: 403 });
  const p = await getProject(v, params.id);
  if (!p) return new NextResponse(null, { status: 404 });
  const b = await readBlob(planImagePath(p.id));
  if (!b) return new NextResponse(null, { status: 404 });
  // The URL carries a version (?v=), so the browser may keep it.
  return new NextResponse(b.bytes, { headers: { "content-type": b.type, "cache-control": "private, max-age=31536000, immutable" } });
}
