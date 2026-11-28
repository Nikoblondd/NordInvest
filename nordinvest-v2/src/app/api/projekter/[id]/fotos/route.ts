import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, photoPath } from "@/lib/brrrr/store";
import { writeBlob } from "@/lib/app/store";
import { MAX_OWN_PHOTOS } from "@/lib/brrrr/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = ["image/jpeg", "image/webp", "image/png"];
const MAX = 1_500_000;

/**
 * POST (raw image body): one of the member's own room photos. The browser shrinks it first
 * (about 1600 px), so storage stays small. Returns the photo; the client adds it to the project
 * and saves, like every other edit. At most MAX_OWN_PHOTOS per project.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  if ((p.photos ?? []).length >= MAX_OWN_PHOTOS) return NextResponse.json({ ok: false, error: `Højst ${MAX_OWN_PHOTOS} egne fotos pr. projekt. Fjern et først.` }, { status: 409 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ ok: false, error: "Fotoet skal være JPG, PNG eller WebP." }, { status: 415 });
  const bytes = await req.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX) return NextResponse.json({ ok: false, error: "Fotoet er for stort (max 1,5 MB efter komprimering)." }, { status: 413 });
  const fid = `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  if (!(await writeBlob(photoPath(p.id, fid), bytes, type))) return NextResponse.json({ ok: false, error: "Fotoet kunne ikke gemmes. Prøv igen." }, { status: 500 });
  return NextResponse.json({ ok: true, photo: { id: fid, url: `/api/projekter/${p.id}/fotos/${fid}`, at: new Date().toISOString() } });
}
