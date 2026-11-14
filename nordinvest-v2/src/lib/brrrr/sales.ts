/*
 * Server-only: collects comparable sales for a home and the price index that
 * brings them to today. Two sources, both labelled on every sale:
 *   - EJF (Ejerfortegnelsen, the official register) through the sold_prices
 *     table the local agent fills, once Datafordeler grants access.
 *   - Boligsiden: the tinglyste handler shown on each home that is for sale
 *     now in the area (its earlier sales). Low volume, one lookup per project,
 *     cached for a week, plain requests only.
 */
import centroids from "@/data/zip-centroids.json";
import { areaFor, categoryFor, fetchIndexSeries } from "@/lib/dst";
import { zipToMunicipality } from "@/lib/kommuner";
import { readCache, writeCache } from "@/lib/app/store";
import { haversineKm } from "./stats";
import type { HomeType, PriceIndex, Sale } from "./valuation";

const BS = "https://api.boligsiden.dk/search/cases";
const UA = { "user-agent": "nordinvest/1.0 (privat)" };
const C = centroids as unknown as Record<string, [number, number]>;

export const centroid = (zip: string) => (C[zip] ? { lat: C[zip][0], lon: C[zip][1] } : null);

/** Boligsiden addressType → our home type. Andelsboliger have no tinglyst price and are left out. */
export function homeTypeOf(addressType?: string | null): HomeType {
  // Boligsiden writes types with spaces ("terraced house"); older data used camelCase.
  switch ((addressType ?? "").replace(/\s+(\w)/g, (_, c: string) => c.toUpperCase())) {
    case "condo":
    case "villaApartment":
      return "lejlighed";
    case "villa":
    case "farm":
    case "houseWithFlat":
      return "hus";
    case "terraced":
    case "terracedHouse":
    case "doubleHouse":
      return "raekkehus";
    case "holidayHouse":
      return "fritidshus";
    default:
      return "andet";
  }
}

export const BS_TYPES: Record<HomeType, string> = { lejlighed: "condo", hus: "villa", raekkehus: "terraced house", fritidshus: "holiday house", andet: "condo" };

/** Postcodes whose centre lies within `km` of the home, nearest first (the home's own first). */
export function nearbyZips(zip: string, km: number, max = 5): string[] {
  const me = centroid(zip);
  if (!me) return [zip];
  return Object.entries(C)
    .map(([z, [lat, lon]]) => ({ z, d: z === zip ? -1 : haversineKm(me, { lat, lon }) }))
    .filter((x) => x.d <= km)
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((x) => x.z);
}

type BsCase = {
  housingArea?: number; priceCash?: number; yearBuilt?: number; daysOnMarket?: number; addressType?: string; coordinates?: { lat: number; lon: number };
  address?: { roadName?: string; houseNumber?: string; letter?: string; floor?: string; door?: string; zipCode?: number; cityName?: string; slugAddress?: string; addressType?: string;
    registrations?: { amount?: number; area?: number; livingArea?: number; date?: string; type?: string; registrationID?: string }[] };
};

export function salesFromCases(cases: BsCase[], today = new Date()): Sale[] {
  const out: Sale[] = [];
  for (const c of cases) {
    // When the home came on the market now; a sale shortly before that is usually a project purchase.
    const listed = today.getTime() - (c.daysOnMarket ?? 0) * 86_400_000;
    const a = c.address ?? {};
    const type = homeTypeOf(a.addressType ?? c.addressType);
    const addr = [`${a.roadName ?? ""} ${a.houseNumber ?? ""}${a.letter ?? ""}`.trim(), [a.floor, a.door].filter(Boolean).join(". ")].filter(Boolean).join(", ");
    for (const r of a.registrations ?? []) {
      if (r.type !== "normal" || !r.amount || !r.date) continue;
      const own = r.area ?? r.livingArea;
      const area = own ?? c.housingArea;
      if (!area) continue;
      out.push({
        id: `bs:${r.registrationID ?? `${addr}-${r.date}`}`,
        source: "boligsiden",
        address: addr,
        zip: String(a.zipCode ?? ""),
        date: r.date.slice(0, 10),
        price: r.amount,
        area,
        areaSource: own ? "handel" : "bolig",
        type,
        yearBuilt: c.yearBuilt ?? null,
        lat: c.coordinates?.lat ?? null,
        lon: c.coordinates?.lon ?? null,
        url: a.slugAddress ? `https://www.boligsiden.dk/adresse/${a.slugAddress}` : null,
        resoldWithinMonths: Math.round((listed - Date.parse(`${r.date.slice(0, 10)}T00:00:00Z`)) / (30.44 * 86_400_000)),
      });
    }
  }
  return out;
}

async function boligsidenZip(zip: string, type: HomeType, area: number): Promise<Sale[]> {
  const key = `sales-${zip}-${type}-${Math.round(area / 10)}`;
  const cached = await readCache<Sale[]>(key, 7 * 24 * 3600 * 1000);
  if (cached) return cached;
  const lo = Math.floor(area * 0.6), hi = Math.ceil(area * 1.6);
  const cases: BsCase[] = [];
  for (let page = 1; page <= 4; page++) {
    const url = `${BS}?zipCodes=${zip}&addressTypes=${encodeURIComponent(BS_TYPES[type])}&housingArea=${lo}-${hi}&per_page=50&page=${page}`;
    const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok) break;
    const j = (await r.json().catch(() => null)) as { cases?: BsCase[] } | null;
    const cs = j?.cases ?? [];
    cases.push(...cs);
    if (cs.length < 50) break;
  }
  const sales = salesFromCases(cases);
  if (cases.length) await writeCache(key, sales);
  return sales;
}

/** Official sales from the sold_prices table (EJF), when the agent has filled it. */
async function ejfZip(zip: string): Promise<Sale[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  const r = await fetch(`${url}/rest/v1/sold_prices?zip=eq.${zip}&select=*&limit=1000`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" }).catch(() => null);
  if (!r?.ok) return [];
  const rows = (await r.json().catch(() => [])) as Record<string, unknown>[];
  return rows.flatMap((x) => {
    const price = Number(x.sale_price ?? x.koebesum ?? x.price), area = Number(x.area);
    const date = String(x.sale_date ?? x.date ?? "");
    if (!price || !area || !date) return [];
    return [{ id: `ejf:${x.id}`, source: "ejf" as const, address: String(x.address ?? ""), zip, date: date.slice(0, 10), price, area, areaSource: "bolig" as const,
      type: homeTypeOf(String(x.type ?? "")), yearBuilt: Number(x.year_built) || null, lat: Number(x.lat) || null, lon: Number(x.lon) || null, url: null }];
  });
}

/** All sales near a home: its own postcode plus neighbouring ones within 6 km. EJF wins over Boligsiden on the same address and date. */
export async function salesNear(zip: string, type: HomeType, area: number, reach: { km: number; max: number } = { km: 6, max: 5 }): Promise<{ sales: Sale[]; zips: string[]; sources: string[] }> {
  const zips = nearbyZips(zip, reach.km, reach.max);
  const [bs, ejf] = await Promise.all([
    Promise.all(zips.map((z) => boligsidenZip(z, type, area))).then((x) => x.flat()),
    Promise.all(zips.map(ejfZip)).then((x) => x.flat()),
  ]);
  const seen = new Set(ejf.map((s) => `${s.address.toLowerCase()}|${s.date}`));
  const merged = [...ejf, ...bs.filter((s) => !seen.has(`${s.address.toLowerCase()}|${s.date}`))];
  const uniq = new Map(merged.map((s) => [s.id, s]));
  const sources = [ejf.length ? "Ejerfortegnelsen (EJF)" : null, bs.length ? "Boligsiden (tinglyste handler)" : null].filter((x): x is string => !!x);
  return { sales: Array.from(uniq.values()), zips, sources };
}

/** DST EJ56 quarterly price index for the home's landsdel and type. */
export async function priceIndexFor(zip: string, type: HomeType): Promise<PriceIndex | null> {
  const muni = zipToMunicipality(Number(zip));
  const area = areaFor(muni);
  const cat = categoryFor(type === "lejlighed" ? "condo" : type === "fritidshus" ? "holiday" : "villa");
  const s = await fetchIndexSeries(area, cat);
  if (!s?.length) return null;
  const series: Record<string, number> = {};
  for (const p of s) series[p.period] = p.value;
  const label = `Danmarks Statistik EJ56 (${cat === "2103" ? "ejerlejligheder" : cat === "0801" ? "fritidshuse" : "enfamiliehuse"}, ${area === "000" ? "hele landet" : "landsdel"})`;
  return { label, series };
}

/**
 * Last resort: the general price level in the town and its surroundings (within 25 km), all home types.
 * First the tinglyste sales of the last 6 years behind every home for sale there; if fewer than 5,
 * the asking prices of the homes for sale now, less a typical 5 % negotiation discount.
 * Public data (Boligsiden), one page per postcode, cached for a week.
 */
export async function areaAverage(zip: string, today = new Date()): Promise<{ ppm: number; n: number; kind: "handler" | "udbud"; zips: string[] } | null> {
  const key = `avg-${zip}`;
  const cached = await readCache<{ ppm: number; n: number; kind: "handler" | "udbud"; zips: string[] }>(key, 7 * 24 * 3600 * 1000);
  if (cached) return cached;
  const zips = nearbyZips(zip, 25, 10);
  const cases = (await Promise.all(zips.map(async (z) => {
    const r = await fetch(`${BS}?zipCodes=${z}&per_page=50`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12_000) }).catch(() => null);
    return r?.ok ? (((await r.json().catch(() => null)) as { cases?: BsCase[] } | null)?.cases ?? []) : [];
  }))).flat();
  const cutoff = new Date(today.getTime() - 6 * 365 * 86_400_000).toISOString().slice(0, 10);
  const median = (xs: number[]) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const sold = salesFromCases(cases, today).filter((s) => s.date >= cutoff && s.area >= 25 && s.price >= 100_000).map((s) => s.price / s.area).filter((x) => x > 1_000 && x < 150_000);
  let out: { ppm: number; n: number; kind: "handler" | "udbud"; zips: string[] } | null = null;
  if (sold.length >= 5) out = { ppm: Math.round(median(sold)), n: sold.length, kind: "handler", zips };
  else {
    const asking = cases.map((c) => (c.priceCash && c.housingArea && c.housingArea >= 25 ? c.priceCash / c.housingArea : 0)).filter((x) => x > 1_000 && x < 150_000);
    if (asking.length >= 3) out = { ppm: Math.round(median(asking) * 0.95), n: asking.length, kind: "udbud", zips };
  }
  if (out) await writeCache(key, out);
  return out;
}
