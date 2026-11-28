import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getProject, photoPath } from "@/lib/brrrr/store";
import { deleteBlob, readBlob } from "@/lib/app/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ok = (fid: string) => /^[a-z0-9]{4,24}$/.test(fid);

/** GET: the photo, only for members with access to the project. */
export async function GET(_: NextRequest, props: { params: Promise<{ id: string; fid: string }> }) {
  const { id, fid } = await props.params;
  if (!ok(fid)) return new NextResponse(null, { status: 404 });
  const v = await viewer();
  if (!v) return new NextResponse(null, { status: 403 });
  const p = await getProject(v, id);
  if (!p) return new NextResponse(null, { status: 404 });
  const b = await readBlob(photoPath(p.id, fid));
  if (!b) return new NextResponse(null, { status: 404 });
  // A photo never changes under its id.
  return new NextResponse(b.bytes, { headers: { "content-type": b.type, "cache-control": "private, max-age=31536000, immutable" } });
}

/** DELETE: removes the stored file. The client removes it from the project. */
export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string; fid: string }> }) {
  const { id, fid } = await props.params;
  if (!ok(fid)) return NextResponse.json({ ok: false }, { status: 404 });
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const p = await getProject(v, id);
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  await deleteBlob(photoPath(p.id, fid));
  return NextResponse.json({ ok: true });
}
