import { NextResponse, NextRequest } from "next/server";
import { importListing } from "@/lib/brrrr/listing";
import { enrich } from "@/lib/brrrr/compute";
import { newProject } from "@/lib/brrrr/project";
import { GET as extract } from "@/app/api/extract/route";
import { INTERNAL_HEADER, internalToken } from "@/lib/internal";

export const dynamic = "force-dynamic";

/* Development only: run the listing import on a link (or ?raw=1 for the extractor's own answer), to test portals without signing in. */
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 404 });
  const url = req.nextUrl.searchParams.get("url") ?? "";
  const t = Date.now();
  if (req.nextUrl.searchParams.get("raw")) {
    const r = await extract(new NextRequest(`http://localhost/api/extract?url=${encodeURIComponent(url)}`, { headers: { [INTERNAL_HEADER]: internalToken } }));
    return NextResponse.json({ ms: Date.now() - t, status: r.status, body: await r.json().catch(() => null) });
  }
  const r = await importListing(url, null).catch((e) => ({ ok: false as const, error: String(e) }));
  if (r.ok && req.nextUrl.searchParams.get("full")) {
    const t2 = Date.now();
    const p = await enrich(newProject("devtest", { id: "dev", name: "Test" }, r.listing));
    return NextResponse.json({ ms: Date.now() - t, enrichMs: Date.now() - t2, ok: true, valuation: p.valuation ?? null, bbr: p.bbr ?? null, keys: Object.keys(p) });
  }
  return NextResponse.json({ ms: Date.now() - t, ...r });
}
