/*
 * Everything the project page shows, derived from the stored project in one
 * pure function. The same code runs in the browser (live while you edit) and
 * on the server (the verdict on the project list), so the two never disagree.
 */
import { effectiveRentArea } from "@/lib/rent-estimate";
import { EMPTY_PLAN, diffPlans, planArea, roomArea, type Plan } from "./floorplan";
import { brrrr, project as projectYears, verdict, type FinanceInput, type FinanceResult, type ProjectionRow, type Verdict } from "./finance";
import { costLines, normalizeSelection, total, valueAfter, RENT_SHARE, type CostLine, type PriceList, type Selection, type ValueAfter } from "./renovation";
import { rentRules, type RentRuling } from "./rent-rules";
import { median } from "./stats";
import { ppmAtQuantile } from "./valuation";
import { counts, layoutLabel, layoutPremium } from "./architect";
import { anchorPpm } from "./market";
import type { Project } from "./project";

export type RentPlan = {
  ruling: RentRuling;
  /** Rent before any work, market-based where allowed. */
  base: number | null;
  baseSource: string;
  /** Rent after the chosen work. */
  after: { low: number; mid: number; high: number } | null;
  used: number | null;
  usedSource: string;
  workPct: number;
  observationsPpm: number | null;
};

export type Derived = {
  /** The ticked work, mapped onto the rooms of the plan after. */
  selection: Selection;
  area: number | null;
  areaSource: string;
  areaAfter: number | null;
  before: Plan;
  after: Plan;
  planChanged: boolean;
  lines: CostLine[];
  renovation: number;
  value: ValueAfter | null;
  /** kr/m² for a fully renovated home here, and its source. */
  anchor: { ppm: number | null; source: string; kind: "egen" | "annoncer" | null };
  ppmAt: ((q: number) => number) | null;
  arv: number | null;
  rent: RentPlan;
  monthlyCosts: number;
  input: FinanceInput | null;
  result: FinanceResult | null;
  verdict: Verdict | null;
  projection: ProjectionRow[];
  missing: string[];
};

const facts = (p: Project) => ({
  yearBuilt: p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? null,
  units: p.bbr?.unitsInProperty ?? null,
  kind: p.listing.type === "lejlighed" ? ("ejerlejlighed" as const) : p.listing.type === "hus" || p.listing.type === "fritidshus" ? ("hus" as const) : p.listing.type === "raekkehus" ? ("raekkehus" as const) : ("andet" as const),
});

export function homeArea(p: Project): { area: number | null; source: string } {
  if (p.listing.type === "lejlighed" && p.listing.area) return { area: p.listing.area, source: "Salgsopstillingen (BBR-enhedens areal)" };
  if (p.bbr?.area) return { area: p.bbr.area, source: "BBR" };
  if (p.listing.area) return { area: p.listing.area, source: "Salgsopstillingen" };
  return { area: null, source: "Mangler" };
}

export function derive(p: Project, prices: PriceList): Derived {
  const missing: string[] = [];
  const { area, source: areaSource } = homeArea(p);
  if (!area) missing.push("Boligens areal mangler. Tegn plantegningen eller ret arealet.");

  const before = p.plan.before ?? EMPTY_PLAN;
  const after = p.plan.after ?? before;
  const drawnBefore = planArea(before);
  const drawnAfter = planArea(after);
  // The drawing gives the change; the official area stays the base.
  const areaAfter = area && drawnBefore > 0 && drawnAfter > 0 ? Math.round(area * (drawnAfter / drawnBefore) * 10) / 10 : area;
  const d = diffPlans(before, after);
  const planChanged = d.removedWalls.length + d.newWalls.length > 0;

  const selection = normalizeSelection(p.selection, before, after);
  const lines = costLines(before, after, selection, prices, p.conditionReport?.items ?? []);
  for (const w of p.profile?.extraWork ?? []) if (w.cost > 0) lines.push({ key: `egen:${w.id}`, label: w.text, qty: 1, unit: "stk", price: w.cost, amount: w.cost, source: "Jeres egen beskrivelse" });
  const renovation = total(lines);

  const v = p.valuation?.status === "ok" ? p.valuation : null;
  if (!v) missing.push(p.valuation ? "For få sammenlignelige handler til en markedsværdi. Værdien efter renovering kan ikke beregnes." : "Markedsværdien er ikke hentet endnu.");
  const ppmAt = v ? (q: number) => ppmAtQuantile(v, q) : null;
  const kindOf = new Map(before.rooms.map((r) => [r.id, r.kind]));
  const mergedKitchenLiving =
    d.removedWalls.some((w) => { const k = w.rooms.map((id) => kindOf.get(id)); return k.includes("koekken") && (k.includes("stue") || k.includes("alrum")); }) ||
    (after.rooms.some((r) => r.kind === "alrum") && !before.rooms.some((r) => r.kind === "alrum"));
  const anchor = anchorPpm(p.assumptions.renovatedPpm, p.market, ppmAt ? ppmAt(0.5) : null);
  const cb = counts(before), ca = counts(after);
  const layoutPct = before.rooms.length ? layoutPremium(cb, ca, areaAfter ?? area ?? 0) : 0;
  const value = ppmAt && area && areaAfter ? valueAfter(ppmAt, p.condition, area, areaAfter, selection, planChanged, mergedKitchenLiving, v ? ({ høj: 0.06, middel: 0.09, lav: 0.12 } as const)[v.confidence] : 0.12,
    { anchorPpm: anchor.ppm, anchorSource: anchor.source, anchorOwn: anchor.kind === "egen", layoutPct, layoutLabel: layoutLabel(cb, ca), roomShare: drawnAfter > 0 ? Object.fromEntries(after.rooms.map((r) => [r.id, roomArea(r) / drawnAfter])) : undefined }) : null;
  const arv = value ? (p.assumptions.arvCase === "mid" ? value.after.mid : value.after.low) : null;

  // Rent: the rules first, then the level.
  const f = facts(p);
  const improvement = lines.filter((l) => !l.key.startsWith("tilstand:") && l.key !== "affald").reduce((s, l) => s + l.amount, 0);
  const ruling = rentRules({ yearBuilt: f.yearBuilt, unitsInProperty: f.units, kind: f.kind, improvementCost: improvement, area: areaAfter ?? undefined });
  const obsPpm = p.rentObservations.length ? median(p.rentObservations.filter((o) => o.area > 0).map((o) => o.rent / o.area)) : null;
  const rentArea = areaAfter ? effectiveRentArea(areaAfter) : null;
  let base: number | null = null;
  let baseSource = "";
  if (rentArea && obsPpm) { base = Math.round((obsPpm * rentArea) / 100) * 100; baseSource = `Median af ${p.rentObservations.length} lejeannonce${p.rentObservations.length === 1 ? "" : "r"} I selv har fundet (${Math.round(obsPpm)} kr/m²/md.)`; }
  else if (rentArea && p.rent?.ppmMonth) { base = Math.round((p.rent.ppmMonth * rentArea) / 100) * 100; baseSource = `NordInvests gennemsnit for postnummeret (${p.rent.ppmMonth} kr/m²/md.), ikke konkrete lejemål.`; }
  const done = new Set<string>();
  for (const ks of Object.values(selection.rooms)) for (const k of ks) done.add(k);
  for (const [k, n] of Object.entries(selection.home)) if (n) done.add(k);
  if (planChanged && mergedKitchenLiving) done.add("planloesning");
  if (ca.bedrooms > cb.bedrooms) done.add("ekstra_vaerelse");
  const workPct = Array.from(done).reduce((s, k) => s + (RENT_SHARE[k] ?? 0), 0);
  let rentAfter: RentPlan["after"] = null;
  if (ruling.marketAllowed && base) {
    const mid = base * (1 + workPct);
    rentAfter = { low: Math.round((mid * 0.92) / 100) * 100, mid: Math.round(mid / 100) * 100, high: Math.round((mid * 1.06) / 100) * 100 };
  } else if (ruling.plannedPpmYear && areaAfter) {
    const s = ruling.improvementSurcharge ?? 0;
    const m = (x: number) => Math.round(((x * areaAfter) / 12 + s) / 100) * 100;
    rentAfter = { low: m(ruling.plannedPpmYear.low), mid: m((ruling.plannedPpmYear.low + ruling.plannedPpmYear.high) / 2), high: m(ruling.plannedPpmYear.high) };
  }
  let used: number | null = null;
  let usedSource = "";
  const units = (p.profile?.units ?? []).filter((u) => (u.rentAfter ?? u.rentNow ?? 0) > 0);
  if (p.assumptions.rentOverride) { used = p.assumptions.rentOverride; usedSource = p.assumptions.rentOverrideSource ?? "Jeres egen leje"; }
  else if (units.length) {
    used = Math.round(units.reduce((s, u) => s + (u.rentAfter ?? u.rentNow ?? 0), 0));
    usedSource = `Summen af ${units.length} lejemål (${units.some((u) => u.rentAfter) ? "lejen efter renovering, hvor I har sat den" : "nuværende leje"})`;
  }
  else if (rentAfter) {
    // Conservative: the low end where the rent is regulated or only estimated; the middle when you have your own rental ads.
    used = ruling.marketAllowed && obsPpm ? rentAfter.mid : rentAfter.low;
    usedSource = ruling.marketAllowed ? (obsPpm ? "Midten af intervallet (jeres lejeannoncer)" : "Den lave ende, fordi lejen ikke er bekræftet af lejeannoncer") : "Den lave ende af den regulerede leje";
  }
  if (!used) missing.push("Lejen mangler. Tilføj lejeannoncer for lignende boliger eller skriv jeres egen leje.");

  const monthlyCosts = p.assumptions.costs.reduce((s, c) => s + (Number(c.amount) || 0), 0) + (p.profile?.extraCosts ?? []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const a = p.assumptions;
  // Calculated at the price the member expects to pay, when they have set one.
  const price = a.offerPrice && a.offerPrice > 0 ? a.offerPrice : p.listing.price;
  if (!price) missing.push("Udbudsprisen mangler.");
  const input: FinanceInput | null = price && arv && used ? {
    price, renovation, contingencyPct: a.contingencyPct, arv, rent: used, monthlyCosts, vacancyPct: a.vacancyPct, equity: a.equity,
    buyLtvPct: a.buyLtvPct, buyRatePct: a.buyRatePct, refiLtvPct: a.refiLtvPct, refiRatePct: a.refiRatePct, bidragPct: a.bidragPct,
    loanYears: a.loanYears, interestOnlyYears: a.interestOnlyYears, renovationMonths: a.renovationMonths, refiFeePct: a.refiFeePct,
  } : null;
  const result = input ? brrrr(input) : null;
  const vd = input ? verdict(input) : null;
  const projection = input && result ? projectYears({
    value: input.arv, rent: input.rent, monthlyCosts, vacancyPct: a.vacancyPct, loan: result.refi.loan, ratePct: a.refiRatePct, bidragPct: a.bidragPct,
    loanYears: a.loanYears, interestOnlyYears: a.interestOnlyYears, cashLeft: result.cashLeft, inflationPct: a.inflationPct, appreciationPct: a.appreciationPct, rentGrowthPct: a.rentGrowthPct,
  }) : [];

  return {
    area, areaSource, areaAfter, before, after, selection, planChanged, lines, renovation, value, anchor, ppmAt, arv,
    rent: { ruling, base, baseSource, after: rentAfter, used, usedSource, workPct, observationsPpm: obsPpm },
    monthlyCosts, input, result, verdict: vd, projection, missing,
  };
}
