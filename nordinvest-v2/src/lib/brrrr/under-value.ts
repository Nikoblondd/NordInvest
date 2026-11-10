/*
 * Server-only: homes for sale now in one postcode, each valued from real comparable
 * sales (the same valuation as a project), ranked by how far the asking price is
 * below the value. A home with too few or too spread sales is never ranked: it is
 * counted and left out, so the list only claims what the data can carry.
 */
import { fmtFloor } from "./address";
import { BS_TYPES, centroid, homeTypeOf, priceIndexFor, salesNear } from "./sales";
import { valueFromSales, type Confidence, type HomeType } from "./valuation";

export type UnderRow = {
  url: string;
  /** The searched type this row came from. */
  type?: HomeType;
  address: string;
  zip: string;
  price: number;
  area: number;
  rooms: number | null;
  yearBuilt: number | null;
  image: string | null;
  daysOnMarket: number | null;
  value: { low: number; mid: number; high: number } | null;
  confidence: Confidence | null;
  nUsed: number;
};

export type UnderHit = UnderRow & { value: { low: number; mid: number; high: number }; confidence: Confidence; gapPct: number; belowLow: boolean };

/**
 * Pure ranking. Only medium/high confidence count. gapPct = how far the price is
 * under the middle of the value range (positive = under). Ranked by gap, largest first.
 */
export function rankUnder(rows: UnderRow[], minGapPct = 0): { hits: UnderHit[]; uncertain: number; noValue: number } {
  let uncertain = 0, noValue = 0;
  const hits: UnderHit[] = [];
  for (const r of rows) {
    if (!r.value || !r.confidence) { noValue++; continue; }
    if (r.confidence === "lav") { uncertain++; continue; }
    const gapPct = ((r.value.mid - r.price) / r.value.mid) * 100;
    if (gapPct < minGapPct) continue;
    hits.push({ ...r, value: r.value, confidence: r.confidence, gapPct, belowLow: r.price < r.value.low });
  }
  hits.sort((a, b) => b.gapPct - a.gapPct);
  return { hits, uncertain, noValue };
}

type Case = {
  priceCash?: number; housingArea?: number; numberOfRooms?: number; yearBuilt?: number; daysOnMarket?: number; addressType?: string; slugAddress?: string;
  coordinates?: { lat: number; lon: number };
  images?: { imageSources?: { url: string; size?: { width?: number } }[] }[];
  address?: { roadName?: string; houseNumber?: string; letter?: string; floor?: string; door?: string; zipCode?: number; cityName?: string; slugAddress?: string;
    registrations?: { amount?: number; area?: number; date?: string; type?: string }[] };
};

const UA = { "user-agent": "nordinvest/1.0 (privat)" };

/** Value every home for sale in a postcode (max `limit`), with the sales fetched once per size band. */
export async function scanUnderValue(zip: string, type: HomeType, opts: { maxPrice?: number | null; limit?: number } = {}): Promise<{ rows: UnderRow[]; sources: string[]; total: number }> {
  const limit = Math.min(opts.limit ?? 40, 60);
  const cases: Case[] = [];
  for (let page = 1; page <= 3 && cases.length < 150; page++) {
    const q = `zipCodes=${zip}&addressTypes=${encodeURIComponent(BS_TYPES[type])}&per_page=50&page=${page}${opts.maxPrice ? `&priceMax=${opts.maxPrice}` : ""}`;
    const r = await fetch(`https://api.boligsiden.dk/search/cases?${q}`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as { cases?: Case[] } | null) : null;
    const cs = j?.cases ?? [];
    cases.push(...cs);
    if (cs.length < 50) break;
  }
  // The cheapest per m² first: that is where homes under value are most likely; the rest are counted, not valued.
  const usable = cases.filter((c) => c.priceCash && c.housingArea && (!opts.maxPrice || c.priceCash <= opts.maxPrice))
    .sort((x, y) => x.priceCash! / x.housingArea! - y.priceCash! / y.housingArea!).slice(0, limit);
  const index = await priceIndexFor(zip, type);
  // One sales lookup per 10 m² band (the lookup itself is cached for a week).
  const bands = new Map<number, Awaited<ReturnType<typeof salesNear>>>();
  for (const c of usable) {
    const b = Math.round(c.housingArea! / 10);
    if (!bands.has(b)) bands.set(b, await salesNear(zip, type, b * 10));
  }
  const sources = new Set<string>();
  const rows: UnderRow[] = usable.map((c) => {
    const a = c.address ?? {};
    const street = `${a.roadName ?? ""} ${a.houseNumber ?? ""}${a.letter ?? ""}`.trim();
    const address = `${street}${fmtFloor(a.floor, a.door)}, ${a.zipCode ?? zip} ${a.cityName ?? ""}`.trim();
    const s = bands.get(Math.round(c.housingArea! / 10))!;
    s.sources.forEach((x) => sources.add(x));
    const prior = (a.registrations ?? []).filter((x) => x.type === "normal" && x.amount && x.date).map((x) => ({ date: x.date!.slice(0, 10), price: x.amount!, area: x.area ?? null }));
    const v = valueFromSales({ area: c.housingArea!, type: homeTypeOf(c.addressType) === "andet" ? type : homeTypeOf(c.addressType), zip, lat: c.coordinates?.lat, lon: c.coordinates?.lon, yearBuilt: c.yearBuilt, address: [street, [a.floor, a.door].filter(Boolean).join(". ")].filter(Boolean).join(", "), priorSales: prior }, s.sales, index, new Date(), centroid);
    const img = c.images?.[0]?.imageSources?.slice().sort((x, y) => (x.size?.width ?? 9999) - (y.size?.width ?? 9999)).find((x) => (x.size?.width ?? 0) >= 300)?.url ?? null;
    return {
      url: `https://www.boligsiden.dk/adresse/${c.slugAddress ?? a.slugAddress ?? ""}`, type, address, zip: String(a.zipCode ?? zip), price: c.priceCash!, area: c.housingArea!,
      rooms: c.numberOfRooms ?? null, yearBuilt: c.yearBuilt ?? null, image: img, daysOnMarket: c.daysOnMarket ?? null,
      value: v.status === "ok" ? v.value : null, confidence: v.status === "ok" ? v.confidence : null, nUsed: v.status === "ok" ? v.nUsed : 0,
    };
  });
  if (index) sources.add(index.label);
  return { rows, sources: Array.from(sources), total: cases.length };
}
