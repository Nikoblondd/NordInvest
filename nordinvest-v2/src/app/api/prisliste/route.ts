import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { readPrices, writePrices } from "@/lib/brrrr/store";
import { DEFAULT_PRICES } from "@/lib/brrrr/renovation";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  return NextResponse.json({ ok: true, ...(await readPrices()) });
}

export async function PUT(req: NextRequest) {
  const v = await viewer();
  if (!v) return NextResponse.json({ ok: false }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { overrides?: Record<string, number> } | null;
  const keys = new Set(DEFAULT_PRICES.map((p) => p.key));
  const clean = Object.fromEntries(Object.entries(body?.overrides ?? {}).filter(([k, n]) => keys.has(k) && Number.isFinite(n) && n >= 0 && n < 10_000_000));
  return (await writePrices(v, clean)) ? NextResponse.json({ ok: true }) : NextResponse.json({ ok: false }, { status: 500 });
}
