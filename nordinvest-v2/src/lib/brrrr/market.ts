/*
 * Renovated, ordinary and run-down homes for sale in the same postnummer, sorted by
 * what each listing's own text says (the classifier from the flip module). Boligsiden's
 * search is free and cached by Next for six hours, so this costs no AI and no database.
 *
 * Asking prices are higher than sales prices, so the listings are used as a ratio:
 * renovated kr/m² ÷ all listings' kr/m² = the renovation premium here. That premium,
 * times the median kr/m² from real sales, is the anchor for "fully renovated".
 */
import type { FlipComp, FlipMarket } from "@/lib/flip/market";
import type { HomeType } from "./valuation";

export type MarketComp = Pick<FlipComp, "address" | "city" | "price" | "area" | "perM2" | "yearBuilt" | "evidence" | "url" | "image">;
export type MarketGroup = { n: number; median: number | null; examples: MarketComp[] };
export type MarketSnapshot = {
  fetchedAt: string;
  zip: string;
  sample: number;
  medianAll: number | null;
  renovated: MarketGroup & { q1: number | null; q3: number | null };
  standard: MarketGroup;
  needsWork: MarketGroup;
  /** Renovated median ÷ all listings median, when there are enough renovated listings. */
  premium: number | null;
};

export const FLIP_TYPE: Partial<Record<HomeType, string>> = { lejlighed: "condo", hus: "villa", raekkehus: "terraced", fritidshus: "villa" };

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Three examples per group: the ones closest in size to this home. */
export function snapshot(m: Extract<FlipMarket, { ok: true }>, area: number, now = new Date()): MarketSnapshot {
  const pick = (c: FlipComp): MarketComp => ({ address: c.address, city: c.city, price: c.price, area: c.area, perM2: c.perM2, yearBuilt: c.yearBuilt, evidence: c.evidence, url: c.url, image: c.image });
  const group = (k: FlipComp["condition"]): MarketGroup => {
    const cs = m.comps.filter((c) => c.condition === k);
    return { n: cs.length, median: median(cs.map((c) => c.perM2)), examples: [...cs].sort((a, b) => Math.abs(a.area - area) - Math.abs(b.area - area)).slice(0, 3).map(pick) };
  };
  const all = median(m.comps.map((c) => c.perM2));
  const renovated = { ...group("renovated"), q1: m.q1Renovated, q3: m.q3Renovated };
  // Fewer than 3 renovated listings, or a "premium" under 0 % or over 60 %: not a signal to build on.
  const raw = renovated.n >= 3 && renovated.median && all ? renovated.median / all : null;
  const premium = raw && raw >= 1 && raw <= 1.6 ? Math.round(raw * 1000) / 1000 : null;
  return { fetchedAt: now.toISOString(), zip: m.zip, sample: m.sample, medianAll: all, renovated, standard: group("standard"), needsWork: group("needs_work"), premium };
}

/** The kr/m² a fully renovated home of this kind sells for here, and where the number comes from. */
export function anchorPpm(own: number | null | undefined, market: MarketSnapshot | null | undefined, salesMidPpm: number | null): { ppm: number | null; source: string; kind: "egen" | "annoncer" | null } {
  if (own && own > 0) return { ppm: own, source: "jeres eget tal", kind: "egen" };
  if (market?.premium && salesMidPpm) {
    return { ppm: Math.round(salesMidPpm * market.premium), source: `handlernes median × ${Math.round((market.premium - 1) * 100)} % præmie for ${market.renovated.n} renoverede boliger til salg i ${market.zip}`, kind: "annoncer" };
  }
  return { ppm: null, source: "", kind: null };
}
