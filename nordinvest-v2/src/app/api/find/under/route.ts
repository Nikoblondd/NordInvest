import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { rankUnder, scanUnderValue } from "@/lib/brrrr/under-value";
import type { HomeType } from "@/lib/brrrr/valuation";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TYPES: HomeType[] = ["lejlighed", "hus", "raekkehus", "fritidshus"];

/** GET ?zip=8000&type=lejlighed&max=3000000 — homes for sale ranked by price under value. */
export async function GET(req: NextRequest) {
  const v = await viewer();
  if (!v && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const q = req.nextUrl.searchParams;
  const zip = (q.get("zip") ?? "").trim();
  const type = (q.get("type") ?? "lejlighed") as HomeType;
  const max = Number(q.get("max")) || null;
  if (!/^\d{4}$/.test(zip) || !TYPES.includes(type)) return NextResponse.json({ ok: false, error: "Skriv et postnummer med 4 cifre." }, { status: 400 });
  const { rows, sources, total } = await scanUnderValue(zip, type, { maxPrice: max });
  const r = rankUnder(rows);
  return NextResponse.json({ ok: true, scanned: rows.length, total, sources, ...r });
}
