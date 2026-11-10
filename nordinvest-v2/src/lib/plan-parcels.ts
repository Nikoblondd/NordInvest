/*
 * The parcels (matrikler) a local plan actually covers.
 *
 * Plan polygon (Plandata, WGS84) → bounding box → every jordstykke in it from
 * Matriklen's WFS on Datafordeler (free, the web API key) → share of each
 * parcel's area that lies inside the plan, measured by sampling a grid of
 * points. "Inde" means at least 90 % inside, "delvist" 5–90 %; parcels that only
 * touch the edge (under 5 %, usually drawing tolerance) are left out, because a
 * home next to a plan is not a home in it.
 *
 * Then one GraphQL call each for the addresses (DAR_Husnummer by jordstykke) and
 * the owner type (BBR_Ejendomsrelation by BFE). Owner names, ownership dates and
 * purchase prices are in EJF, which needs separate access; see `ownerAccess`.
 */

const WFS = "https://wfs.datafordeler.dk/MATRIKLEN2/MatGaeldendeOgForeloebigWFS/1.0.0/WFS";
const GQL = "https://graphql.datafordeler.dk/FlexibleCurrent/v1";

export type Ring = [number, number][];
/** A polygon as rings: the first is the outer edge, the rest are holes. */
export type Poly = Ring[];

export type Parcel = {
  id: string;
  matrikelnr: string;
  ejerlavskode: string;
  kommunekode: string;
  bfe: string | null;
  area: number | null;
  rings: Poly[];
};

export type ParcelHit = Omit<Parcel, "rings"> & {
  geometry: { type: "MultiPolygon"; coordinates: number[][][][] };
  share: number;
  status: "inde" | "delvist";
  addresses: string[];
  ownerType: string | null;
  ownerCode: string | null;
};

/** BBR's ejerforholdskode, as plain words. */
export const OWNER_TYPES: Record<string, string> = {
  "10": "Privatperson",
  "20": "Almen bolig",
  "30": "Selskab",
  "40": "Forening eller fond",
  "41": "Andelsboligforening",
  "50": "Kommunen",
  "60": "Anden kommune",
  "70": "Region",
  "80": "Staten",
  "90": "Ejerlejligheder / blandet",
};

/* ---------- geometry ---------- */

export function polysOf(geometry: unknown): Poly[] {
  const g = geometry as { type?: string; coordinates?: unknown } | null;
  if (g?.type === "Polygon") return [g.coordinates as Poly];
  if (g?.type === "MultiPolygon") return g.coordinates as Poly[];
  return [];
}

function inRing(x: number, y: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function inPolys(x: number, y: number, polys: Poly[]): boolean {
  for (const p of polys) {
    if (!p.length || !inRing(x, y, p[0])) continue;
    if (p.slice(1).some((h) => inRing(x, y, h))) continue;
    return true;
  }
  return false;
}

export function bboxOf(polys: Poly[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of polys) for (const [x, y] of p[0] ?? []) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n];
}

/** Share (0–1) of the parcel that lies inside the plan, from a grid of sample points. */
export function overlapShare(parcel: Poly[], plan: Poly[], steps = 16): number {
  const [w, s, e, n] = bboxOf(parcel);
  const [pw, ps, pe, pn] = bboxOf(plan);
  if (e < pw || w > pe || n < ps || s > pn) return 0;
  let inP = 0, both = 0;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const x = w + ((i + 0.5) / steps) * (e - w), y = s + ((j + 0.5) / steps) * (n - s);
      if (!inPolys(x, y, parcel)) continue;
      inP++;
      if (inPolys(x, y, plan)) both++;
    }
  }
  return inP ? both / inP : 0;
}

/* ---------- Matriklen WFS ---------- */

const tag = (block: string, name: string) => block.match(new RegExp(`<mat:${name}[^>]*>([^<]*)</mat:${name}>`))?.[1] ?? null;

/** Parse the WFS GML 3.2 answer (lon/lat in EPSG:4326). */
export function parseParcels(xml: string): Parcel[] {
  const out: Parcel[] = [];
  for (const m of Array.from(xml.matchAll(/<mat:Jordstykke_Gaeldende\b[\s\S]*?<\/mat:Jordstykke_Gaeldende>/g))) {
    const b = m[0];
    const rings: Poly[] = [];
    for (const pm of Array.from(b.matchAll(/<gml:Polygon\b[\s\S]*?<\/gml:Polygon>/g))) {
      const poly: Poly = [];
      for (const rm of Array.from(pm[0].matchAll(/<gml:(exterior|interior)>[\s\S]*?<gml:posList[^>]*>([^<]*)<\/gml:posList>/g))) {
        const nums = rm[2].trim().split(/\s+/).map(Number);
        const ring: Ring = [];
        for (let i = 0; i + 1 < nums.length; i += 2) ring.push([nums[i], nums[i + 1]]);
        if (rm[1] === "exterior") poly.unshift(ring); else poly.push(ring);
      }
      if (poly.length) rings.push(poly);
    }
    const id = tag(b, "id.lokalId");
    if (!id || !rings.length) continue;
    const area = Number(tag(b, "registreretAreal"));
    out.push({ id, matrikelnr: tag(b, "matrikelnummer") ?? "?", ejerlavskode: tag(b, "ejerlavskode") ?? "", kommunekode: tag(b, "kommunekode") ?? "", bfe: tag(b, "samletFastEjendomLokalId"), area: Number.isFinite(area) && area > 0 ? area : null, rings });
  }
  return out;
}

/** Datafordeler's WFS is load-balanced and some nodes answer with a mapping error: retry those. */
async function wfsPage(bbox: number[], start: number, key: string): Promise<{ parcels: Parcel[]; matched: number } | null> {
  const url = `${WFS}?apiKey=${encodeURIComponent(key)}&service=WFS&version=2.0.0&request=GetFeature&typenames=mat:Jordstykke_Gaeldende&count=1000&startIndex=${start}&outputFormat=${encodeURIComponent("application/gml+xml; version=3.2")}&srsName=EPSG:4326&bbox=${bbox.map((n) => n.toFixed(6)).join(",")},EPSG:4326`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(25_000) }).catch(() => null);
    const xml = r?.ok ? await r.text().catch(() => "") : "";
    if (xml.includes("FeatureCollection")) return { parcels: parseParcels(xml), matched: Number(xml.match(/numberMatched="(\d+)"/)?.[1] ?? 0) };
  }
  return null;
}

async function gql<T>(query: string, key: string): Promise<T | null> {
  const r = await fetch(`${GQL}?apiKey=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }), cache: "no-store", signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { data?: T; errors?: unknown[] } | null;
  return j && !j.errors?.length ? j.data ?? null : null;
}

const MAX_PARCELS = 3000;

/** Every parcel that lies (partly) inside the plan, largest share first. */
export async function parcelsInPlan(planGeometry: unknown): Promise<{ ok: true; parcels: ParcelHit[]; scanned: number; capped: boolean } | { ok: false; error: string }> {
  const key = process.env.DATAFORDELER_API_KEY;
  if (!key) return { ok: false, error: "Matrikeldata er ikke slået til på serveren." };
  const plan = polysOf(planGeometry);
  if (!plan.length) return { ok: false, error: "Planen har ingen afgrænsning." };
  const bbox = bboxOf(plan);
  const all: Parcel[] = [];
  let matched = 0;
  for (let start = 0; start < MAX_PARCELS; start += 1000) {
    const page = await wfsPage(bbox, start, key);
    if (!page) { if (!all.length) return { ok: false, error: "Matrikelkortet svarede ikke. Prøv igen om lidt." }; break; }
    all.push(...page.parcels);
    matched = page.matched;
    if (all.length >= matched || page.parcels.length < 1000) break;
  }
  const seen = new Set<string>();
  const hits = all.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .map((p) => ({ p, share: overlapShare(p.rings, plan) }))
    .filter((x) => x.share >= 0.05)
    .sort((a, b) => b.share - a.share);

  // Addresses on each parcel and the owner type per BFE, in batches.
  const t = new Date().toISOString();
  const addr = new Map<string, string[]>();
  const owner = new Map<string, string>();
  const ids = hits.map((h) => h.p.id);
  const bfes = Array.from(new Set(hits.map((h) => h.p.bfe).filter((x): x is string => !!x)));
  const chunks = <X,>(xs: X[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
  await Promise.all([
    ...chunks(ids, 200).map(async (c) => {
      const d = await gql<{ DAR_Husnummer: { nodes: { jordstykke: string; adgangsadressebetegnelse: string }[] } }>(
        `{ DAR_Husnummer(first: 1000, virkningstid: "${t}", where: { jordstykke: { in: [${c.map((x) => `"${x}"`).join(",")}] } }) { nodes { jordstykke adgangsadressebetegnelse } } }`, key);
      for (const n of d?.DAR_Husnummer.nodes ?? []) addr.set(n.jordstykke, [...(addr.get(n.jordstykke) ?? []), n.adgangsadressebetegnelse]);
    }),
    ...chunks(bfes, 200).map(async (c) => {
      const d = await gql<{ BBR_Ejendomsrelation: { nodes: { bfeNummer: number | string; ejendommensEjerforholdskode: string | null }[] } }>(
        `{ BBR_Ejendomsrelation(first: 1000, virkningstid: "${t}", where: { bfeNummer: { in: [${c.join(",")}] } }) { nodes { bfeNummer ejendommensEjerforholdskode } } }`, key);
      for (const n of d?.BBR_Ejendomsrelation.nodes ?? []) if (n.ejendommensEjerforholdskode) owner.set(String(n.bfeNummer), n.ejendommensEjerforholdskode);
    }),
  ]);

  const parcels: ParcelHit[] = hits.map(({ p, share }) => {
    const code = p.bfe ? owner.get(p.bfe) ?? null : null;
    const { rings, ...rest } = p;
    return {
      ...rest,
      geometry: { type: "MultiPolygon", coordinates: rings },
      share: Math.round(share * 100) / 100,
      status: share >= 0.9 ? "inde" : "delvist",
      addresses: Array.from(new Set(addr.get(p.id) ?? [])).sort((a, b) => a.localeCompare(b, "da", { numeric: true })),
      ownerCode: code,
      ownerType: code ? OWNER_TYPES[code] ?? `Kode ${code}` : null,
    };
  });
  return { ok: true, parcels, scanned: all.length, capped: matched > all.length };
}
