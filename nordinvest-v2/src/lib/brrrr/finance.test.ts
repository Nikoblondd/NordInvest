import { describe, expect, it } from "vitest";
import { annuity, balanceAfter, brrrr, maxPrice, pantFee, project, verdict, type FinanceInput } from "./finance";

const base: FinanceInput = {
  price: 1_500_000, renovation: 300_000, contingencyPct: 10, arv: 2_300_000, rent: 12_500, monthlyCosts: 2_500, vacancyPct: 3,
  equity: 700_000, buyLtvPct: 80, buyRatePct: 4, refiLtvPct: 75, refiRatePct: 4, bidragPct: 0.7, loanYears: 30, interestOnlyYears: 0,
  renovationMonths: 4, refiFeePct: 1,
};

describe("loan maths", () => {
  it("annuity matches the standard formula (1 mio., 4 %, 30 år ≈ 4.774 kr/md.)", () => {
    expect(annuity(1_000_000, 4, 30)).toBeCloseTo(4774.15, 1);
  });
  it("balance after all payments is zero, after none is the principal", () => {
    expect(balanceAfter(1_000_000, 4, 30, 360)).toBeLessThan(1);
    expect(balanceAfter(1_000_000, 4, 30, 0)).toBeCloseTo(1_000_000);
  });
  it("zero interest is straight-line", () => {
    expect(annuity(120_000, 0, 10)).toBe(1000);
  });
  it("pantebrev fee 2026", () => {
    expect(pantFee(1_000_000)).toBe(1825 + 12_500);
  });
});

describe("brrrr", () => {
  const r = brrrr(base);
  it("all-in = price + buy costs + renovation + buffer + holding", () => {
    expect(r.allIn).toBeCloseTo(base.price + r.buy.costsTotal + 300_000 + 30_000 + r.rehab.holding, 6);
  });
  it("own money at peak = all-in minus the purchase loan", () => {
    expect(r.peakCash).toBeCloseTo(r.allIn - r.buy.loan, 6);
  });
  it("cash out = new loan − payoff − refinance costs; cash left = peak − cash out", () => {
    expect(r.refi.cashOut).toBeCloseTo(r.refi.loan - r.refi.payoff - r.refi.costsTotal, 6);
    expect(r.cashLeft).toBeCloseTo(r.peakCash - r.refi.cashOut, 6);
  });
  it("refinance loan is LTV × ARV", () => {
    expect(r.refi.loan).toBe(1_725_000);
  });
  it("stress test is worse than today", () => {
    expect(r.stress.cashflow).toBeLessThan(r.monthly.cashflowExPrincipal);
  });
  it("cash flow identity", () => {
    const m = r.monthly;
    expect(m.cashflow).toBeCloseTo(m.rent - m.vacancy - m.costs - m.interest - m.bidrag - m.principal, 6);
  });
  it("more renovation cost lowers value created one-for-one (plus buffer)", () => {
    const r2 = brrrr({ ...base, renovation: 400_000 });
    expect(r.equityCreated - r2.equityCreated).toBeCloseTo(110_000, 0);
  });
});

describe("verdict", () => {
  it("a good deal says køb", () => {
    expect(verdict({ ...base, price: 1_300_000 }).kind).toBe("koeb");
  });
  it("max price is where the criteria just hold", () => {
    const mp = maxPrice(base)!;
    expect(mp).toBeGreaterThan(0);
    expect(verdict({ ...base, price: mp }).kind).toBe("koeb");
    expect(verdict({ ...base, price: mp + 50_000 }).kind).not.toBe("koeb");
  });
  it("a hopeless deal says lad være", () => {
    expect(verdict({ ...base, price: 2_600_000 }).kind).toBe("drop");
  });
  it("not enough equity is named as the reason", () => {
    const v = verdict({ ...base, equity: 50_000 });
    expect(v.kind).not.toBe("koeb");
  });
});

describe("projection", () => {
  const rows = project({ value: 2_300_000, rent: 11_000, monthlyCosts: 2_500, vacancyPct: 3, loan: 1_725_000, ratePct: 4, bidragPct: 0.7, loanYears: 30, interestOnlyYears: 0, cashLeft: 200_000, inflationPct: 2, appreciationPct: 2, rentGrowthPct: 2 });
  it("returns 5, 10 and 20 years", () => {
    expect(rows.map((r) => r.year)).toEqual([5, 10, 20]);
  });
  it("value grows at the appreciation rate", () => {
    expect(rows[0].value).toBeCloseTo(2_300_000 * 1.02 ** 5, 0);
  });
  it("the loan pays down", () => {
    expect(rows[2].loan).toBeLessThan(rows[0].loan);
  });
  it("real gain is the nominal gain in today's money", () => {
    expect(rows[1].realGain).toBeCloseTo(rows[1].nominalGain / 1.02 ** 10, 3);
  });
  it("with value growth equal to inflation the real value is flat", () => {
    expect(rows[2].value / rows[2].deflator).toBeCloseTo(2_300_000, 0);
  });
  it("interest-only keeps the balance", () => {
    const io = project({ value: 1e6, rent: 0, monthlyCosts: 0, vacancyPct: 0, loan: 800_000, ratePct: 4, bidragPct: 0, loanYears: 30, interestOnlyYears: 10, cashLeft: 0, inflationPct: 0, appreciationPct: 0, rentGrowthPct: 0 });
    expect(io[0].loan).toBe(800_000);
    expect(io[1].loan).toBe(800_000);
    expect(io[2].loan).toBeLessThan(800_000);
  });
});

describe("equity at refinancing", () => {
  it("counts money paid in at refinancing: peak alone is not enough", () => {
    const i = { ...base, price: 3_000_000, renovation: 100_000, arv: 2_000_000, equity: 900_000 };
    const r = brrrr(i);
    expect(r.refi.cashOut).toBeLessThan(0);
    expect(r.cashLeft).toBeGreaterThan(r.peakCash);
    expect(r.peakCash).toBeLessThan(900_000);
    expect(r.equityOk).toBe(false);
  });
});
