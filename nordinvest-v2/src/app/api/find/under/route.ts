import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { rankUnder, scanUnderValue } from "@/lib/brrrr/under-value";
import type { HomeType } from "@/lib/brrrr/valuation";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TYPES: HomeType[] = ["lejlighed", "hus", "raekkehus", "fritidshus"];

/** GET ?zip=8000,8200&type=lejlighed,hus&max=3000000 — homes for sale in up to 3 postcodes and any of the types, ranked by price under value. */
export async function GET(req: NextRequest) {
  const v = await viewer();
  if (!v && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const q = req.nextUrl.searchParams;
  const zips = Array.from(new Set((q.get("zip") ?? "").split(/[\s,;]+/).map((z) => z.trim()).filter(Boolean)));
  const types = Array.from(new Set((q.get("type") ?? "lejlighed").split(",").map((t) => t.trim()))) as HomeType[];
  const max = Number(q.get("max")) || null;
  if (!zips.length || zips.some((z) => !/^\d{4}$/.test(z))) return NextResponse.json({ ok: false, error: "Skriv postnumre med 4 cifre, adskilt af komma." }, { status: 400 });
  if (zips.length > 3) return NextResponse.json({ ok: false, error: "Højst 3 postnumre ad gangen." }, { status: 400 });
  if (!types.length || types.some((t) => !TYPES.includes(t))) return NextResponse.json({ ok: false, error: "Vælg mindst én boligtype." }, { status: 400 });
  // Each postcode × type is its own scan; fewer homes each when there are many, so the whole search stays inside the time limit.
  const jobs = zips.flatMap((zip) => types.map((type) => ({ zip, type })));
  const limit = Math.max(15, Math.floor(80 / jobs.length));
  const out = await Promise.all(jobs.map((j) => scanUnderValue(j.zip, j.type, { maxPrice: max, limit }).catch(() => ({ rows: [], sources: [] as string[], total: 0 }))));
  const rows = out.flatMap((o) => o.rows);
  const seen = new Set<string>();
  const unique = rows.filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)));
  const r = rankUnder(unique);
  return NextResponse.json({ ok: true, scanned: unique.length, total: out.reduce((a, o) => a + o.total, 0), sources: Array.from(new Set(out.flatMap((o) => o.sources))), ...r });
}
