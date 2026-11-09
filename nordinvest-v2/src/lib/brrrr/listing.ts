/*
 * Server-only: turn a listing link (Boligsiden or any broker page) into a
 * Listing. The broker page gives price and photos through the existing
 * extractor; the same home on Boligsiden gives coordinates, floor plans, BBR
 * facts and its earlier tinglyste sales.
 */
import { NextRequest } from "next/server";
import { GET as extract } from "@/app/api/extract/route";
import { resolveAddress } from "@/lib/dar";
import { dossier } from "@/lib/dossier";
import { fmtFloor } from "./address";
import { homeTypeOf } from "./sales";
import type { Bbr, Listing } from "./project";

const UA = { "user-agent": "nordinvest/1.0 (privat)" };

type BsCase = {
  caseID?: string; priceCash?: number; housingArea?: number; numberOfRooms?: number; yearBuilt?: number; energyLabel?: string; monthlyExpense?: number;
  addressType?: string; daysOnMarket?: number; coordinates?: { lat: number; lon: number };
  images?: { imageSources?: { url: string; size?: { width: number } }[] }[];
  floorPlanImages?: { imageSources?: { url: string; size?: { width: number } }[] }[];
  defaultImage?: { imageSources?: { url: string; size?: { width: number } }[] };
  address?: { addressID?: string; roadName?: string; houseNumber?: string; letter?: string; floor?: string; door?: string; zipCode?: number; cityName?: string; bfeNumbers?: number[];
    registrations?: { amount?: number; date?: string; type?: string; area?: number; livingArea?: number }[] };
};

const largest = (img?: { imageSources?: { url: string; size?: { width: number } }[] }) =>
  img?.imageSources?.slice().sort((a, b) => (b.size?.width ?? 0) - (a.size?.width ?? 0))[0]?.url ?? null;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9æøå]/g, "");

/** Parse "Vejnavn 12A, 2. tv, 8000 Aarhus C" into parts. */
export function parseAddr(a: string): { road: string; number: string; letter: string; floor: string; door: string; zip: string } | null {
  const zip = a.match(/\b(\d{4})\b(?!.*\b\d{4}\b)/)?.[1];
  const m = a.match(/^\s*(.+?)\s+(\d+)\s*([A-Za-z])?\b/);
  if (!zip || !m) return null;
  const rest = a.slice(m[0].length);
  const fl = rest.match(/(\d+|st|kl)\.?\s*(th|tv|mf|\d+)?/i);
  return { road: m[1].trim(), number: m[2], letter: (m[3] ?? "").toLowerCase(), floor: fl && !/\b\d{4}\b/.test(fl[0]) ? fl[1].toLowerCase() : "", door: fl?.[2]?.toLowerCase() ?? "", zip };
}

async function findCase(address: string): Promise<BsCase | null> {
  const p = parseAddr(address);
  if (!p) return null;
  for (let page = 1; page <= 8; page++) {
    const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${p.zip}&per_page=50&page=${page}`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok) return null;
    const cs = ((await r.json().catch(() => null)) as { cases?: BsCase[] } | null)?.cases ?? [];
    const hits = cs.filter((c) => norm(c.address?.roadName ?? "") === norm(p.road) && String(c.address?.houseNumber ?? "") === p.number && (c.address?.letter ?? "").toLowerCase() === p.letter);
    const exact = hits.find((c) => (!p.floor || (c.address?.floor ?? "").toLowerCase() === p.floor) && (!p.door || (c.address?.door ?? "").toLowerCase() === p.door));
    if (exact ?? (hits.length === 1 ? hits[0] : null)) return exact ?? hits[0];
    if (cs.length < 50) break;
  }
  return null;
}

/** UTM zone 32N (EPSG:25832) → WGS84, for DAR's address points. */
export function utm32ToLatLon(E: number, N: number): { lat: number; lon: number } {
  const k0 = 0.9996, a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = E - 500000, y = N;
  const M = y / k0, mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) ** 2), T1 = Math.tan(phi1) ** 2, C1 = ep2 * Math.cos(phi1) ** 2;
  const R1 = (a * (1 - e2)) / (1 - e2 * Math.sin(phi1) ** 2) ** 1.5, D = x / (N1 * k0);
  const lat = phi1 - ((N1 * Math.tan(phi1)) / R1) * (D * D / 2 - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24 + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
  const lon = (D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) / Math.cos(phi1);
  return { lat: (lat * 180) / Math.PI, lon: 9 + (lon * 180) / Math.PI };
}

export async function importListing(url: string, cookie: string | null): Promise<{ ok: true; listing: Listing } | { ok: false; error: string }> {
  const req = new NextRequest(`http://localhost/api/extract?url=${encodeURIComponent(url)}`, { headers: cookie ? { cookie } : {} });
  const res = await extract(req).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; fields?: Record<string, unknown>; images?: string[] } | null;
  const f = j?.fields ?? {};
  const address = typeof f.address === "string" ? f.address : "";
  if (!address) return { ok: false, error: j?.error ?? "Linket gav ingen adresse. Prøv linket fra Boligsiden eller mæglerens egen side." };
  const c = await findCase(address);
  const a = c?.address;
  let lat = c?.coordinates?.lat ?? null, lon = c?.coordinates?.lon ?? null;
  if (lat == null) {
    const r = await resolveAddress(address).catch(() => null);
    if (r?.x && r?.y) ({ lat, lon } = utm32ToLatLon(r.x, r.y));
  }
  const p = parseAddr(address);
  const addr = a
    ? `${a.roadName} ${a.houseNumber}${a.letter ?? ""}${fmtFloor(a.floor, a.door)}, ${a.zipCode} ${a.cityName}`
    : address;
  const images = Array.from(new Set([...(j?.images ?? []), largest(c?.defaultImage), ...(c?.images ?? []).map(largest)].filter((x): x is string => !!x))).slice(0, 30);
  const rawType = c?.addressType ?? (typeof f.propertyType === "string" ? f.propertyType : null);
  return {
    ok: true,
    listing: {
      url,
      address: addr,
      zip: String(a?.zipCode ?? p?.zip ?? ""),
      city: a?.cityName ?? "",
      price: Number(f.price) || c?.priceCash || null,
      area: c?.housingArea ?? (Number(f.area) || null),
      rooms: c?.numberOfRooms ?? (Number(f.rooms) || null),
      yearBuilt: c?.yearBuilt ?? (Number(f.yearBuilt) || null),
      type: homeTypeOf(rawType),
      rawType,
      lat, lon,
      images,
      floorPlanImages: (c?.floorPlanImages ?? []).map(largest).filter((x): x is string => !!x),
      monthlyExpense: c?.monthlyExpense ?? (Number(f.monthlyExpenses) || null),
      energyLabel: c?.energyLabel ?? (typeof f.energyLabel === "string" ? f.energyLabel : null),
      bfe: a?.bfeNumbers?.length === 1 ? a.bfeNumbers[0] : Number(f.bfe) || null,
      daysOnMarket: c?.daysOnMarket ?? null,
      priorSales: (a?.registrations ?? []).filter((r) => r.type === "normal" && r.amount && r.date).map((r) => ({ date: r.date!.slice(0, 10), price: r.amount!, area: r.area ?? r.livingArea ?? null })),
    },
  };
}

/** BBR facts from Datafordeler (official), via the existing dossier. */
export async function bbrFor(address: string, zip: string): Promise<Bbr | null> {
  const d = await dossier(address, Number(zip) || null).catch(() => null);
  if (!d) return null;
  return {
    source: "BBR via Datafordeler",
    // In a building with several homes BBR's building area is the whole block; the flat's own m² comes from the listing (BBR-enhed).
    area: d.units && d.units.residential > 1 ? null : d.units?.residentialArea || d.building?.area || null,
    yearBuilt: d.building?.builtYear ?? null,
    renovatedYear: d.building?.renovatedYear ?? null,
    floors: d.building?.floors ?? null,
    roof: d.building?.roof ?? null,
    wall: d.building?.wall ?? null,
    heating: [d.building?.heating, d.building?.fuel].filter(Boolean).join(", ") || null,
    unitsInProperty: d.units?.residential ?? null,
    landTaxYear: d.landTax?.annual ?? null,
    publicValue: d.valuation?.propertyValue ?? null,
    kommune: d.kommune,
    fetchedAt: d.fetchedAt,
  };
}
