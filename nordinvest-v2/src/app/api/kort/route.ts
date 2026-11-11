import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { fmtFloor } from "@/lib/brrrr/address";
import { nearbyZips } from "@/lib/brrrr/sales";
import zipCentroids from "@/data/zip-centroids.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const WFS = "https://geoserver.plandata.dk/geoserver/ows";
const C = zipCentroids as unknown as Record<string, [number, number]>;
const ymd = (d: Date) => Number(d.toISOString().slice(0, 10).replace(/-/g, ""));

type Feature = { type: "Feature"; geometry: unknown; properties: Record<string, unknown> };

async function plans(layer: "forslag" | "vedtaget", bbox: number[]): Promise<Feature[]> {
  const since = new Date(); since.setMonth(since.getMonth() - 24);
  const filter = `BBOX(geometri,${bbox.join(",")},'EPSG:4326')${layer === "vedtaget" ? ` AND datovedt >= ${ymd(since)}` : ""}`;
  const props = "planid,plannavn,plannr,kommunenavn,anvendelsegenerel,datoforsl,datovedt,datostart,datoslut,doklink,maxetager,bygm2,boligenhed,geometri";
  const url = `${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=pdk:theme_pdk_lokalplan_${layer}&outputFormat=application/json&count=150&srsName=EPSG:4326&propertyName=${props}&CQL_FILTER=${encodeURIComponent(filter)}`;
  const r = await fetch(url, { next: { revalidate: 6 * 3600 }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { features?: Feature[] } | null;
  return (j?.features ?? []).map((f) => ({ ...f, properties: { ...f.properties, layer } }));
}

type BsCase = { addressType?: string; priceCash?: number; housingArea?: number; lotArea?: number; coordinates?: { lat: number; lon: number }; slugAddress?: string;
  address?: { roadName?: string; houseNumber?: string; floor?: string; door?: string; zipCode?: number; cityName?: string }; defaultImage?: { imageSources?: { url: string; size?: { width: number } }[] } };

async function forSale(zip: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const t of ["condo", "villa", "terraced house", "full year plot"]) {
    const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&addressTypes=${encodeURIComponent(t)}&per_page=50`, { headers: { "user-agent": "nordinvest/1.0 (privat)" }, next: { revalidate: 3600 }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const cs = ((await r?.json().catch(() => null)) as { cases?: BsCase[] } | null)?.cases ?? [];
    for (const c of cs) {
      if (!c.coordinates) continue;
      const a = c.address ?? {};
      const img = c.defaultImage?.imageSources?.slice().sort((x, y) => (x.size?.width ?? 0) - (y.size?.width ?? 0)).find((x) => (x.size?.width ?? 0) >= 300)?.url ?? null;
      out.push({ lat: c.coordinates.lat, lon: c.coordinates.lon, plot: t === "full year plot", type: t, price: c.priceCash ?? null, area: c.housingArea ?? null, lot: c.lotArea ?? null,
        address: `${a.roadName ?? ""} ${a.houseNumber ?? ""}${fmtFloor(a.floor, a.door)}, ${a.zipCode ?? ""} ${a.cityName ?? ""}`.trim(),
        url: c.slugAddress ? `https://www.boligsiden.dk/adresse/${c.slugAddress}` : null, image: img });
    }
  }
  return out;
}

/** GET ?bbox=w,s,e,n : local plans (proposals and plans adopted in the last 24 months) and homes and plots for sale in view. */
export async function GET(req: NextRequest) {
  const v = await viewer();
  // The dev preview (/dev/kort) runs without a login; production always requires one.
  if (!v && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const bbox = (req.nextUrl.searchParams.get("bbox") ?? "").split(",").map(Number);
  if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) return NextResponse.json({ ok: false, error: "bbox" }, { status: 400 });
  const [w, s, e, n] = bbox;
  if ((e - w) * (n - s) > 0.06) return NextResponse.json({ ok: true, tooBig: true, plans: [], listings: [] });
  const cLat = (s + n) / 2, cLon = (w + e) / 2;
  let nearest: string | null = null, best = Infinity;
  for (const [z, [la, lo]] of Object.entries(C)) { const d = (la - cLat) ** 2 + ((lo - cLon) * 0.56) ** 2; if (d < best) { best = d; nearest = z; } }
  const zips = nearest ? [nearest, ...nearbyZips(nearest, 4, 3).filter((z) => z !== nearest)].slice(0, 3) : [];
  const [forslag, vedtaget, ...sales] = await Promise.all([plans("forslag", bbox), plans("vedtaget", bbox), ...zips.map(forSale)]);
  const listings = sales.flat().filter((x) => (x.lat as number) >= s && (x.lat as number) <= n && (x.lon as number) >= w && (x.lon as number) <= e);
  return NextResponse.json({ ok: true, plans: [...forslag, ...vedtaget], listings, zips, sources: ["Plandata.dk (lokalplaner)", "Boligsiden (boliger og grunde til salg)"] });
}
