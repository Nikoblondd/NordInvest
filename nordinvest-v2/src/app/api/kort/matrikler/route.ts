import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { bboxOf, parcelsInPlan, polysOf } from "@/lib/plan-parcels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST { geometry }: the parcels inside one local plan, with addresses and owner type. */
export async function POST(req: NextRequest) {
  const v = await viewer();
  if (!v && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const raw = await req.text();
  if (raw.length > 2_000_000) return NextResponse.json({ ok: false, error: "Planen er for stor." }, { status: 413 });
  const body = JSON.parse(raw || "{}") as { geometry?: unknown };
  const polys = polysOf(body.geometry);
  if (!polys.length) return NextResponse.json({ ok: false, error: "Vælg en plan." }, { status: 400 });
  const [w, s, e, n] = bboxOf(polys);
  // About 25 × 25 km: past that it is a region, not a plan.
  if (!(w >= 3 && e <= 17.5 && s >= 53.5 && n <= 58.2) || (e - w) * (n - s) > 0.1) return NextResponse.json({ ok: false, error: "Planområdet er for stort til at vise matrikler." }, { status: 400 });
  const r = await parcelsInPlan(body.geometry);
  return NextResponse.json(r, { status: r.ok ? 200 : 502 });
}
