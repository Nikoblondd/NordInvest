/*
 * The same purchase as a flip: buy, renovate, sell. Uses the same value after renovation, the same
 * loan and the same renovation as the rental calculation, so the two can be compared side by side.
 * Sale costs and the tax on the gain come from dk-fees (shared with the rest of the site).
 */
import { gainTax, saleCosts } from "@/lib/dk-fees";
import { annuity, brrrr, fmtKr, type FinanceInput, type FinanceResult, type Verdict } from "./finance";

/** Months from finished renovation to the sale is through (on the market and to the handover). */
export const SALE_MONTHS = 3;
/**
 * A flip worth the risk: the same 10 % margin as the rental criterion, measured after the sale
 * costs (before tax), and at least this many kroner left after tax.
 */
export const FLIP_MIN_PCT = 10;
export const FLIP_MIN_KR = 75_000;

export type FlipResult = {
  sale: number;
  saleCosts: number;
  /** Loan payment and running costs while the home is for sale. */
  saleHolding: number;
  months: number;
  /** Everything put in: price, purchase costs, renovation, buffer and holding until sold. */
  allIn: number;
  profitBeforeTax: number;
  tax: number;
  profit: number;
  /** Own money in the deal at the peak (before the sale pays it back). */
  ownCash: number;
  /** Profit after tax on the own money in the deal. */
  returnPct: number | null;
  equityOk: boolean;
  kind: "god" | "tynd" | "drop";
};

export function flipOf(i: FinanceInput, r: FinanceResult = brrrr(i)): FlipResult {
  const sale = i.arv;
  const sc = saleCosts(sale).total;
  const months = i.renovationMonths + SALE_MONTHS;
  const buyPayment = annuity(r.buy.loan, i.buyRatePct + i.bidragPct, i.loanYears);
  const saleHolding = (buyPayment + i.monthlyCosts) * SALE_MONTHS;
  const allIn = r.allIn + saleHolding;
  const profitBeforeTax = sale - sc - allIn;
  // Improvements count against the gain; holding costs do not.
  const t = gainTax(sale, sc, i.price, r.buy.costsTotal, r.rehab.renovation + r.rehab.contingency, months / 12);
  const profit = profitBeforeTax - t.tax;
  const ownCash = r.peakCash + saleHolding;
  const kind = profitBeforeTax >= (allIn * FLIP_MIN_PCT) / 100 && profit >= FLIP_MIN_KR ? "god" : profit > 0 ? "tynd" : "drop";
  return { sale, saleCosts: sc, saleHolding, months, allIn, profitBeforeTax, tax: t.tax, profit, ownCash, returnPct: ownCash > 0 ? (profit / ownCash) * 100 : null, equityOk: ownCash <= i.equity, kind };
}

export type Path = { kind: "begge" | "udlejning" | "flip" | "forhandl" | "drop"; title: string; text: string };

const kr1000 = (n: number) => fmtKr(Math.round(n / 1000) * 1000);

/** One recommendation from the two ways of using the home. */
export function bestPath(v: Verdict, f: FlipResult, r: FinanceResult, equity: number): Path {
  const cf = r.monthly.cashflowExPrincipal;
  const flipOk = f.kind === "god" && f.equityOk;
  if (v.kind === "koeb" && flipOk) return { kind: "begge", title: "Køb. Den holder både som udlejning og som flip", text: `Lejen dækker udgifterne, og et salg efter renoveringen giver ca. ${kr1000(f.profit)} efter skat.` };
  if (v.kind === "koeb") return { kind: "udlejning", title: "Køb og lej ud", text: `Boligen giver ${cf >= 0 ? "overskud" : "underskud"} hver måned og frigør det meste af egenkapitalen ved omlægningen.${f.kind === "drop" ? " Som flip giver den ikke noget." : ""}` };
  if (flipOk) return { kind: "flip", title: "Køb som flip, ikke til udlejning", text: `Renoveringen skaber ca. ${kr1000(r.equityCreated)} i friværdi. Sælger I bagefter, er der ca. ${kr1000(f.profit)} tilbage efter salgsomkostninger og skat. Som udlejning holder den ikke: ${cf < 0 ? "lejen dækker ikke renter og udgifter" : (v.reasons[0] ?? "kravene er ikke opfyldt").replace(/\.$/, "").toLowerCase()}.` };
  if (v.kind === "forhandl") return { kind: "forhandl", title: v.title, text: v.reasons[0] ?? "" };
  if (f.kind === "god" && !f.equityOk) return { kind: "drop", title: "Køb ikke uden mere egenkapital", text: `Som flip giver den ca. ${kr1000(f.profit)} efter skat, men det kræver ${kr1000(f.ownCash)} af jeres egne penge undervejs. I har ${kr1000(equity)}.` };
  return { kind: "drop", title: "Køb ikke til denne pris", text: f.kind === "tynd" ? `Hverken udlejning eller flip holder. Et salg efter renoveringen giver kun ca. ${kr1000(f.profit)} efter skat.` : "Hverken udlejning eller flip holder ved denne pris." };
}
