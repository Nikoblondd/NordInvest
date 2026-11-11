/*
 * Backtest of the comparable-sales valuation on real, tinglyste Danish sales.
 *
 * For each test sale we pretend it is the day of the sale, value the home with
 * only the sales that happened before that day (never its own), bring the price
 * index to the sale's quarter, and compare with the price it actually sold for.
 *
 *   npx tsx scripts/backtest-valuation.ts            report on the tune and the test set
 *   npx tsx scripts/backtest-valuation.ts --fetch    rebuild the dataset first (slow, polite, cached)
 *   npx tsx scripts/backtest-valuation.ts --rows     also write one row per test sale to scripts/data/
 *
 * Data: the same source and functions as src/lib/brrrr/sales.ts (Boligsiden's
 * tinglyste handler on homes for sale now, DST EJ56 index). One request at a
 * time with a pause, raw pages cached under scripts/.cache/, the dataset saved
 * to scripts/data/backtest-sales.json. Both folders are gitignored.
 *
 * VAL_MODULE=/abs/path/to/valuation.ts swaps in another version of the model
 * (used for the before/after comparison).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BS_TYPES, centroid, nearbyZips, priceIndexFor, salesFromCases } from "../src/lib/brrrr/sales";
import type { HomeType, PriceIndex, Sale, Subject, Valuation } from "../src/lib/brrrr/valuation";
import { median } from "../src/lib/brrrr/stats";
import { areaFor, LANDSDEL } from "../src/lib/dst";
import { zipToMunicipality } from "../src/lib/kommuner";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, ".cache");
const DATA = join(HERE, "data");
const DATASET = join(DATA, "backtest-sales.json");
const UA = { "user-agent": "nordinvest/1.0 (privat backtest; kontakt via nordinvest.io)" };
const PAUSE_MS = 1500;
const MAX_PAGES = 6;

/** Test sales come from these postcodes; comparables from them and their neighbours within 6 km, exactly as in production. */
const CENTRES: { zip: string; types: HomeType[] }[] = [
  // Byen København
  { zip: "2200", types: ["lejlighed"] }, { zip: "2300", types: ["lejlighed", "raekkehus"] }, { zip: "2000", types: ["lejlighed"] },
  { zip: "2400", types: ["lejlighed"] }, { zip: "2770", types: ["hus", "raekkehus"] }, { zip: "2720", types: ["hus"] },
  // Københavns omegn
  { zip: "2800", types: ["lejlighed", "hus", "raekkehus"] }, { zip: "2650", types: ["hus", "lejlighed"] }, { zip: "2750", types: ["raekkehus", "hus"] }, { zip: "2630", types: ["hus", "raekkehus"] },
  // Nordsjælland
  { zip: "3400", types: ["hus", "raekkehus", "lejlighed"] }, { zip: "3000", types: ["lejlighed", "hus"] }, { zip: "3600", types: ["hus"] },
  // Bornholm
  { zip: "3700", types: ["hus"] },
  // Østsjælland
  { zip: "4000", types: ["lejlighed", "hus", "raekkehus"] }, { zip: "4600", types: ["hus", "lejlighed"] },
  // Vest- og Sydsjælland
  { zip: "4700", types: ["hus", "lejlighed"] }, { zip: "4200", types: ["hus"] }, { zip: "4800", types: ["hus"] }, { zip: "4300", types: ["hus", "raekkehus"] },
  // Fyn
  { zip: "5000", types: ["lejlighed"] }, { zip: "5250", types: ["hus"] }, { zip: "5700", types: ["hus", "lejlighed"] }, { zip: "5240", types: ["raekkehus", "hus"] },
  // Sydjylland
  { zip: "6700", types: ["lejlighed", "hus"] }, { zip: "6000", types: ["hus", "raekkehus", "lejlighed"] }, { zip: "7100", types: ["lejlighed", "hus"] }, { zip: "6400", types: ["hus"] },
  // Østjylland
  { zip: "8000", types: ["lejlighed"] }, { zip: "8200", types: ["lejlighed", "raekkehus"] }, { zip: "8700", types: ["hus", "lejlighed"] }, { zip: "8900", types: ["hus"] }, { zip: "8600", types: ["hus", "raekkehus"] },
  // Vestjylland
  { zip: "7400", types: ["hus", "lejlighed"] }, { zip: "8800", types: ["hus"] }, { zip: "7500", types: ["hus"] },
  // Nordjylland
  { zip: "9000", types: ["lejlighed"] }, { zip: "9200", types: ["hus", "raekkehus"] }, { zip: "9800", types: ["hus"] }, { zip: "9900", types: ["hus"] },
];

type Dataset = {
  fetchedAt: string;
  source: string;
  /** Every sale read, per home type and postcode. */
  sales: Sale[];
  /** Which (postcode, type) pairs were read in full. */
  read: string[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Only the fields salesFromCases reads, so a cached page is ~2 % of the raw answer. */
function slim(c: Record<string, any>) {
  const a = c.address ?? {};
  return {
    housingArea: c.housingArea, yearBuilt: c.yearBuilt, daysOnMarket: c.daysOnMarket, addressType: c.addressType, coordinates: c.coordinates,
    address: {
      roadName: a.roadName, houseNumber: a.houseNumber, letter: a.letter, floor: a.floor, door: a.door, zipCode: a.zipCode, slugAddress: a.slugAddress, addressType: a.addressType,
      registrations: (a.registrations ?? []).map((r: Record<string, any>) => ({ amount: r.amount, area: r.area, livingArea: r.livingArea, date: r.date, type: r.type, registrationID: r.registrationID })),
    },
  };
}

let requests = 0;
async function page(zip: string, type: HomeType, p: number): Promise<{ cases: unknown[]; fetchedAt: string } | null> {
  const file = join(CACHE, `bs-${zip}-${type}-${p}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  if (requests++) await sleep(PAUSE_MS);
  const url = `https://api.boligsiden.dk/search/cases?zipCodes=${zip}&addressTypes=${encodeURIComponent(BS_TYPES[type])}&per_page=50&page=${p}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok) {
      const j = (await r.json()) as { cases?: Record<string, any>[] };
      const out = { cases: (j.cases ?? []).map(slim), fetchedAt: new Date().toISOString() };
      writeFileSync(file, JSON.stringify(out));
      return out;
    }
    // Back off properly if the server says no; never hammer.
    await sleep(r && (r.status === 429 || r.status >= 500) ? 30_000 * (attempt + 1) : 5_000);
  }
  return null;
}

async function buildDataset(): Promise<Dataset> {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(DATA, { recursive: true });
  const pairs = new Set<string>();
  for (const c of CENTRES) for (const t of c.types) for (const z of nearbyZips(c.zip, 6, 5)) pairs.add(`${z}|${t}`);
  const sales = new Map<string, Sale>();
  const read: string[] = [];
  let i = 0;
  for (const pair of Array.from(pairs)) {
    const [zip, type] = pair.split("|") as [string, HomeType];
    i++;
    let ok = true, n = 0;
    for (let p = 1; p <= MAX_PAGES; p++) {
      const res = await page(zip, type, p);
      if (!res) { ok = false; break; }
      // "today" is the day the page was read, so resoldWithinMonths is reproducible from the cache.
      for (const s of salesFromCases(res.cases as never[], new Date(res.fetchedAt))) if (s.type === type) { sales.set(`${s.id}|${s.address}|${s.zip}`, s); n++; }
      if (res.cases.length < 50) break;
    }
    if (ok) read.push(pair);
    process.stderr.write(`[${i}/${pairs.size}] ${zip} ${type}: ${n} handler${ok ? "" : " (fejl, springes over)"}\n`);
  }
  const ds: Dataset = { fetchedAt: new Date().toISOString(), source: "Boligsiden: tinglyste handler på boliger til salg (api.boligsiden.dk/search/cases)", sales: Array.from(sales.values()), read };
  writeFileSync(DATASET, JSON.stringify(ds));
  return ds;
}

/* ---------- backtest ---------- */

const TEST_FROM = "2019-01-01";
const TEST_PER_GROUP = 60;

/** Stable 32-bit hash, so the tune/test split and the sampling never change between runs. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export type Row = {
  set: "tune" | "test"; id: string; address: string; zip: string; type: HomeType; landsdel: string; date: string; price: number; area: number; yearBuilt: number | null;
  status: "ok" | "insufficient"; mid?: number; low?: number; high?: number; err?: number; inside?: boolean; confidence?: string;
  nUsed?: number; nEff?: number; radiusKm?: number; yearsBack?: number; medDistKm?: number | null; anchor?: boolean; dispersion?: number;
};

type ValueFn = (subject: Subject, sales: Sale[], index: PriceIndex | null, today?: Date, centroid?: (zip: string) => { lat: number; lon: number } | null) => Valuation;

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d).replace(".", ",")} %`;
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : "–");

function line(label: string, rows: Row[]): string {
  const ok = rows.filter((r) => r.status === "ok");
  if (!ok.length) return `${label.padEnd(34)} n=${String(rows.length).padStart(4)}  (ingen værdi)`;
  const abs = ok.map((r) => Math.abs(r.err!));
  return `${label.padEnd(34)} n=${String(ok.length).padStart(4)}  median fejl ${pct(median(abs)).padStart(7)}  ±10 %: ${share(abs.filter((e) => e <= 0.1).length, ok.length).padStart(4)}  ±20 %: ${share(abs.filter((e) => e <= 0.2).length, ok.length).padStart(4)}  bias ${pct(median(ok.map((r) => r.err!))).padStart(7)}  i interval ${share(ok.filter((r) => r.inside).length, ok.length).padStart(4)}  afvist ${rows.length - ok.length}`;
}

function by(rows: Row[], title: string, key: (r: Row) => string | null, order?: string[]): string {
  const groups = new Map<string, Row[]>();
  for (const r of rows) { const k = key(r); if (k == null) continue; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const keys = order ? order.filter((k) => groups.has(k)) : Array.from(groups.keys()).sort();
  return `\n${title}\n` + keys.map((k) => line(`  ${k}`, groups.get(k)!)).join("\n");
}

const bucket = (x: number | null | undefined, edges: number[], names: string[]) => (x == null ? null : names[edges.findIndex((e) => x < e) === -1 ? names.length - 1 : edges.findIndex((e) => x < e)]);

export function report(rows: Row[], name: string): string {
  const out: string[] = [`\n===== ${name} =====`, line("SAMLET", rows)];
  const typeName: Record<string, string> = { lejlighed: "Ejerlejlighed", hus: "Hus", raekkehus: "Rækkehus" };
  out.push(by(rows, "BOLIGTYPE", (r) => typeName[r.type] ?? r.type));
  out.push(by(rows, "LANDSDEL", (r) => r.landsdel));
  out.push(by(rows, "BYGGEÅR", (r) => bucket(r.yearBuilt, [1930, 1960, 1980, 2000], ["før 1930", "1930–59", "1960–79", "1980–99", "2000 og senere"]) ?? "ukendt", ["før 1930", "1930–59", "1960–79", "1980–99", "2000 og senere", "ukendt"]));
  out.push(by(rows, "STØRRELSE", (r) => bucket(r.area, [50, 75, 100, 140, 180], ["under 50 m²", "50–74 m²", "75–99 m²", "100–139 m²", "140–179 m²", "180 m² og over"]), ["under 50 m²", "50–74 m²", "75–99 m²", "100–139 m²", "140–179 m²", "180 m² og over"]));
  out.push(by(rows, "SALGSÅR", (r) => r.date.slice(0, 4)));
  const ok = rows.filter((r) => r.status === "ok");
  out.push(by(ok, "ANTAL BRUGTE HANDLER", (r) => bucket(r.nUsed, [6, 12, 25], ["3–5", "6–11", "12–24", "25 og flere"]), ["3–5", "6–11", "12–24", "25 og flere"]));
  out.push(by(ok, "SØGERADIUS", (r) => `${String(r.radiusKm).replace(".", ",")} km / ${r.yearsBack} år`));
  out.push(by(ok, "AFSTAND TIL HANDLERNE (median)", (r) => bucket(r.medDistKm, [0.5, 1, 2], ["under 0,5 km", "0,5–1 km", "1–2 km", "over 2 km"]) ?? "ukendt", ["under 0,5 km", "0,5–1 km", "1–2 km", "over 2 km", "ukendt"]));
  out.push(by(ok, "BOLIGENS EGET TIDLIGERE SALG BRUGT", (r) => (r.anchor ? "ja" : "nej")));
  out.push(by(ok, "SIKKERHED", (r) => r.confidence!, ["høj", "middel", "lav"]));
  return out.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const ds: Dataset = args.includes("--fetch") || !existsSync(DATASET) ? await buildDataset() : JSON.parse(readFileSync(DATASET, "utf8"));
  const mod = (await import(process.env.VAL_MODULE ?? "../src/lib/brrrr/valuation")) as { valueFromSales: ValueFn };
  // BT_GAP_MONTHS=18 hides every sale from the last 18 months before the sale date: what Boligsiden can show today.
  const gapMonths = Number(process.env.BT_GAP_MONTHS ?? 0);
  const includePlots = process.env.BT_PLOTS === "1";

  const byZipType = new Map<string, Sale[]>();
  for (const s of ds.sales) { const k = `${s.zip}|${s.type}`; byZipType.set(k, [...(byZipType.get(k) ?? []), s]); }
  const indexCache = new Map<string, PriceIndex | null>();
  mkdirSync(CACHE, { recursive: true });
  async function indexFor(zip: string, type: HomeType) {
    const k = `${areaFor(zipToMunicipality(Number(zip)))}|${type === "lejlighed" ? "l" : "h"}`;
    if (indexCache.has(k)) return indexCache.get(k)!;
    const file = join(CACHE, `dst-${k.replace("|", "-")}.json`);
    let idx: PriceIndex | null = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
    if (!idx) { await sleep(500); idx = await priceIndexFor(zip, type); if (idx) writeFileSync(file, JSON.stringify(idx)); }
    indexCache.set(k, idx);
    return idx;
  }

  const rows: Row[] = [];
  for (const c of CENTRES) for (const type of c.types) {
    if (!ds.read.includes(`${c.zip}|${type}`)) continue;
    const zips = nearbyZips(c.zip, 6, 5);
    const pool = zips.flatMap((z) => byZipType.get(`${z}|${type}`) ?? []);
    const index = await indexFor(c.zip, type);
    const landsdel = LANDSDEL[areaFor(zipToMunicipality(Number(c.zip)))] ?? "Hele landet";
    // Test sales: ordinary sales since 2019 in the centre postcode, m² recorded on the sale itself,
    // not a project purchase (home not back on the market within 18 months), plausible kr/m², and not
    // dated in or before the year the house was built (that is the plot or the project being sold).
    // BT_PLOTS=1 keeps those in, to show what they do to the numbers.
    const tests = (byZipType.get(`${c.zip}|${type}`) ?? [])
      .filter((s) => includePlots || !(s.yearBuilt && Number(s.date.slice(0, 4)) <= s.yearBuilt))
      .filter((s) => s.date >= TEST_FROM && s.areaSource === "handel" && (s.resoldWithinMonths ?? 99) >= 18 && s.price >= 100_000 && s.area > 10 && s.price / s.area >= 2_000 && s.price / s.area <= 200_000)
      .sort((a, b) => hash(a.id) - hash(b.id))
      .slice(0, TEST_PER_GROUP);
    for (const t of tests) {
      const cutoff = gapMonths ? new Date(Date.parse(`${t.date}T00:00:00Z`) - gapMonths * 30.44 * 86_400_000).toISOString().slice(0, 10) : t.date;
      const before = pool.filter((s) => s.date < cutoff && !(s.address === t.address && s.zip === t.zip));
      const prior = pool.filter((s) => s.address === t.address && s.zip === t.zip && s.date < t.date).map((s) => ({ date: s.date, price: s.price, area: s.areaSource === "handel" ? s.area : null }));
      const v = mod.valueFromSales({ area: t.area, type: t.type, zip: t.zip, lat: t.lat, lon: t.lon, yearBuilt: t.yearBuilt, address: t.address, priorSales: prior }, before, index, new Date(`${t.date}T00:00:00Z`), centroid);
      const base = { set: hash(`${t.address}|${t.zip}`) % 2 ? ("test" as const) : ("tune" as const), id: t.id, address: t.address, zip: t.zip, type, landsdel, date: t.date, price: t.price, area: t.area, yearBuilt: t.yearBuilt ?? null };
      if (v.status !== "ok") { rows.push({ ...base, status: "insufficient" }); continue; }
      const d = v.comps.map((x) => x.distanceKm).filter((x): x is number => x != null && Number.isFinite(x));
      rows.push({ ...base, status: "ok", mid: v.value.mid, low: v.value.low, high: v.value.high, err: (v.value.mid - t.price) / t.price, inside: t.price >= v.value.low && t.price <= v.value.high,
        confidence: v.confidence, nUsed: v.nUsed, nEff: v.nEffective, radiusKm: v.radiusKm, yearsBack: v.yearsBack, medDistKm: d.length ? median(d) : null, anchor: !!v.anchor, dispersion: v.dispersion });
    }
  }

  const head = `Datasæt: ${ds.sales.length.toLocaleString("da-DK")} tinglyste handler læst ${ds.fetchedAt.slice(0, 10)} (${ds.read.length} postnummer/type-par). Testhandler: ${rows.length} (fra ${TEST_FROM}, højst ${TEST_PER_GROUP} pr. område og type).` +
    (includePlots ? "\nSalg i eller før byggeåret (grund/projekt) er taget med." : "") +
    (gapMonths ? `\nHandler fra de sidste ${gapMonths} måneder før salget er skjult (svarer til, hvad kilden kan vise i dag).` : "") +
    (process.env.VAL_MODULE ? `\nModel: ${process.env.VAL_MODULE}` : "");
  const text = [head, report(rows.filter((r) => r.set === "tune"), "TUNE-SÆT (brugt til at finde rettelserne)"), report(rows.filter((r) => r.set === "test"), "TEST-SÆT (kun brugt til at måle)")].join("\n");
  console.log(text);
  if (args.includes("--rows")) writeFileSync(join(DATA, `backtest-rows${process.env.BT_LABEL ? `-${process.env.BT_LABEL}` : ""}.json`), JSON.stringify(rows));
  if (!process.env.VAL_MODULE && !gapMonths && !includePlots) writeFileSync(join(HERE, "backtest-result.txt"), text + "\n");
}
main();
