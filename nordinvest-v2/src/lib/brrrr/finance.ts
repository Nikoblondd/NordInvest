/*
 * The BRRRR money: buy, renovate, refinance, rent. Pure functions only, so the
 * page, the tests and the conclusion all use the same arithmetic.
 *
 * Every result carries the lines it was built from (label, amount, source), so
 * the page can show where each number comes from.
 */

import { purchaseCosts } from "@/lib/dk-fees";

export type Line = { label: string; amount: number; note?: string };

export type FinanceInput = {
  price: number;
  /** Total renovation incl. moms, from the plan. */
  renovation: number;
  /** Buffer on top of the renovation for the unexpected, %. */
  contingencyPct: number;
  /** Value after renovation (ARV), the middle of the range. */
  arv: number;
  /** Monthly rent you can legally charge. */
  rent: number;
  /** Monthly costs while renting: ejerudgift/fællesudgifter, forsikring, grundskyld, vedligehold, admin. */
  monthlyCosts: number;
  vacancyPct: number;
  /** Your own money available. */
  equity: number;
  /** Purchase financing. */
  buyLtvPct: number;
  buyRatePct: number;
  /** Refinance. */
  refiLtvPct: number;
  refiRatePct: number;
  /** Contribution (bidrag), % a year of the loan. Shown separately from interest. */
  bidragPct: number;
  loanYears: number;
  /** Interest-only years on the refinanced loan (afdragsfrihed). */
  interestOnlyYears: number;
  /** Months from purchase to rented out. */
  renovationMonths: number;
  /** Price and other one-off costs of the new loan: kurtage, kursskæring, lånesagsgebyr, %. */
  refiFeePct: number;
};

export const annuity = (principal: number, ratePct: number, years: number) => {
  if (principal <= 0) return 0;
  const r = ratePct / 100 / 12;
  const n = years * 12;
  return r === 0 ? principal / n : (principal * r) / (1 - Math.pow(1 + r, -n));
};

/** Outstanding balance of an annuity loan after `months` payments. */
export function balanceAfter(principal: number, ratePct: number, years: number, months: number): number {
  const r = ratePct / 100 / 12;
  const pmt = annuity(principal, ratePct, years);
  if (r === 0) return Math.max(0, principal - pmt * months);
  return Math.max(0, principal * Math.pow(1 + r, months) - pmt * ((Math.pow(1 + r, months) - 1) / r));
}

/** Tinglysning of a new pantebrev on refinance: 1.825 kr + 1,25 % of the new loan (from 1.1.2026). */
export const pantFee = (loan: number) => (loan > 0 ? 1825 + loan * 0.0125 : 0);

export type FinanceResult = {
  buy: { loan: number; costs: Line[]; costsTotal: number; cashNeeded: number };
  rehab: { renovation: number; contingency: number; holding: number; holdingLines: Line[]; total: number };
  allIn: number;
  refi: { loan: number; costs: Line[]; costsTotal: number; payoff: number; cashOut: number };
  cashLeft: number;
  /** Own money needed at the peak, before the refinance. */
  peakCash: number;
  equityOk: boolean;
  monthly: { rent: number; vacancy: number; costs: number; interest: number; bidrag: number; principal: number; cashflow: number; cashflowExPrincipal: number };
  /** cashflow is before principal; payment is the full monthly payment incl. principal and bidrag. */
  stress: { ratePct: number; payment: number; cashflow: number };
  cocPct: number | null;
  /** Value created: ARV minus everything you put in. */
  equityCreated: number;
  yieldOnAllInPct: number;
};

export function brrrr(i: FinanceInput): FinanceResult {
  const buyLoan = Math.round((i.price * i.buyLtvPct) / 100);
  const pc = purchaseCosts(i.price, buyLoan);
  const buyCosts: Line[] = [
    { label: "Tinglysning af skøde", amount: pc.skoede, note: "1.850 kr + 0,6 % af prisen" },
    { label: "Tinglysning af pantebrev", amount: pc.pant, note: "1.825 kr + 1,25 % af lånet" },
    { label: "Køberrådgiver/advokat", amount: pc.lawyer, note: "Anslået. Ret til jeres pris" },
  ];
  const buyCostsTotal = pc.total;

  const contingency = (i.renovation * i.contingencyPct) / 100;
  // While renovating: interest on the purchase loan and the running costs, no rent.
  const buyPayment = annuity(buyLoan, i.buyRatePct + i.bidragPct, i.loanYears);
  const holdingLines: Line[] = [
    { label: `Ydelse på købslån i ${i.renovationMonths} mdr.`, amount: buyPayment * i.renovationMonths },
    { label: `Faste udgifter i ${i.renovationMonths} mdr.`, amount: i.monthlyCosts * i.renovationMonths },
  ];
  const holding = holdingLines.reduce((s, l) => s + l.amount, 0);
  const rehabTotal = i.renovation + contingency + holding;
  const allIn = i.price + buyCostsTotal + rehabTotal;

  const refiLoan = Math.round((i.arv * i.refiLtvPct) / 100);
  const payoff = balanceAfter(buyLoan, i.buyRatePct + i.bidragPct, i.loanYears, i.renovationMonths);
  const refiCosts: Line[] = [
    { label: "Tinglysning af nyt pantebrev", amount: pantFee(refiLoan), note: "1.825 kr + 1,25 % af lånet" },
    { label: "Kurtage, kursskæring og gebyrer", amount: (refiLoan * i.refiFeePct) / 100, note: `${String(i.refiFeePct).replace(".", ",")} % af lånet (anslået)` },
  ];
  const refiCostsTotal = refiCosts.reduce((s, l) => s + l.amount, 0);
  const cashOut = refiLoan - payoff - refiCostsTotal;

  const peakCash = i.price + buyCostsTotal + rehabTotal - buyLoan;
  const cashLeft = peakCash - cashOut;

  const vacancy = (i.rent * i.vacancyPct) / 100;
  const r = i.refiRatePct / 100 / 12;
  const interest = refiLoan * r;
  const bidrag = (refiLoan * i.bidragPct) / 100 / 12;
  const amortizing = i.interestOnlyYears <= 0;
  const fullPayment = annuity(refiLoan, i.refiRatePct, i.loanYears);
  const principal = amortizing ? fullPayment - interest : 0;
  const cashflowExPrincipal = i.rent - vacancy - i.monthlyCosts - interest - bidrag;
  const cashflow = cashflowExPrincipal - principal;

  // Stress: the rate 2 percentage points higher. Measured before principal, since principal is saving, not cost.
  const stressRate = i.refiRatePct + 2;
  const stressInterest = (refiLoan * stressRate) / 100 / 12;
  const stressPayment = (amortizing ? annuity(refiLoan, stressRate, i.loanYears) : stressInterest) + bidrag;
  const stressCashflow = i.rent - vacancy - i.monthlyCosts - stressInterest - bidrag;

  const annual = cashflowExPrincipal * 12;
  return {
    buy: { loan: buyLoan, costs: buyCosts, costsTotal: buyCostsTotal, cashNeeded: i.price + buyCostsTotal - buyLoan },
    rehab: { renovation: i.renovation, contingency, holding, holdingLines, total: rehabTotal },
    allIn,
    refi: { loan: refiLoan, costs: refiCosts, costsTotal: refiCostsTotal, payoff, cashOut },
    cashLeft,
    peakCash,
    // If the new loan does not cover the old one, the difference is paid in at refinancing too.
    equityOk: Math.max(peakCash, cashLeft) <= i.equity,
    monthly: { rent: i.rent, vacancy, costs: i.monthlyCosts, interest, bidrag, principal, cashflow, cashflowExPrincipal },
    stress: { ratePct: stressRate, payment: stressPayment, cashflow: stressCashflow },
    cocPct: cashLeft > 0 ? (annual / cashLeft) * 100 : null,
    equityCreated: i.arv - allIn,
    yieldOnAllInPct: allIn > 0 ? (((i.rent - vacancy) * 12 - i.monthlyCosts * 12) / allIn) * 100 : 0,
  };
}

export type ProjectionInput = {
  value: number;
  rent: number;
  monthlyCosts: number;
  vacancyPct: number;
  loan: number;
  ratePct: number;
  bidragPct: number;
  loanYears: number;
  interestOnlyYears: number;
  cashLeft: number;
  inflationPct: number;
  appreciationPct: number;
  rentGrowthPct: number;
};

export type ProjectionRow = {
  year: number;
  value: number;
  rent: number;
  costs: number;
  loan: number;
  equity: number;
  cashflowYear: number;
  cumulativeCashflow: number;
  /** Equity + cumulative cash flow − own money left in, in today's kroner. */
  realGain: number;
  nominalGain: number;
  deflator: number;
};

/** Year-by-year: value, rent and costs grow at their own rates; the loan pays down; everything also in today's money. */
export function project(p: ProjectionInput, years = [5, 10, 20]): ProjectionRow[] {
  const max = Math.max(...years);
  const rows: ProjectionRow[] = [];
  let cum = 0;
  const bidrag = (l: number) => (l * p.bidragPct) / 100;
  for (let y = 1; y <= max; y++) {
    const rent = p.rent * Math.pow(1 + p.rentGrowthPct / 100, y - 1);
    const costs = p.monthlyCosts * Math.pow(1 + p.inflationPct / 100, y - 1);
    const months = y * 12;
    const ioMonths = Math.min(months, p.interestOnlyYears * 12);
    const amortMonths = months - ioMonths;
    const loanStartYear = p.loan; // interest-only keeps the balance
    const loanEnd = amortMonths > 0 ? balanceAfter(loanStartYear, p.ratePct, p.loanYears - p.interestOnlyYears, amortMonths) : p.loan;
    const loanMid = (y - 1) * 12 < p.interestOnlyYears * 12 ? p.loan : balanceAfter(p.loan, p.ratePct, p.loanYears - p.interestOnlyYears, Math.max(0, (y - 1) * 12 - p.interestOnlyYears * 12));
    const interest = (loanMid * p.ratePct) / 100;
    const yearPrincipal = Math.max(0, loanMid - loanEnd);
    const cashflowYear = rent * 12 * (1 - p.vacancyPct / 100) - costs * 12 - interest - bidrag(loanMid) - yearPrincipal;
    cum += cashflowYear;
    if (!years.includes(y)) continue;
    const value = p.value * Math.pow(1 + p.appreciationPct / 100, y);
    const equity = value - loanEnd;
    const nominalGain = equity + cum - p.cashLeft;
    const deflator = Math.pow(1 + p.inflationPct / 100, y);
    rows.push({ year: y, value, rent, costs, loan: loanEnd, equity, cashflowYear, cumulativeCashflow: cum, nominalGain, realGain: nominalGain / deflator, deflator });
  }
  return rows;
}

export type Verdict = {
  kind: "koeb" | "forhandl" | "drop";
  title: string;
  maxPrice: number | null;
  reasons: string[];
  binding: string | null;
};

export type Criteria = {
  /** Least acceptable monthly cash flow before principal (afdrag is saving) at today's rate. */
  minCashflow: number;
  /** Cash flow at +2 pp may not be below this (before principal). */
  minStressCashflow: number;
  /** Value created as a share of the all-in cost. */
  minMarginPct: number;
};

export const DEFAULT_CRITERIA: Criteria = { minCashflow: 0, minStressCashflow: -1000, minMarginPct: 10 };

function passes(r: FinanceResult, i: FinanceInput, c: Criteria): { ok: boolean; fail: string | null } {
  if (!r.equityOk) return { ok: false, fail: "egenkapital" };
  if (r.monthly.cashflowExPrincipal < c.minCashflow) return { ok: false, fail: "cashflow" };
  if (r.stress.cashflow < c.minStressCashflow) return { ok: false, fail: "stresstest" };
  if (r.equityCreated < (r.allIn * c.minMarginPct) / 100) return { ok: false, fail: "margin" };
  void i;
  return { ok: true, fail: null };
}

const FAIL_TEXT: Record<string, string> = {
  egenkapital: "Egenkapitalen dækker ikke kapitalbehovet.",
  cashflow: "Cash flow efter alle udgifter og renter er under jeres minimum.",
  stresstest: "Hvis renten stiger 2 procentpoint, taber boligen for mange penge hver måned.",
  margin: "Værdien efter renovering er ikke mindst 10 % over alt, hvad I lægger i boligen.",
};

/** Highest price at which all criteria hold (bisection on the price), or null if none does. */
export function maxPrice(i: FinanceInput, c: Criteria = DEFAULT_CRITERIA): number | null {
  let lo = Math.max(1, i.price * 0.3), hi = i.price * 1.5;
  if (!passes(brrrr({ ...i, price: lo }), i, c).ok) return null;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (passes(brrrr({ ...i, price: mid }), i, c).ok) lo = mid; else hi = mid;
  }
  return Math.floor(lo / 5000) * 5000;
}

/** Køb / forhandl ned til X / lad være — with the constraint that decides it. */
export function verdict(i: FinanceInput, c: Criteria = DEFAULT_CRITERIA): Verdict {
  const r = brrrr(i);
  const now = passes(r, i, c);
  const mp = maxPrice(i, c);
  const reasons: string[] = [];
  if (now.ok) {
    reasons.push(`Alle krav er opfyldt ved udbudsprisen. De er opfyldt op til ${fmtKr(mp ?? i.price)}.`);
    return { kind: "koeb", title: "Køb", maxPrice: mp, reasons, binding: null };
  }
  if (now.fail) reasons.push(FAIL_TEXT[now.fail]);
  if (now.fail === "egenkapital") reasons.push(`Ved udbudsprisen binder handlen ${fmtKr(Math.round(Math.max(r.peakCash, r.cashLeft) / 1000) * 1000)} af jeres egne penge${r.cashLeft > r.peakCash ? " efter omlægningen" : " før omlægningen"}. I har ${fmtKr(i.equity)}.`);
  if (mp && mp >= i.price * 0.85) {
    reasons.push(`Ved ${fmtKr(mp)} er alle krav opfyldt. Det er ${Math.round((1 - mp / i.price) * 100)} % under udbudsprisen og inden for det, der normalt kan forhandles.`);
    return { kind: "forhandl", title: `Forhandl prisen ned til ${fmtKr(mp)}`, maxPrice: mp, reasons, binding: now.fail };
  }
  reasons.push(mp ? `Kravene er først opfyldt ved ${fmtKr(mp)}. Det er mere end 15 % under udbudsprisen.` : "Kravene kan ikke opfyldes ved nogen realistisk pris.");
  return { kind: "drop", title: "Køb ikke til denne pris", maxPrice: mp, reasons, binding: now.fail };
}

export const fmtKr = (n: number) => `${Math.round(n).toLocaleString("da-DK")} kr`;
