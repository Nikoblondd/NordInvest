import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { BS_TYPES, salesNear } from "@/lib/brrrr/sales";
import { areaStats, parseNews, type AreaStats, type NewsItem } from "@/lib/brrrr/area";
import { rentPerM2 } from "@/lib/rent-estimate";
import { MUNICIPALITIES, zipToMunicipality } from "@/lib/kommuner";
import { readCache, writeCache } from "@/lib/app/store";
import type { HomeType } from "@/lib/brrrr/valuation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TYPES: HomeType[] = ["lejlighed", "hus", "raekkehus"];
const UA = { "user-agent": "nordinvest/1.0 (privat)" };
type Area = { zip: string; type: HomeType; kommune: string | null; stats: AreaStats; news: NewsItem[]; sources: string[]; at: string };

async function listings(zip: string, type: HomeType) {
  const out: { price: number; area: number; daysOnMarket: number | null }[] = [];
  for (let page = 1; page <= 2; page++) {
    const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&addressTypes=${encodeURIComponent(BS_TYPES[type])}&per_page=50&page=${page}`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12_000) }).catch(() => null);
    const cs = (r?.ok ? ((await r.json().catch(() => null)) as { cases?: { priceCash?: number; housingArea?: number; daysOnMarket?: number }[] } | null)?.cases : null) ?? [];
    for (const c of cs) if (c.priceCash && c.housingArea) out.push({ price: c.priceCash, area: c.housingArea, daysOnMarket: c.daysOnMarket ?? null });
    if (cs.length < 50) break;
  }
  return out;
}

async function news(kommune: string): Promise<NewsItem[]> {
  // Bing News has a Danish edition (Google News does not and answers in Norwegian). The last year, newest first.
  const q = encodeURIComponent(`${kommune} lokalplan boliger byggeri`);
  const r = await fetch(`https://www.bing.com/news/search?q=${q}&format=rss&mkt=da-DK&setlang=da`, { headers: { "user-agent": "Mozilla/5.0 (compatible; nordinvest/1.0)" }, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r?.ok) return [];
  const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString();
  return parseNews(await r.text().catch(() => ""), 30)
    .map((x) => {
      // Bing wraps the article in a redirect: link straight to the article.
      let url = x.url;
      try { const real = new URL(x.url).searchParams.get("url"); if (real && /^https?:\/\//.test(real)) url = real; } catch { /* keep */ }
      return { ...x, url };
    })
    .filter((x) => x.date && x.date >= yearAgo && x.title.length > 12)
    .sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? 1 : -1)).slice(0, 8);
}

/** GET ?zip=8000&type=lejlighed : the postcode as a local knows it. One fetch a day per postcode and type, shared by all members. */
export async function GET(req: NextRequest) {
  if (!(await viewer()) && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const zip = req.nextUrl.searchParams.get("zip") ?? "";
  const type = (req.nextUrl.searchParams.get("type") ?? "lejlighed") as HomeType;
  if (!/^\d{4}$/.test(zip)) return NextResponse.json({ ok: false, error: "Skriv et postnummer med 4 cifre." }, { status: 400 });
  if (!TYPES.includes(type)) return NextResponse.json({ ok: false, error: "Ukendt boligtype." }, { status: 400 });
  const name = `omraade-${zip}-${type}`;
  const hit = await readCache<Area>(name, 24 * 3600 * 1000);
  if (hit) return NextResponse.json({ ok: true, area: hit });

  const slug = zipToMunicipality(Number(zip));
  const kommune = MUNICIPALITIES.find((m) => m.slug === slug)?.name ?? null;
  const [s, ls, nw] = await Promise.all([
    salesNear(zip, type, 75).catch(() => ({ sales: [], zips: [zip], sources: [] as string[] })),
    listings(zip, type).catch(() => []),
    kommune ? news(kommune).catch(() => []) : Promise.resolve([]),
  ]);
  if (!s.sales.length && !ls.length) return NextResponse.json({ ok: false, error: "Vi fandt hverken handler eller boliger til salg i postnummeret." }, { status: 404 });
  const area: Area = { zip, type, kommune, stats: areaStats(zip, s.sales, ls, rentPerM2(Number(zip))), news: nw, sources: [...s.sources, "Boligsiden (boliger til salg)", "NordInvests lejeniveau pr. postnummer"], at: new Date().toISOString() };
  await writeCache(name, area);
  return NextResponse.json({ ok: true, area });
}
