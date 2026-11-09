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
const MIN_SALES = 3;
const TARGET_SALES = 12;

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
  const base = sales.filter((s) =>
    s.type === subject.type &&
    !(s.resoldWithinMonths != null && s.resoldWithinMonths < QUICK) &&
    s.price >= 100_000 &&
    s.area > 10 &&
    s.price / s.area >= 2_000 && s.price / s.area <= 200_000 &&
    (!self || norm(s.address) !== self),
  );

  let pick: CompUsed[] = [];
  let step = STEPS[0];
  for (const st of STEPS) {
    step = st;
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
      const dW = Math.exp(-(distanceKm ?? 1) / 0.8);
      const tW = Math.exp(-months / 24);
      const aW = Math.exp(-Math.abs(Math.log(ratio)) / 0.3);
      const yW = subject.yearBuilt && s.yearBuilt ? Math.exp(-Math.abs(subject.yearBuilt - s.yearBuilt) / 40) : 0.85;
      pick.push({ ...s, distanceKm, monthsAgo: months, timeFactor: tf ?? 1, sizeFactor, rawPpm, adjPpm, weight: dW * tW * aW * yW });
    }
    if (pick.length >= TARGET_SALES) break;
  }

  if (quick) method.push(`${quick} ${quick === 1 ? "handel" : "handler"} udeladt, fordi boligen kom til salg igen under ${QUICK} måneder efter (typisk projektkøb eller tvangssalg).`);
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
  if (excludedOutliers) method.push(`${excludedOutliers} ${excludedOutliers === 1 ? "handel" : "handler"} udeladt som ekstreme (mere end 3 robuste spredninger fra midten).`);

  if (pick.length < MIN_SALES) {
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
  const dispersion0 = (hi - lo) / mid;

  // The home's own earlier sale, brought forward with the index, is the single
  // best predictor of its price. It is blended in like a number of extra sales
  // that shrinks with its age; a sale more than 10 years old is not used.
  let anchor: { date: string; price: number; factor: number; estimate: number; weightAsSales: number } | null = null;
  const priors = (subject.priorSales ?? [])
    .filter((p) => p.price > 100_000 && p.date < today.toISOString().slice(0, 10))
    .map((p) => ({ ...p, years: monthsBetween(p.date, today) / 12 }))
    .filter((p) => p.years >= 1.5 && p.years <= 10)
    .sort((a, b) => a.years - b.years);
  let midAdj = mid, loAdj = lo, hiAdj = hi;
  if (priors.length) {
    const p = priors[0];
    const tf = timeFactor(p.date, index, today);
    if (tf != null) {
      const sizeRatio = p.area && p.area > 10 ? subject.area / p.area : 1;
      const est = p.price * tf * sizeRatio;
      const k = 8 * Math.exp(-p.years / 6);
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
  reasons.push(`Spændet er ${Math.round(dispersion * 100)} % af midten.`);
  if (dispersion0 > dispersion + 0.05) reasons.push("Boligens egen tidligere handel snævrer spændet ind.");
  if (medDist != null) reasons.push(`Halvdelen af handlerne ligger inden for ${medDist.toFixed(1).replace(".", ",")} km.`);
  if (!indexOk) reasons.push("Prisindekset fra Danmarks Statistik kunne ikke hentes, så ældre handler er ikke fremskrevet.");
  if (pick.some((c) => c.areaSource === "bolig")) reasons.push("For nogle handler er arealet boligens nuværende areal, ikke arealet på handelstidspunktet.");

  let confidence: Confidence = "lav";
  if (nEff >= 10 && dispersion <= 0.45 && indexOk && (medDist ?? 99) <= 2) confidence = "høj";
  else if (nEff >= 5 && dispersion <= 0.7) confidence = "middel";

  method.push(`Hver pris er fremskrevet til vurderingsdagens kvartal med ${index?.label ?? "et prisindeks"} og omregnet til kr/m².`);
  method.push(`Størrelseskorrektion: kr/m² antages at falde med arealet i potens ${SIZE_BETA.toString().replace(".", ",")} (mindre boliger koster mere pr. m²). Det er en antagelse.`);
  method.push("Vægtning efter afstand, alder på handlen, størrelse og byggeår. Værdien er den vægtede median.");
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

/** The comparable kr/m² at quantile q (0..1), from a finished valuation. Used to price condition and renovation. */
export function ppmAtQuantile(v: Extract<Valuation, { status: "ok" }>, q: number): number {
  const items = v.comps.map((c) => ({ v: c.adjPpm, w: c.weight }));
  const shift = v.anchor ? v.ppm.mid / wQuantile(items, 0.5) : 1;
  return wQuantile(items, Math.min(0.97, Math.max(0.03, q))) * shift;
}
