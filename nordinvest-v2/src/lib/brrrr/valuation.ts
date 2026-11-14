/*
 * Market value from comparable sales (handelspriser), never from asking prices
 * or a kommune average. Pure: the caller supplies the sales and the price index,
 * so every step can be tested and every number traced back to a sale.
 *
 * Method, in order:
 *   1. Keep ordinary sales of the same kind of home, of similar size, close by and
 *      recent. Widen radius and period step by step until there are enough.
 *   2. Bring every sale price to today's level with Danmarks Statistik's price
 *      index for the region and type (EJ56, per quarter).
 *   3. Convert to kr/m² and correct for size: small homes sell for more per m².
 *   4. Weight each sale by how close, how recent and how similar it is.
 *   5. Value = weighted median kr/m² × the home's m². The range is the weighted
 *      10–90 % band (5–95 % when the sample is thin), i.e. where 8 of 10 similar homes sold.
 *   6. Confidence from how many sales carry the result, how much they disagree,
 *      and how far away they are. Under 3 usable sales: no value at all.
 *
 * Calibrated against 2.000 real sales (scripts/backtest-valuation.ts, docs/valuation-backtest.md).
 * Every constant marked "backtest" below was chosen on the tune half and confirmed on the test half.
 */

import { clamp, effectiveN, haversineKm, mad, median, roundKr, wQuantile } from "./stats";

export type HomeType = "lejlighed" | "hus" | "raekkehus" | "fritidshus" | "andet";

export type Sale = {
  id: string;
  source: "boligsiden" | "ejf";
  address: string;
  zip: string;
  /** Date of the purchase agreement / registration, YYYY-MM-DD. */
  date: string;
  price: number;
  area: number;
  /** Where the m² came from: the sale itself, or the home's current BBR/listing area. */
  areaSource: "handel" | "bolig";
  type: HomeType;
  yearBuilt?: number | null;
  lat?: number | null;
  lon?: number | null;
  url?: string | null;
  /** Months from this sale until the home was put up for sale again (Boligsiden only). */
  resoldWithinMonths?: number | null;
};

export type Subject = {
  area: number;
  type: HomeType;
  zip: string;
  yearBuilt?: number | null;
  lat?: number | null;
  lon?: number | null;
  /** Excluded from its own comparables (the home itself, earlier sales of it). */
  address?: string;
  /** The home's own earlier sales: brought forward with the index, they anchor the value. */
  priorSales?: { date: string; price: number; area?: number | null }[];
};

/** Quarterly price index, key "2024K3" → value. */
export type PriceIndex = { label: string; series: Record<string, number> };

export type CompUsed = Sale & {
  distanceKm: number | null;
  monthsAgo: number;
  timeFactor: number;
  sizeFactor: number;
  rawPpm: number;
  adjPpm: number;
  weight: number;
};

export type Confidence = "høj" | "middel" | "lav";

export type Valuation =
  | {
      status: "ok";
      value: { low: number; mid: number; high: number };
      ppm: { low: number; mid: number; high: number };
      confidence: Confidence;
      reasons: string[];
      nUsed: number;
      nEffective: number;
      radiusKm: number;
      yearsBack: number;
      dispersion: number;
      comps: CompUsed[];
      method: string[];
      indexLabel: string | null;
      excludedOutliers: number;
      anchor: { date: string; price: number; factor: number; estimate: number; weightAsSales: number } | null;
    }
  | {
      status: "insufficient";
      reasons: string[];
      nFound: number;
      radiusKm: number;
      yearsBack: number;
      method: string[];
    };

/** Size elasticity: kr/m² ∝ area^-SIZE_BETA. A documented assumption, not a fitted constant. */
export const SIZE_BETA = 0.2;
const STEPS: { radiusKm: number; yearsBack: number }[] = [
  { radiusKm: 1.5, yearsBack: 3 },
  { radiusKm: 3, yearsBack: 4 },
  { radiusKm: 6, yearsBack: 5 },
];
/**
 * Thin markets (rural areas): only when the steps above leave fewer than RURAL_NEED sales.
 * Farther and older sales, brought forward with the index and weighted by distance on a scale that
 * fits the radius. The value is marked "lav" and the band is never under ±20 %.
 */
const RURAL_STEPS: { radiusKm: number; yearsBack: number }[] = [
  { radiusKm: 12, yearsBack: 7 },
  { radiusKm: 25, yearsBack: 10 },
];
const RURAL_NEED = 5;
const RURAL_BAND_MIN_HALF = 0.2;
const MIN_SALES = 3;
const TARGET_SALES = 12;
/** Backtest: sales in buildings of the same age predict best, so the weight halves for every ~10 years' difference (was ~28). */
const YEAR_SCALE = 15;
/** Backtest: the home's own earlier sale beats the neighbours' (flats: 8 % median error alone against 13 %), so it counts as more sales than before (was 8) and up to 15 years back (was 10). */
const ANCHOR_SALES: Record<"flat" | "other", number> = { flat: 30, other: 16 };
const ANCHOR_MAX_YEARS = 15;
/** Backtest: the raw 10–90 % band held only 7 of 10 actual prices, so it is stretched (in log terms) until it holds 8 of 10. */
const BAND_STRETCH: Record<"flat" | "other", number> = { flat: 1.15, other: 1.45 };
/** Backtest: bands under ±12 % held only half of the actual prices; no home is known more precisely than that from neighbours' sales. */
const BAND_MIN_HALF = 0.12;

/** A sale dated in or before the year the house was built is a sale of the plot or of a project, not of the home. */
const beforeBuilt = (date: string, yearBuilt?: number | null) => !!yearBuilt && Number(date.slice(0, 4)) <= yearBuilt;

export const quarterKey = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return `${y}K${Math.floor((m - 1) / 3) + 1}`;
};

function latestQuarter(series: Record<string, number>): string | null {
  const keys = Object.keys(series).filter((k) => /^\d{4}K[1-4]$/.test(k)).sort();
  return keys.length ? keys[keys.length - 1] : null;
}

/** Factor that brings a price from the sale's quarter to the valuation date's quarter (or the latest published one). */
export function timeFactor(date: string, index?: PriceIndex | null, asOf?: Date): number | null {
  if (!index) return null;
  const latest = latestQuarter(index.series);
  if (!latest) return null;
  const target = asOf ? quarterKey(asOf.toISOString().slice(0, 10)) : latest;
  const last = target < latest ? target : latest;
  const q = quarterKey(date);
  if (q >= last) return 1;
  const from = index.series[q];
  const to = index.series[last];
  if (!from || !to) return null;
  return to / from;
}

const monthsBetween = (a: string, b: Date) => {
  const d = new Date(`${a}T00:00:00Z`);
  return (b.getTime() - d.getTime()) / (1000 * 60 * 60 * 24 * 30.44);
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9æøå]/g, "");

export function valueFromSales(subject: Subject, sales: Sale[], index: PriceIndex | null, today = new Date(), centroid?: (zip: string) => { lat: number; lon: number } | null): Valuation {
  const method: string[] = [];
  if (!(subject.area > 10)) {
    return { status: "insufficient", reasons: ["Boligens areal mangler, så der kan ikke regnes kr/m²."], nFound: 0, radiusKm: 0, yearsBack: 0, method };
  }
  const subjPos = subject.lat != null && subject.lon != null ? { lat: subject.lat, lon: subject.lon } : centroid?.(subject.zip) ?? null;
  const self = subject.address ? norm(subject.address) : null;

  // A sale followed by a new listing within 18 months is almost always a purchase
  // for renovation or a forced sale: not a market price for a home as it stands.
  const QUICK = 18;
  const quick = sales.filter((s) => s.type === subject.type && s.resoldWithinMonths != null && s.resoldWithinMonths < QUICK).length;
  const plots = sales.filter((s) => s.type === subject.type && beforeBuilt(s.date, s.yearBuilt)).length;
  const base = sales.filter((s) =>
    s.type === subject.type &&
    !(s.resoldWithinMonths != null && s.resoldWithinMonths < QUICK) &&
    !beforeBuilt(s.date, s.yearBuilt) &&
    s.price >= 100_000 &&
    s.area > 10 &&
    s.price / s.area >= 2_000 && s.price / s.area <= 200_000 &&
    (!self || norm(s.address) !== self),
  );

  let pick: CompUsed[] = [];
  let step = STEPS[0];
  for (const st of [...STEPS, ...RURAL_STEPS]) {
    if (st.radiusKm > 6 && pick.length >= RURAL_NEED) break;
    step = st;
    const dScale = st.radiusKm > 6 ? st.radiusKm / 4 : 0.8;
    pick = [];
    for (const s of base) {
      const ratio = s.area / subject.area;
      if (ratio < 0.6 || ratio > 1.6) continue;
      const months = monthsBetween(s.date, today);
      if (months < 0 || months > st.yearsBack * 12) continue;
      const pos = s.lat != null && s.lon != null ? { lat: s.lat, lon: s.lon } : centroid?.(s.zip) ?? null;
      const distanceKm = subjPos && pos ? haversineKm(subjPos, pos) : s.zip === subject.zip ? null : Infinity;
      if (distanceKm != null && distanceKm > st.radiusKm) continue;
      const tf = timeFactor(s.date, index, today);
      const sizeFactor = Math.pow(ratio, SIZE_BETA);
      const rawPpm = s.price / s.area;
      const adjPpm = rawPpm * (tf ?? 1) * sizeFactor;
      const dW = Math.exp(-(distanceKm ?? 1) / dScale);
      const tW = Math.exp(-months / 24);
      const aW = Math.exp(-Math.abs(Math.log(ratio)) / 0.3);
      const yW = subject.yearBuilt && s.yearBuilt ? Math.exp(-Math.abs(subject.yearBuilt - s.yearBuilt) / YEAR_SCALE) : 0.85;
      pick.push({ ...s, distanceKm, monthsAgo: months, timeFactor: tf ?? 1, sizeFactor, rawPpm, adjPpm, weight: dW * tW * aW * yW });
    }
    if (pick.length >= TARGET_SALES) break;
  }
  const rural = step.radiusKm > 6;

  if (quick) method.push(`${quick} ${quick === 1 ? "handel" : "handler"} udeladt, fordi boligen kom til salg igen under ${QUICK} måneder efter (typisk projektkøb eller tvangssalg).`);
  if (plots) method.push(`${plots} ${plots === 1 ? "handel" : "handler"} udeladt, fordi ${plots === 1 ? "den" : "de"} ligger før eller i husets byggeår (salg af grund eller projekt, ikke af boligen).`);
  method.push(`Handler af samme boligtype inden for ${step.radiusKm.toString().replace(".", ",")} km og ${step.yearsBack} år, 60–160 % af boligens areal.`);

  // Robust outlier cut on log kr/m².
  let excludedOutliers = 0;
  if (pick.length >= 5) {
    const logs = pick.map((c) => Math.log(c.adjPpm));
    const m = median(logs);
    const s = mad(logs);
    if (s > 0) {
      const kept = pick.filter((c) => Math.abs(Math.log(c.adjPpm) - m) <= 3 * s);
      excludedOutliers = pick.length - kept.length;
      pick = kept;
    }
  }
  if (excludedOutliers) method.push(`${excludedOutliers} ${excludedOutliers === 1 ? "handel" : "handler"} udeladt som ekstreme (langt fra de øvrige priser).`);

  if (pick.length < MIN_SALES) {
    const own = ownSaleOnly(subject, index, today, method);
    if (own) return own;
    return {
      status: "insufficient",
      reasons: [`Kun ${pick.length} brugbar${pick.length === 1 ? "" : "e"} ${pick.length === 1 ? "handel" : "handler"} inden for ${step.radiusKm.toString().replace(".", ",")} km og ${step.yearsBack} år. Der skal mindst ${MIN_SALES} til et tal; ellers ville det være et gæt.`],
      nFound: pick.length,
      radiusKm: step.radiusKm,
      yearsBack: step.yearsBack,
      method,
    };
  }

  const items = pick.map((c) => ({ v: c.adjPpm, w: c.weight }));
  const nEff = effectiveN(pick.map((c) => c.weight));
  // Houses vary far more than flats (plot, condition, extensions), so their band is wider. Calibrated on the backtest.
  const thin = nEff < 5 || subject.type !== "lejlighed";
  const mid = wQuantile(items, 0.5);
  // An 80 % band: 8 of 10 comparable homes sold inside it (wider still when the sample is thin).
  let lo = wQuantile(items, thin ? 0.05 : 0.1);
  let hi = wQuantile(items, thin ? 0.95 : 0.9);
  // Never narrower than the statistical uncertainty of the middle itself.
  const se = (mad(pick.map((c) => c.adjPpm)) || mid * 0.1) / Math.sqrt(Math.max(1, nEff));
  lo = Math.min(lo, mid - se);
  hi = Math.max(hi, mid + se);
  // Stretched and floored so that 8 of 10 actual sale prices fall inside (see the backtest).
  const stretch = BAND_STRETCH[subject.type === "lejlighed" ? "flat" : "other"];
  lo = Math.min(mid * Math.pow(lo / mid, stretch), mid * (1 - BAND_MIN_HALF));
  hi = Math.max(mid * Math.pow(hi / mid, stretch), mid * (1 + BAND_MIN_HALF));
  if (rural) { lo = Math.min(lo, mid * (1 - RURAL_BAND_MIN_HALF)); hi = Math.max(hi, mid * (1 + RURAL_BAND_MIN_HALF)); }
  const dispersion0 = (hi - lo) / mid;

  // The home's own earlier sale, brought forward with the index, is the single
  // best predictor of its price. It is blended in like a number of extra sales
  // that shrinks with its age; a sale more than 15 years old, or from before the
  // house was built (the plot), is not used.
  let anchor: { date: string; price: number; factor: number; estimate: number; weightAsSales: number } | null = null;
  const priors = (subject.priorSales ?? [])
    .filter((p) => p.price > 100_000 && p.date < today.toISOString().slice(0, 10) && !beforeBuilt(p.date, subject.yearBuilt))
    .map((p) => ({ ...p, years: monthsBetween(p.date, today) / 12 }))
    .filter((p) => p.years >= 1.5 && p.years <= ANCHOR_MAX_YEARS)
    .sort((a, b) => a.years - b.years);
  let midAdj = mid, loAdj = lo, hiAdj = hi;
  if (priors.length) {
    const p = priors[0];
    const tf = timeFactor(p.date, index, today);
    if (tf != null) {
      const sizeRatio = p.area && p.area > 10 ? subject.area / p.area : 1;
      const est = p.price * tf * sizeRatio;
      const k = ANCHOR_SALES[subject.type === "lejlighed" ? "flat" : "other"] * Math.exp(-p.years / 6);
      const blended = Math.exp((nEff * Math.log(mid * subject.area) + k * Math.log(est)) / (nEff + k)) / subject.area;
      const shift = blended / mid;
      midAdj = blended; loAdj = lo * shift; hiAdj = hi * shift;
      const estPpm = est / subject.area;
      if (Math.abs(estPpm / mid - 1) > 0.25) { loAdj = Math.min(loAdj, estPpm, mid); hiAdj = Math.max(hiAdj, estPpm, mid); }
      anchor = { date: p.date, price: p.price, factor: tf, estimate: roundKr(est), weightAsSales: Math.round(k * 10) / 10 };
      method.push(`Boligens egen handel ${p.date} (${Math.round(p.price).toLocaleString("da-DK")} kr) er fremskrevet med indekset og vægtet som ${anchor.weightAsSales.toString().replace(".", ",")} handler.`);
    }
  }
  const dispersion = (hiAdj - loAdj) / midAdj;

  const indexOk = !!index && pick.some((c) => timeFactor(c.date, index, today) != null);
  const dists = pick.map((c) => c.distanceKm).filter((d): d is number => d != null && Number.isFinite(d));
  const medDist = dists.length ? median(dists) : null;
  const reasons: string[] = [];
  reasons.push(`${pick.length} handler indgår, svarende til ${nEff.toFixed(1).replace(".", ",")} fuldt sammenlignelige efter vægtning.`);
  reasons.push(`Intervallet er ${Math.round(dispersion * 100)} % af midten.`);
  if (dispersion0 > dispersion + 0.05) reasons.push("Boligens eget tidligere salg gør intervallet smallere.");
  if (medDist != null) reasons.push(`Halvdelen af handlerne ligger inden for ${medDist.toFixed(1).replace(".", ",")} km.`);
  if (!indexOk) reasons.push("Prisindekset fra Danmarks Statistik kunne ikke hentes, så ældre handler er ikke fremskrevet.");
  if (pick.some((c) => c.areaSource === "bolig")) reasons.push("For nogle handler er arealet boligens nuværende areal, ikke arealet på handelstidspunktet.");

  // Backtest: what separates good values from poor ones is the home's own earlier sale and the width of the
  // interval, not the number of sales. Measured median error: "høj" about 8 %, "middel" about 13 %, "lav" about 23 %.
  // Houses never reach "høj": plot, condition and extensions are not in the sales data.
  let confidence: Confidence = "lav";
  if (subject.type !== "hus" && anchor && dispersion <= 0.6 && indexOk) confidence = "høj";
  else if (nEff >= 3 && dispersion <= 0.8) confidence = "middel";
  if (confidence !== "høj" && !anchor) reasons.push("Boligen har ingen egen tidligere handel inden for 15 år at støtte sig til; værdien bygger alene på andre boligers handler.");
  if (rural) {
    confidence = "lav";
    reasons.unshift(`Få handler i nærområdet, så der er brugt handler op til ${step.radiusKm} km væk og ${step.yearsBack} år tilbage, fremskrevet med prisindekset. Brug værdien som et pejlemærke, og tjek de nærmeste handler i listen.`);
  }
  if (subject.type === "hus") reasons.push("Huse varierer mere end lejligheder (grund, stand, tilbygninger), så sikkerheden kan højst blive middel.");

  method.push(`Hver pris er fremskrevet til vurderingsdagens kvartal med ${index?.label ?? "et prisindeks"} og omregnet til kr/m².`);
  method.push(`Størrelseskorrektion: kr/m² antages at falde med arealet i potens ${SIZE_BETA.toString().replace(".", ",")} (mindre boliger koster mere pr. m²). Det er en antagelse.`);
  method.push("Vægtning efter afstand, alder på handlen, størrelse og byggeår. Værdien er den vægtede median.");
  method.push("Intervallet er kalibreret mod faktiske salgspriser, så omkring 8 af 10 solgte boliger ligger inden for det.");
  method.push("Handelspriserne dækker boliger i alle stande, så værdien gælder en bolig i almindelig stand for området.");

  return {
    status: "ok",
    value: { low: roundKr(loAdj * subject.area), mid: roundKr(midAdj * subject.area), high: roundKr(hiAdj * subject.area) },
    ppm: { low: Math.round(loAdj), mid: Math.round(midAdj), high: Math.round(hiAdj) },
    anchor,
    confidence,
    reasons,
    nUsed: pick.length,
    nEffective: Math.round(nEff * 10) / 10,
    radiusKm: step.radiusKm,
    yearsBack: step.yearsBack,
    dispersion: clamp(dispersion, 0, 9),
    comps: pick.sort((a, b) => b.weight - a.weight),
    method,
    indexLabel: index?.label ?? null,
    excludedOutliers,
  };
}

/**
 * Last resort when no comparable sales exist at all: the home's own earlier sale (up to 25 years old),
 * brought forward with the index. Wide band, confidence "lav", and it says so.
 */
function ownSaleOnly(subject: Subject, index: PriceIndex | null, today: Date, method: string[]): Valuation | null {
  const p = (subject.priorSales ?? [])
    .filter((x) => x.price > 100_000 && x.date < today.toISOString().slice(0, 10) && !beforeBuilt(x.date, subject.yearBuilt))
    .map((x) => ({ ...x, years: monthsBetween(x.date, today) / 12 }))
    .filter((x) => x.years >= 0.5 && x.years <= 25)
    .sort((a, b) => a.years - b.years)[0];
  if (!p) return null;
  const tf = timeFactor(p.date, index, today);
  if (tf == null) return null;
  const sizeRatio = p.area && p.area > 10 ? subject.area / p.area : 1;
  const est = p.price * tf * sizeRatio;
  const half = Math.min(0.4, 0.2 + p.years * 0.01);
  const ppm = est / subject.area;
  return {
    status: "ok",
    value: { low: roundKr(est * (1 - half)), mid: roundKr(est), high: roundKr(est * (1 + half)) },
    ppm: { low: Math.round(ppm * (1 - half)), mid: Math.round(ppm), high: Math.round(ppm * (1 + half)) },
    anchor: { date: p.date, price: p.price, factor: tf, estimate: roundKr(est), weightAsSales: 0 },
    confidence: "lav",
    reasons: [`Ingen sammenlignelige handler inden for 25 km og 10 år. Værdien bygger alene på boligens egen handel ${p.date} (${Math.round(p.price).toLocaleString("da-DK")} kr), fremskrevet med prisindekset. Stand og ændringer siden da er ikke med.`],
    nUsed: 0, nEffective: 0, radiusKm: 25, yearsBack: 10, dispersion: 2 * half, comps: [],
    method: [...method, `Boligens egen handel er fremskrevet med ${index?.label ?? "prisindekset"} (faktor ${tf.toFixed(2).replace(".", ",")}). Intervallet er ±${Math.round(half * 100)} %.`],
    indexLabel: index?.label ?? null,
    excludedOutliers: 0,
  };
}

/** The comparable kr/m² at quantile q (0..1), from a finished valuation. Used to price condition and renovation. */
export function ppmAtQuantile(v: Extract<Valuation, { status: "ok" }>, q: number): number {
  // Few sales: their quantiles are lumpy (one heavy sale can be both the 30 % and the 85 % point).
  // Use the calibrated interval instead, read as the 10 %, 50 % and 90 % points on a log scale.
  if (v.comps.length < 6 || v.nEffective < 8) {
    const z = (Math.min(0.97, Math.max(0.03, q)) - 0.5) / 0.4;
    // The interval is also location noise, so condition never moves the price more than ±25 % at the 10/90 points.
    const ratio = Math.min(1.25, Math.max(0.75, (z >= 0 ? v.ppm.high : v.ppm.low) / v.ppm.mid));
    return v.ppm.mid * Math.pow(ratio, Math.abs(z));
  }
  const items = v.comps.map((c) => ({ v: c.adjPpm, w: c.weight }));
  const shift = v.anchor ? v.ppm.mid / wQuantile(items, 0.5) : 1;
  return wQuantile(items, Math.min(0.97, Math.max(0.03, q))) * shift;
}

/**
 * The very last resort, when there is no comparable sale and no earlier sale of the home itself:
 * the general kr/m² of the town and its surroundings. Wide band (±25 %), confidence "lav", and it says so.
 */
export function valueFromAverage(area: number, avg: { ppm: number; n: number; kind: "handler" | "udbud" }, town: string): Valuation {
  const half = avg.kind === "handler" ? 0.25 : 0.3;
  const mid = avg.ppm * area;
  const what = avg.kind === "handler" ? `${avg.n} tinglyste handler fra de seneste 6 år` : `${avg.n} boliger til salg nu (udbudspris minus 5 % i forhandling)`;
  return {
    status: "ok",
    value: { low: roundKr(mid * (1 - half)), mid: roundKr(mid), high: roundKr(mid * (1 + half)) },
    ppm: { low: Math.round(avg.ppm * (1 - half)), mid: avg.ppm, high: Math.round(avg.ppm * (1 + half)) },
    anchor: null,
    confidence: "lav",
    reasons: [`Der er ingen sammenlignelige handler med samme boligtype. Værdien er gennemsnittet for ${town} og omegn inden for 25 km: ${avg.ppm.toLocaleString("da-DK")} kr/m² ud fra ${what}, alle boligtyper. Brug den som et groft pejlemærke, og ret den, hvis I kender området bedre.`],
    nUsed: 0, nEffective: 0, radiusKm: 25, yearsBack: 6, dispersion: 2 * half, comps: [],
    method: [`Ingen sammenlignelige handler med samme type og størrelse inden for 25 km og 10 år.`, `Gennemsnitlig kr/m² for ${town} og omegn (${what}) × boligens areal. Intervallet er ±${Math.round(half * 100)} %.`],
    indexLabel: null,
    excludedOutliers: 0,
  };
}
