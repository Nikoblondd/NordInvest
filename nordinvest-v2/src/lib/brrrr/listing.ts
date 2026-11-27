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
import { INTERNAL_HEADER, internalToken } from "@/lib/internal";
import { fmtFloor } from "./address";
import { homeTypeOf } from "./sales";
import type { Bbr, Listing } from "./project";
import { listingFacts } from "./listing-facts";
import { checkPlans } from "./plan-filter";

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

const PLAN_WORD = /plantegn|floor.?plan|grundplan|etageplan|grundrids/i;

/**
 * Every floor plan we can find: Boligsiden's own list, Boligsiden images whose
 * description says plan, and the plans on the broker's page (schema.org
 * layoutImage, "Plantegning" alt texts). The same image at another size counts once.
 */
function floorPlansOf(c: BsCase | null, fromPage: string[] | undefined): string[] {
  const tagged = (c?.images ?? []).filter((img) => (img.imageSources ?? []).some((x) => PLAN_WORD.test(String((x as { alt?: string }).alt ?? ""))));
  const all = [...(c?.floorPlanImages ?? []), ...tagged].map(largest).concat(fromPage ?? []).filter((x): x is string => !!x && /^https?:\/\//.test(x));
  const seen = new Set<string>();
  return all.filter((u) => {
    // Size, colour and quality parameters do not make another image.
    const k = u.replace(/([?&])(w|h|width|height|size|quality|q|bgcolor|dpi|jq|tp|fo|fm|format|auto|fit|crop)=[^&#]*/gi, "$1").replace(/[?&]+$/, "").replace(/\/(\d{2,4})x(\d{2,4})\//, "/");
    return seen.has(k) ? false : (seen.add(k), true);
  }).slice(0, 8);
}

const largest = (img?: { imageSources?: { url: string; size?: { width: number } }[] }) =>
  img?.imageSources?.slice().sort((a, b) => (b.size?.width ?? 0) - (a.size?.width ?? 0))[0]?.url ?? null;

/** Road names compared loosely: "Åboulevard", "Aaboulevard" and "aboulevard" are the same road. */
const canon = (s: string) => s.toLowerCase().replace(/å/g, "aa").replace(/ø/g, "oe").replace(/æ/g, "ae").normalize("NFKD").replace(/[^a-z0-9]/g, "").replace(/aa/g, "a").replace(/oe/g, "o").replace(/ae/g, "e");
/** Floors as Boligsiden writes them: "st" is 0, "kl" is -1. */
const floorKey = (f: string | null | undefined) => { const x = (f ?? "").toLowerCase().replace(/[^a-z0-9-]/g, ""); return x === "st" ? "0" : x === "kl" || x === "k" || x === "k1" ? "-1" : x; };
const doorKey = (d: string | null | undefined) => (d ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const ENT: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", aring: "å", Aring: "Å", oslash: "ø", Oslash: "Ø", aelig: "æ", AElig: "Æ" };
/** Broker pages hand over titles: decode entities and cut the page-title noise around the address. */
export function cleanAddress(raw: string): string {
  let a = raw.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&([a-z]+);/gi, (m, n) => ENT[n] ?? m);
  a = a.split(/\s[|–—]\s|\|/)[0];
  a = a.replace(/^\s*(ejerlejlighed|lejlighed|villa|rækkehus|fritidshus|landejendom|andelsbolig|villalejlighed|bolig|helårsgrund|grund)\s*[-–:,]?\s+/i, "");
  return a.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
}

/** Many broker links carry the address in the path: ".../aaboulevard-16-st/..." with the zip nearby. */
export function addressFromUrl(url: string): string | null {
  let path = "";
  try { path = decodeURIComponent(new URL(url).pathname).toLowerCase(); } catch { return null; }
  const segs = path.split("/").filter(Boolean);
  const zipSeg = segs.find((x) => /^\d{4}$/.test(x));
  for (const seg of segs) {
    const m = seg.match(/^([a-zæøå.]+(?:-[a-zæøå.]+)*?)-(\d{1,4}[a-z]?)(?:-((?:st|kl|\d{1,2})(?:-(?:th|tv|mf|\d{1,4}))?))?(?:-(\d{4})(?:-[a-zæøå-]+)?)?$/);
    if (!m) continue;
    const zip = m[4] ?? zipSeg;
    if (!zip) continue;
    const road = m[1].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const fl = m[3] ? `, ${m[3].replace("-", ". ")}` : "";
    return `${road} ${m[2].toUpperCase()}${fl}, ${zip}`;
  }
  return null;
}

/** Parse "Vejnavn 12A, 2. tv, 8000 Aarhus C" into parts. */
export function parseAddr(a: string): { road: string; number: string; letter: string; floor: string; door: string; zip: string } | null {
  const zip = a.match(/\b(\d{4})\b(?!.*\b\d{4}\b)/)?.[1];
  const m = a.match(/^\s*(.+?)\s+(\d+)\s*([A-Za-z])?\b/);
  if (!zip || !m) return null;
  const rest = a.slice(m[0].length).replace(new RegExp(`\\b${zip}\\b.*$`), "");
  const fl = rest.match(/(\d+|st|kl)\.?\s*(th|tv|mf|\d+)?/i);
  return { road: m[1].trim(), number: m[2], letter: (m[3] ?? "").toLowerCase(), floor: fl ? fl[1].toLowerCase() : "", door: fl?.[2]?.toLowerCase() ?? "", zip };
}

async function casesFor(q: string): Promise<BsCase[] | null> {
  const r = await fetch(`https://api.boligsiden.dk/search/cases?${q}`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r?.ok) return null;
  return ((await r.json().catch(() => null)) as { cases?: BsCase[] } | null)?.cases ?? [];
}

/** Boligsiden keeps the letter in the house number ("8E"), sometimes also as its own field. */
const houseOf = (c: BsCase) => { const n = String(c.address?.houseNumber ?? "").toLowerCase(), l = (c.address?.letter ?? "").toLowerCase(); return l && !n.endsWith(l) ? n + l : n; };

/** The home on Boligsiden: by road first (one call), then the whole postcode page by page. */
export async function findCase(address: string): Promise<BsCase | null> {
  const p = parseAddr(address);
  if (!p) return null;
  const house = `${p.number}${p.letter}`.toLowerCase();
  const pick = (cs: BsCase[]) => {
    const hits = cs.filter((c) => canon(c.address?.roadName ?? "") === canon(p.road) && houseOf(c) === house);
    const exact = hits.find((c) => (!p.floor || floorKey(c.address?.floor) === floorKey(p.floor)) && (!p.door || doorKey(c.address?.door) === doorKey(p.door)));
    return exact ?? (hits.length === 1 ? hits[0] : null);
  };
  const byRoad = await casesFor(`zipCodes=${p.zip}&roads=${encodeURIComponent(p.road)}&per_page=50`);
  const hit = byRoad && pick(byRoad);
  if (hit) return hit;
  for (let page = 1; page <= 10; page++) {
    const cs = await casesFor(`zipCodes=${p.zip}&per_page=50&page=${page}`);
    if (!cs) return null;
    const h = pick(cs);
    if (h) return h;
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
  const run = async () => {
    // Called from our own routes after the member check, so the extractor's gate is passed with the in-process token.
    const req = new NextRequest(`http://localhost/api/extract?url=${encodeURIComponent(url)}`, { headers: { [INTERNAL_HEADER]: internalToken, ...(cookie ? { cookie } : {}) } });
    const res = await extract(req).catch(() => null);
    return (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; fields?: Record<string, unknown>; images?: string[]; floorPlans?: string[]; text?: string } | null;
  };
  let j = await run();
  // A portal that hiccups (rate limit, cold start) gets one more try.
  if (!(typeof j?.fields?.address === "string" && j.fields.address)) j = (await run()) ?? j;
  const f = j?.fields ?? {};
  const fromPage = typeof f.address === "string" ? cleanAddress(f.address) : "";
  const fromUrl = addressFromUrl(url);
  // The page's own address first; the link's address when the page gave none, or when only the link's finds the home.
  let c: BsCase | null = null, address = fromPage || fromUrl || "";
  for (const cand of [fromPage, fromUrl].filter((x): x is string => !!x)) {
    c = await findCase(cand);
    if (c) { address = cand; break; }
  }
  // No postcode on the page or in the link: find the road on Boligsiden and match house number and town.
  if (!c && address && !parseAddr(address)) {
    const m = address.match(/^\s*(.+?)\s+(\d+\s*[A-Za-z]?)\b(.*)$/);
    const cs = m ? await casesFor(`roads=${encodeURIComponent(m[1].trim())}&per_page=50`) : null;
    const town = m ? canon(m[3].split(",").pop() ?? "") : "";
    const hit = cs?.filter((x) => houseOf(x) === m![2].replace(/\s/g, "").toLowerCase() && (!town || canon(x.address?.cityName ?? "") === town));
    if (hit?.length) {
      const z = hit[0].address!;
      c = await findCase(`${m![1].trim()} ${m![2]}${m![3].replace(/,[^,]*$/, "")}, ${z.zipCode} ${z.cityName}`) ?? (hit.length === 1 ? hit[0] : null);
    }
  }
  if (!address) return { ok: false, error: "Linket gav ingen adresse. Prøv linket fra Boligsiden, eller mæglerens side for boligen (ikke en søgeside)." };
  if (!c && !parseAddr(address) && fromUrl && parseAddr(fromUrl)) address = fromUrl;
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
  let host = "mæglerens side";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
  const [facts, plans] = await Promise.all([
    listingFacts(f, j?.text, `Salgsopstillingen på ${host}`).catch(() => null),
    checkPlans(floorPlansOf(c, j?.floorPlans)),
  ]);
  return {
    ok: true,
    listing: {
      url,
      address: addr,
      zip: String(a?.zipCode ?? p?.zip ?? ""),
      city: a?.cityName ?? "",
      price: Number(f.price) || c?.priceCash || null,
      area: c?.housingArea ?? (Number(f.housingArea) || Number(f.area) || null),
      rooms: c?.numberOfRooms ?? (Number(f.rooms) || null),
      yearBuilt: c?.yearBuilt ?? (Number(f.yearBuilt) || null),
      type: homeTypeOf(rawType),
      rawType,
      lat, lon,
      images,
      floorPlanImages: plans.urls,
      plansChecked: true,
      planCrops: plans.crops,
      planFloors: plans.floors,
      monthlyExpense: c?.monthlyExpense ?? (Number(f.monthlyExpenses) || null),
      energyLabel: c?.energyLabel ?? (typeof f.energyLabel === "string" ? f.energyLabel : null),
      bfe: a?.bfeNumbers?.length === 1 ? a.bfeNumbers[0] : Number(f.bfe) || null,
      daysOnMarket: c?.daysOnMarket ?? null,
      facts,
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
