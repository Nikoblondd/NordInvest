import { describe, expect, it } from "vitest";
import { negotiate } from "./negotiate";

const base = { price: 2_000_000, value: { low: 1_700_000, mid: 1_850_000, high: 2_000_000 }, nSales: 12, maxPrice: 1_900_000, condition: [], daysOnMarket: 20, priorSales: [], energyLabel: "C", today: new Date("2026-11-11") };

describe("negotiate", () => {
  it("aims at the lower of market value and the investor's limit, bids below it", () => {
    const n = negotiate(base)!;
    expect(n.target).toBe(1_850_000);
    expect(n.bid).toBeLessThan(n.target);
    expect(n.bid).toBeGreaterThanOrEqual(1_530_000);
    expect(n.walkAway).toBe(1_900_000);
    expect(n.args.map((a) => a.id)).toEqual(["marked"]);
  });
  it("uses damage, time on market and a recent purchase as arguments", () => {
    const n = negotiate({ ...base, condition: [{ id: "a", grade: "K3", text: "Tag", cost: 120_000, included: true }, { id: "b", grade: "K1", text: "x", cost: 5_000, included: true }], daysOnMarket: 140, priorSales: [{ date: "2023-05-01", price: 1_500_000 }], energyLabel: "F" })!;
    expect(n.args.map((a) => a.id)).toEqual(["marked", "skader", "liggetid", "koebt", "energi"]);
    expect(n.args[1].amount).toBe(120_000);
    expect(n.target).toBe(1_790_000);
  });
  it("never bids above the asking price and needs a price", () => {
    const n = negotiate({ ...base, price: 1_600_000, maxPrice: null })!;
    expect(n.target).toBe(1_600_000);
    expect(n.bid).toBeLessThanOrEqual(1_600_000);
    expect(negotiate({ ...base, price: null })).toBeNull();
  });
});
