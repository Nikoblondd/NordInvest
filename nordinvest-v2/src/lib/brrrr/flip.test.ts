import { describe, expect, it } from "vitest";
import { brrrr, verdict, type FinanceInput } from "./finance";
import { bestPath, flipOf, SALE_MONTHS } from "./flip";
import { saleCosts } from "@/lib/dk-fees";

const base: FinanceInput = {
  price: 1_500_000, renovation: 300_000, contingencyPct: 15, arv: 2_400_000, rent: 7_000, monthlyCosts: 3_000, vacancyPct: 3, equity: 900_000,
  buyLtvPct: 80, buyRatePct: 4.5, refiLtvPct: 75, refiRatePct: 4.5, bidragPct: 0.8, loanYears: 30, interestOnlyYears: 0, renovationMonths: 4, refiFeePct: 1,
};

describe("flip", () => {
  it("sale minus sale costs, everything put in and tax", () => {
    const r = brrrr(base), f = flipOf(base, r);
    expect(f.months).toBe(base.renovationMonths + SALE_MONTHS);
    expect(f.saleCosts).toBe(saleCosts(base.arv).total);
    expect(f.allIn).toBeGreaterThan(r.allIn);
    expect(f.profitBeforeTax).toBeCloseTo(base.arv - f.saleCosts - f.allIn, 6);
    expect(f.tax).toBeGreaterThan(0);
    expect(f.profit).toBeCloseTo(f.profitBeforeTax - f.tax, 6);
  });
  it("high equity gain and poor cash flow reads as a good flip, not a bad deal", () => {
    const i = { ...base, rent: 6_000 };
    const r = brrrr(i), v = verdict(i), f = flipOf(i, r);
    expect(r.monthly.cashflowExPrincipal).toBeLessThan(0);
    expect(v.kind).not.toBe("koeb");
    expect(f.kind).toBe("god");
    const path = bestPath(v, f, r, i.equity);
    expect(path.kind).toBe("flip");
    expect(path.text).toMatch(/friværdi/);
  });
  it("no gain: neither way holds", () => {
    const i = { ...base, arv: 1_850_000 };
    const r = brrrr(i), f = flipOf(i, r);
    expect(f.kind).toBe("drop");
    expect(bestPath(verdict(i), f, r, i.equity).kind).toBe("drop");
  });
  it("a good flip without the money for it is not recommended", () => {
    const i = { ...base, rent: 6_000, equity: 200_000 };
    const r = brrrr(i), f = flipOf(i, r);
    expect(f.equityOk).toBe(false);
    const path = bestPath(verdict(i), f, r, i.equity);
    expect(path.kind).toBe("drop");
    expect(path.text).toContain("200.000 kr");
  });
});
