import { describe, expect, it } from "vitest";
import { pitfalls, pitfallScore } from "./pitfalls";
import type { Derived } from "./model";
import type { Project } from "./project";

const base = () => {
  const p = {
    listing: { price: 2_000_000, type: "lejlighed", monthlyExpense: 2500, yearBuilt: 1935 }, bbr: null, condition: "middel",
    assumptions: { equity: 600_000, contingencyPct: 15, vacancyPct: 4, rentOverride: null, arvCase: "low", costs: [{ label: "Ejerudgift", amount: 2500, source: "" }, { label: "Vedligehold", amount: 600, source: "" }] },
    conditionReport: { fileName: "t.pdf", uploadedAt: "", warnings: [], items: [{ id: "a", grade: "K3", text: "Tag", cost: 80_000, included: true }] },
    papers: { docs: [{ id: "d" }], summary: { flags: [], rental: [], shareTotals: null } }, rentObservations: [{ id: "r", label: "", area: 60, rent: 9000 }], plan: { before: { rooms: [{}] } },
  } as unknown as Project;
  const d = {
    value: { asIs: { low: 1_900_000, mid: 2_050_000, high: 2_200_000 } }, renovation: 200_000, monthlyCosts: 3100, area: 60, areaAfter: 60,
    rent: { used: 9000, after: { low: 8500, mid: 9000, high: 9500 }, ruling: { marketAllowed: true } },
    result: { equityOk: true, peakCash: 500_000, cashLeft: 100_000, monthly: { cashflowExPrincipal: 1200 }, stress: { cashflow: -300 } },
  } as unknown as Derived;
  return { p, d };
};

describe("pitfalls", () => {
  it("a careful analysis has nothing open", () => {
    const { p, d } = base();
    const sc = pitfallScore(pitfalls(p, d));
    expect(sc.fejl + sc.advarsel + sc.mangler).toBe(0);
    expect(sc.ok).toBe(sc.total);
  });
  it("catches the classic mistakes, worst first", () => {
    const { p, d } = base();
    p.listing.price = 2_400_000;
    p.assumptions.contingencyPct = 5;
    p.assumptions.rentOverride = 12_000;
    p.conditionReport!.items[0].included = false;
    p.assumptions.costs = [{ label: "Ejerudgift", amount: 1500, source: "" }];
    (d as { monthlyCosts: number }).monthlyCosts = 1500;
    d.result!.monthly.cashflowExPrincipal = -900;
    const list = pitfalls(p, d);
    const bad = list.filter((x) => x.status === "fejl").map((x) => x.id);
    expect(bad).toEqual(expect.arrayContaining(["pris", "leje", "uforudset", "tilstand", "drift", "cashflow"]));
    expect(list[0].status).toBe("fejl");
    expect(list[list.length - 1].status).toBe("ok");
  });
  it("names what has not been checked", () => {
    const { p, d } = base();
    p.conditionReport = null; p.papers = null;
    const ids = pitfalls(p, d).filter((x) => x.status !== "ok").map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(["tilstand", "papirer"]));
  });
});
