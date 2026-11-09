/*
 * Backtest of the comparable-sales valuation on real, recent Danish sales.
 * For each test home we pretend it is the day before its sale, value it with
 * only the sales that happened before that day (never its own), and compare
 * with the price it actually sold for. Run: npx tsx scripts/backtest-valuation.ts
 */
import { nearbyZips, priceIndexFor, salesFromCases, centroid, BS_TYPES } from "../src/lib/brrrr/sales";
import { valueFromSales, type HomeType, type Sale } from "../src/lib/brrrr/valuation";
import { median } from "../src/lib/brrrr/stats";

const AREAS: { name: string; zip: string; type: HomeType; area: [number, number] }[] = [
  { name: "Aarhus C, ejerlejlighed", zip: "8000", type: "lejlighed", area: [45, 110] },
  { name: "København NV, ejerlejlighed", zip: "2400", type: "lejlighed", area: [40, 100] },
  { name: "Odense SV, villa", zip: "5250", type: "hus", area: [100, 190] },
  { name: "Aalborg, ejerlejlighed", zip: "9000", type: "lejlighed", area: [45, 110] },
  { name: "Viborg, villa", zip: "8800", type: "hus", area: [100, 200] },
];

async function cases(zip: string, type: HomeType, lo: number, hi: number) {
  const out: unknown[] = [];
  for (let p = 1; p <= 4; p++) {
    const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&addressTypes=${BS_TYPES[type]}&housingArea=${lo}-${hi}&per_page=50&page=${p}`, { headers: { "user-agent": "nordinvest/1.0 (privat backtest)" } });
    if (!r.ok) break;
    const j = (await r.json()) as { cases: unknown[] };
    out.push(...j.cases);
    if (j.cases.length < 50) break;
  }
  return out;
}

const fmt = (n: number) => Math.round(n).toLocaleString("da-DK");

async function main() {
  const errs: number[] = [];
  const per: string[] = [];
  let inside = 0, total = 0, refused = 0;
  const examples: string[] = [];
  for (const a of AREAS) {
    const zips = nearbyZips(a.zip, 6, 3);
    const all: Sale[] = [];
    for (const z of zips) all.push(...salesFromCases((await cases(z, a.type, a.area[0], a.area[1])) as never[]).filter((s) => s.type === a.type));
    const index = await priceIndexFor(a.zip, a.type);
    // Test homes: ordinary 2023–24 sales (not followed by a quick resale), area recorded on the sale itself.
    const tests = all.filter((s) => s.date >= "2023-01-01" && s.date < "2025-01-01" && s.areaSource === "handel" && (s.resoldWithinMonths ?? 99) >= 18).sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 12);
    let shown = 0;
    const mine: number[] = [];
    for (const t of tests) {
      const before = all.filter((s) => s.date < t.date && s.address !== t.address);
      const prior = all.filter((s) => s.address === t.address && s.date < t.date).map((s) => ({ date: s.date, price: s.price, area: s.area }));
      const v = valueFromSales({ area: t.area, type: t.type, zip: t.zip, lat: t.lat, lon: t.lon, yearBuilt: t.yearBuilt, address: t.address, priorSales: prior }, before, index, new Date(`${t.date}T00:00:00Z`), centroid);
      total++;
      if (v.status !== "ok") { refused++; continue; }
      const e = (v.value.mid - t.price) / t.price;
      errs.push(Math.abs(e)); mine.push(Math.abs(e));
      if (t.price >= v.value.low && t.price <= v.value.high) inside++;
      if (shown < 1) {
        shown++;
        examples.push(`${a.name}: ${t.address}, ${t.zip} — solgt ${t.date} for ${fmt(t.price)} kr (${t.area} m²). Værdi før salget: ${fmt(v.value.mid)} kr (spænd ${fmt(v.value.low)}–${fmt(v.value.high)}), sikkerhed ${v.confidence}, ${v.nUsed} handler. Afvigelse ${(e * 100).toFixed(1).replace(".", ",")} %.`);
      }
    }
    per.push(`${a.name}: ${mine.length} testboliger, median afvigelse ${(median(mine) * 100).toFixed(1).replace(".", ",")} %`);
  }
  console.log("PR. OMRÅDE\n" + per.join("\n"));
  console.log("\nEKSEMPLER (én pr. område)\n" + examples.join("\n"));
  console.log(`\nSAMLET: ${total} testboliger, ${errs.length} fik en værdi, ${refused} afvist pga. for få handler.`);
  console.log(`Median absolut afvigelse: ${(median(errs) * 100).toFixed(1).replace(".", ",")} %`);
  console.log(`Inden for ±10 %: ${Math.round((errs.filter((e) => e <= 0.1).length / errs.length) * 100)} %   Inden for ±20 %: ${Math.round((errs.filter((e) => e <= 0.2).length / errs.length) * 100)} %`);
  console.log(`Faktisk pris inden for det viste spænd: ${Math.round((inside / errs.length) * 100)} %`);
}
main();
