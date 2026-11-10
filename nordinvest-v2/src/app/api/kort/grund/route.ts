import { NextResponse, type NextRequest } from "next/server";
import { viewer } from "@/lib/brrrr/viewer";
import { getValuation } from "@/lib/vur";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GQL = "https://graphql.datafordeler.dk/FlexibleCurrent/v1";

/** BBR's bygningsanvendelse, the common codes. */
const USE: Record<string, string> = {
  "110": "Stuehus", "120": "Fritliggende enfamiliehus", "121": "Dobbelthus", "122": "Kædehus", "130": "Rækkehus", "131": "Rækkehus", "132": "Dobbelthus", "140": "Etageboligbebyggelse", "150": "Kollegium", "160": "Døgninstitution", "190": "Anden helårsbolig",
  "210": "Landbrugsbygning", "211": "Stald", "212": "Lade", "213": "Maskinhus", "214": "Væksthus", "215": "Udhus (landbrug)", "216": "Lager (landbrug)", "219": "Anden landbrugsbygning",
  "220": "Industri", "221": "Industri", "222": "Værksted", "223": "Energiproduktion", "229": "Anden produktion", "231": "Energiproduktion", "232": "Elforsyning", "233": "Vandforsyning", "234": "Affald og spildevand", "239": "Anden forsyning",
  "310": "Transport", "311": "Banedrift", "312": "Luftfart", "313": "Parkering", "314": "Garage", "315": "Havneanlæg", "319": "Anden transport",
  "320": "Kontor og handel", "321": "Kontor", "322": "Detailhandel", "323": "Lager", "324": "Butikscenter", "325": "Tankstation", "329": "Andet erhverv",
  "330": "Hotel og service", "331": "Hotel", "332": "Bed and breakfast", "333": "Restaurant", "334": "Privat service", "339": "Anden service",
  "410": "Kultur", "420": "Undervisning", "430": "Sundhed", "440": "Daginstitution", "490": "Anden institution",
  "510": "Sommerhus", "520": "Feriecenter", "530": "Idræt", "540": "Kolonihavehus", "590": "Anden fritid",
  "910": "Garage", "920": "Carport", "930": "Udhus", "940": "Drivhus", "950": "Fritliggende overdækning", "960": "Fritliggende udestue", "970": "Tiloversbleven landbrugsbygning", "990": "Faldefærdig bygning", "999": "Ukendt bygning",
};

const GROUP: Record<string, string> = { "1": "Bolig", "2": "Produktion eller forsyning", "3": "Erhverv", "4": "Institution", "5": "Fritid", "9": "Udhus, garage eller carport" };

/** GET ?id=<jordstykke>&bfe=<BFE>: buildings on the parcel and the public valuation. */
export async function GET(req: NextRequest) {
  const v = await viewer();
  if (!v && process.env.NODE_ENV !== "development") return NextResponse.json({ ok: false }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const bfe = Number(req.nextUrl.searchParams.get("bfe"));
  if (!/^\d{1,12}$/.test(id)) return NextResponse.json({ ok: false }, { status: 400 });
  const key = process.env.DATAFORDELER_API_KEY;
  const t = new Date().toISOString();
  const [bbr, vur] = await Promise.all([
    key ? fetch(`${GQL}?apiKey=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ query: `{ BBR_Bygning(first: 50, virkningstid: "${t}", where: { jordstykke: { eq: "${id}" } }) { nodes { byg021BygningensAnvendelse byg026Opfoerelsesaar byg038SamletBygningsareal byg039BygningensSamledeBoligAreal } } }` }),
    }).then((r) => r.json()).catch(() => null) : null,
    Number.isInteger(bfe) && bfe > 0 ? getValuation(bfe).catch(() => null) : null,
  ]);
  type B = { byg021BygningensAnvendelse?: string; byg026Opfoerelsesaar?: number; byg038SamletBygningsareal?: number; byg039BygningensSamledeBoligAreal?: number };
  const buildings = ((bbr?.data?.BBR_Bygning?.nodes ?? []) as B[]).map((b) => ({
    use: USE[b.byg021BygningensAnvendelse ?? ""] ?? GROUP[(b.byg021BygningensAnvendelse ?? "")[0]] ?? "Bygning",
    year: b.byg026Opfoerelsesaar ?? null, area: b.byg038SamletBygningsareal ?? null, homeArea: b.byg039BygningensSamledeBoligAreal ?? null,
  })).sort((a, b) => (b.area ?? 0) - (a.area ?? 0));
  return NextResponse.json({ ok: true, buildings, valuation: vur?.latest ?? null }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
