import { describe, expect, it } from "vitest";
import { rankUnder, type UnderRow } from "./under-value";

const row = (id: string, price: number, mid: number, confidence: UnderRow["confidence"]): UnderRow => ({
  url: id, address: id, zip: "8000", price, area: 70, rooms: 3, yearBuilt: 1930, image: null, daysOnMarket: 10,
  value: confidence ? { low: mid * 0.9, mid, high: mid * 1.1 } : null, confidence, nUsed: 10,
});

describe("rankUnder", () => {
  it("ranks by how far the price is under the middle, largest first", () => {
    const r = rankUnder([row("a", 2_700_000, 3_000_000, "middel"), row("b", 2_400_000, 3_000_000, "høj"), row("c", 3_300_000, 3_000_000, "høj")]);
    expect(r.hits.map((h) => h.url)).toEqual(["b", "a"]);
    expect(r.hits[0].gapPct).toBeCloseTo(20);
    expect(r.hits[0].belowLow).toBe(true);
    expect(r.hits[1].belowLow).toBe(false);
  });
  it("never ranks a home with low confidence or no value, but counts them", () => {
    const r = rankUnder([row("a", 1_000_000, 3_000_000, "lav"), row("b", 1_000_000, 3_000_000, null)]);
    expect(r.hits).toEqual([]);
    expect(r.uncertain).toBe(1);
    expect(r.noValue).toBe(1);
  });
  it("respects a minimum gap", () => {
    const r = rankUnder([row("a", 2_900_000, 3_000_000, "høj")], 5);
    expect(r.hits).toEqual([]);
  });
});
