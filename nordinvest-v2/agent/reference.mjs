#!/usr/bin/env node
// ── NordInvest Reference-Data Builder ─────────────────────────────────────────
// The independent "Datamotor". Turns the whole live market the agent keeps fresh
// (public.market_listings) into DOCUMENTED benchmark series, so the analyzer can
// show sourced figures instead of invisible constants:
//
//   • residential sale price pr. m²  — median per landsdel × boligtype (n, dato)
//   • commercial price/opex/afkast   — median per landsdel (erhverv, n, dato)
//   • a zip → landsdel map           — derived from the data itself
//
// Everything is published to public/reference.json (committed & deployed, and the
// source of the public /data transparency page) plus a local snapshot. Runs
// standalone (`node agent/reference.mjs`) and is called at the end of each sweep.
//
// It documents only what we can legally stand behind: our own scraped for-sale
// market. It never fabricates rent — residential rent has no free documented
// source yet (see /data), so the analyzer still marks estimated rent as Estimat.

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import { writeFile, mkdir } from "node:fs/promises";

const HERE = dirname(fileURLToPath(import.meta.url));

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const v = m[2].trim().replace(/^["']|["']$/g, "");
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv(join(HERE, ".env"));

const SUPA_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const SUPA_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Residential types that make sense as a rental-investment benchmark. Holiday
// houses and farms are published separately (they distort a kr/m² comparison).
const INVESTMENT_TYPES = new Set(["condo", "cooperative", "villa apartment", "terraced house", "villa"]);

const median = (xs) => {
  const a = xs.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
};

async function pageAll(select, filter) {
  // Page past PostgREST's 1000-row cap until a short page ends the set.
  const out = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const res = await fetch(`${SUPA_URL}/rest/v1/market_listings?${filter}&select=${select}`, {
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${SUPA_KEY}`,
        Range: `${from}-${from + step - 1}`,
        "Range-Unit": "items",
      },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < step) break;
    if (from > 200000) break; // hard safety
  }
  return out;
}

function summarise(rows, valueOf, min, max) {
  const vals = [];
  for (const r of rows) {
    const v = valueOf(r);
    if (Number.isFinite(v) && v >= min && v <= max) vals.push(v);
  }
  const med = median(vals);
  return med == null ? null : { value: Math.round(med), n: vals.length };
}

export async function buildReference({ log = console.log } = {}) {
  if (!SUPA_URL || !SUPA_KEY) throw new Error("Supabase creds missing (agent/.env)");
  const asOf = new Date().toISOString().slice(0, 10);

  log("⟳ referencedata: henter boliger…");
  const bolig = await pageAll(
    "region,zip,type,price,area",
    "market=eq.bolig&status=neq.gone&area=not.is.null&price=not.is.null",
  );
  log(`   ${bolig.length} boliger`);
  log("⟳ referencedata: henter erhverv…");
  const erhverv = await pageAll(
    "region,zip,subcategory,price,area,operating_cost,return_percent",
    "market=eq.investering&status=neq.gone&area=not.is.null&price=not.is.null",
  );
  log(`   ${erhverv.length} erhverv`);
  log("⟳ referencedata: henter udlejning…");
  const udlejning = await pageAll(
    "region,zip,subcategory,price,area,operating_cost,return_percent",
    "market=eq.udlejning&status=neq.gone&area=not.is.null&price=not.is.null",
  );
  log(`   ${udlejning.length} udlejningsannoncer`);

  const priceM2 = (r) => r.price / r.area;
  const opexM2Month = (r) => r.operating_cost / r.area; // ejerudgift is monthly in the source

  // ── zip → landsdel (derived from residential data only, so the map stays in
  // one taxonomy — bolig uses landsdel slugs, erhverv uses NUTS3 codes) ─────────
  const regionByZip = {};
  const zipVotes = {};
  for (const r of bolig) {
    if (r.zip == null || !r.region) continue;
    (zipVotes[r.zip] ??= {})[r.region] = (zipVotes[r.zip]?.[r.region] || 0) + 1;
  }
  for (const [zip, votes] of Object.entries(zipVotes)) {
    regionByZip[zip] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
  }

  // ── residential price / m² ──────────────────────────────────────────────────
  const byRegionType = {};
  const byRegion = {};
  const byType = {};
  const groups = new Map();
  for (const r of bolig) {
    if (!r.region || !r.type) continue;
    (groups.get(`${r.region}|${r.type}`) ?? groups.set(`${r.region}|${r.type}`, []).get(`${r.region}|${r.type}`)).push(r);
  }
  for (const [key, rows] of groups) {
    const s = summarise(rows, priceM2, 2000, 200000);
    if (s && s.n >= 8) byRegionType[key] = s; // suppress thin cells
  }
  // per-landsdel, investment-grade residential combined
  const regionRows = {};
  const typeRows = {};
  for (const r of bolig) {
    if (!r.region || !r.type || !INVESTMENT_TYPES.has(r.type)) continue;
    (regionRows[r.region] ??= []).push(r);
    (typeRows[r.type] ??= []).push(r);
  }
  for (const [region, rows] of Object.entries(regionRows)) {
    const s = summarise(rows, priceM2, 2000, 200000);
    if (s && s.n >= 8) byRegion[region] = s;
  }
  for (const [type, rows] of Object.entries(typeRows)) {
    const s = summarise(rows, priceM2, 2000, 200000);
    if (s) byType[type] = s;
  }
  const natInvestRows = bolig.filter((r) => r.type && INVESTMENT_TYPES.has(r.type));
  const residentialNational = summarise(natInvestRows, priceM2, 2000, 200000);

  // ── commercial (erhverv) — price/m², ejerudgift/m²/md., afkast % ─────────────
  const commercialByRegion = {};
  const erhvervByRegion = {};
  for (const r of erhverv) {
    if (!r.region) continue;
    (erhvervByRegion[r.region] ??= []).push(r);
  }
  for (const [region, rows] of Object.entries(erhvervByRegion)) {
    const price = summarise(rows, priceM2, 1000, 200000);
    const opex = summarise(rows.filter((r) => r.operating_cost), opexM2Month, 1, 2000);
    const ret = summarise(rows.filter((r) => r.return_percent), (r) => r.return_percent, 0.5, 25);
    if (price && price.n >= 5) {
      commercialByRegion[region] = {
        priceM2: price.value,
        opexM2: opex?.value ?? null,
        returnPct: ret ? Math.round(ret.value * 10) / 10 : null,
        n: price.n,
      };
    }
  }
  const commercialNational = (() => {
    const price = summarise(erhverv, priceM2, 1000, 200000);
    const opex = summarise(erhverv.filter((r) => r.operating_cost), opexM2Month, 1, 2000);
    const ret = summarise(erhverv.filter((r) => r.return_percent), (r) => r.return_percent, 0.5, 25);
    return price
      ? { priceM2: price.value, opexM2: opex?.value ?? null, returnPct: ret ? Math.round(ret.value * 10) / 10 : null, n: price.n }
      : null;
  })();

  // ── commercial rentals (erhverv leje) — kr/m²/år pr. region ─────────────────
  // Stored return_percent holds the portal's own yearly_rent_floor_area_m2
  // (kr/m²/år). Fall back to price/area if the portal figure is missing.
  const rentM2Yearly = (r) => (Number.isFinite(r.return_percent) && r.return_percent > 0 ? r.return_percent : r.price / r.area);
  const rentalByRegion = {};
  const rentalGrouped = {};
  for (const r of udlejning) {
    if (!r.region) continue;
    (rentalGrouped[r.region] ??= []).push(r);
  }
  for (const [region, rows] of Object.entries(rentalGrouped)) {
    const s = summarise(rows, rentM2Yearly, 200, 10000);
    if (s && s.n >= 3) rentalByRegion[region] = s; // suppress super-thin cells
  }
  const rentalNational = summarise(udlejning, rentM2Yearly, 200, 10000);

  const doc = {
    asOf,
    generatedAt: new Date().toISOString(),
    source: "NordInvest markedsdata — egne, løbende indsamlede salgsannoncer",
    totals: { bolig: bolig.length, erhverv: erhverv.length, udlejning: udlejning.length },
    residential: { byRegionType, byRegion, byType, national: residentialNational },
    commercial: { byRegion: commercialByRegion, national: commercialNational },
    commercialRent: { byRegion: rentalByRegion, national: rentalNational },
    regionByZip,
  };

  // ── publish ─────────────────────────────────────────────────────────────────
  const pub = join(HERE, "..", "public", "reference.json");
  const local = join(HERE, "data", "reference.json");
  await mkdir(dirname(local), { recursive: true });
  const json = JSON.stringify(doc, null, 0);
  await writeFile(pub, JSON.stringify(doc, null, 2));
  await writeFile(local, json);
  log(
    `✓ referencedata opdateret (${asOf}): ${Object.keys(byRegionType).length} region×type-celler, ` +
      `${Object.keys(commercialByRegion).length} erhvervsregioner, ` +
      `${Object.keys(rentalByRegion).length} udlejningsregioner, ` +
      `${Object.keys(regionByZip).length} postnumre → ${pub}`,
  );
  return doc;
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  buildReference().then(
    () => process.exit(0),
    (e) => {
      console.error("referencedata FEJL:", e?.message || e);
      process.exit(1);
    },
  );
}
