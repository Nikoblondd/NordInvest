import { describe, expect, it } from "vitest";
import { quarterKey, timeFactor, valueFromSales, type Sale, type Subject } from "./valuation";
import { effectiveN, wQuantile, roundKr, haversineKm } from "./stats";

const today = new Date("2026-11-01T00:00:00Z");
const subject: Subject = { area: 80, type: "lejlighed", zip: "8000", lat: 56.15, lon: 10.2, yearBuilt: 1930 };
const sale = (i: number, o: Partial<Sale> = {}): Sale => ({
  id: `s${i}`, source: "boligsiden", address: `Testvej ${i}`, zip: "8000", date: "2026-06-01",
  price: 80 * 40_000, area: 80, areaSource: "handel", type: "lejlighed", yearBuilt: 1930, lat: 56.15 + i * 0.0005, lon: 10.2, ...o,
});

describe("stats", () => {
  it("weighted median of equal weights is the median", () => {
    expect(wQuantile([1, 2, 3, 4, 5].map((v) => ({ v, w: 1 })), 0.5)).toBe(3);
  });
  it("heavy weight pulls the median", () => {
    expect(wQuantile([{ v: 1, w: 1 }, { v: 10, w: 100 }], 0.5)).toBeGreaterThan(9);
  });
  it("effective n equals n for equal weights", () => {
    expect(effectiveN([1, 1, 1, 1])).toBeCloseTo(4);
    expect(effectiveN([1, 0.0001, 0.0001])).toBeLessThan(1.01);
  });
  it("rounds money to 5.000 / 10.000", () => {
    expect(roundKr(1_234_567)).toBe(1_235_000);
    expect(roundKr(3_456_789)).toBe(3_460_000);
  });
  it("haversine Aarhus→Copenhagen ≈ 157 km", () => {
    expect(haversineKm({ lat: 56.1567, lon: 10.2108 }, { lat: 55.6761, lon: 12.5683 })).toBeGreaterThan(150);
  });
});

describe("price index", () => {
  const idx = { label: "DST EJ56", series: { "2024K1": 100, "2025K1": 110, "2026K3": 121 } };
  it("quarter keys", () => {
    expect(quarterKey("2024-02-10")).toBe("2024K1");
    expect(quarterKey("2026-12-31")).toBe("2026K4");
  });
  it("brings an old sale up to the latest quarter", () => {
    expect(timeFactor("2024-03-01", idx)).toBeCloseTo(1.21);
    expect(timeFactor("2026-08-01", idx)).toBe(1);
  });
  it("returns null when the quarter is missing", () => {
    expect(timeFactor("2023-05-01", idx)).toBeNull();
  });
});

describe("valueFromSales", () => {
  it("identical comps give exactly kr/m² × area", () => {
    const v = valueFromSales(subject, Array.from({ length: 10 }, (_, i) => sale(i)), null, today);
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.value.mid).toBe(3_200_000);
    expect(v.ppm.mid).toBe(40_000);
  });

  it("refuses to give a number with fewer than 3 sales", () => {
    const v = valueFromSales(subject, [sale(1), sale(2)], null, today);
    expect(v.status).toBe("insufficient");
  });

  it("ignores other home types, the home itself, and sales too far away", () => {
    const sales = [
      ...Array.from({ length: 5 }, (_, i) => sale(i)),
      sale(90, { type: "hus", price: 9_000_000 }),
      sale(91, { address: "Hjemvej 1", price: 9_000_000 }),
      sale(92, { lat: 57.0, price: 9_000_000 }),
    ];
    const v = valueFromSales({ ...subject, address: "Hjemvej 1" }, sales, null, today);
    expect(v.status).toBe("ok");
    if (v.status === "ok") {
      expect(v.value.mid).toBe(3_200_000);
      expect(v.comps.every((c) => c.price === 3_200_000)).toBe(true);
    }
  });

  it("drops an extreme outlier", () => {
    const sales = [...Array.from({ length: 9 }, (_, i) => sale(i, { price: 80 * (39_000 + i * 250) })), sale(50, { price: 80 * 150_000, lat: 56.151 })];
    const v = valueFromSales(subject, sales, null, today);
    expect(v.status === "ok" && v.excludedOutliers).toBe(1);
  });

  it("time-adjusts older sales with the index", () => {
    const idx = { label: "DST", series: { "2024K1": 100, "2026K3": 120 } };
    const v = valueFromSales(subject, Array.from({ length: 6 }, (_, i) => sale(i, { date: "2024-02-01" })), idx, today);
    expect(v.status === "ok" && v.ppm.mid).toBe(48_000);
  });

  it("smaller comps are scaled down per m² for a bigger home", () => {
    const sales = Array.from({ length: 6 }, (_, i) => sale(i, { area: 60, price: 60 * 40_000 }));
    const v = valueFromSales(subject, sales, null, today);
    expect(v.status === "ok" && v.ppm.mid).toBeLessThan(40_000);
  });

  it("widens the search when nearby sales are scarce", () => {
    const far = Array.from({ length: 8 }, (_, i) => sale(i, { lat: 56.15 + 0.035 + i * 0.001 }));
    const v = valueFromSales(subject, far, null, today);
    expect(v.status === "ok" && v.radiusKm).toBeGreaterThanOrEqual(3);
  });

  // Changed after the backtest (docs/valuation-backtest.md): many consistent sales alone gave "høj" before,
  // but measured error was no lower than "middel". The home's own earlier sale is what earns "høj".
  it("high confidence needs close, consistent, indexed sales and the home's own earlier sale", () => {
    const idx = { label: "DST", series: { "2022K2": 100, "2026K2": 100, "2026K3": 100 } };
    const many = Array.from({ length: 14 }, (_, i) => sale(i, { price: 80 * (39_500 + (i % 3) * 500) }));
    const v = valueFromSales({ ...subject, priorSales: [{ date: "2022-05-01", price: 3_200_000, area: 80 }] }, many, idx, today);
    expect(v.status === "ok" && v.confidence).toBe("høj");
    const noOwn = valueFromSales(subject, many, idx, today);
    expect(noOwn.status === "ok" && noOwn.confidence).toBe("middel");
    const w = valueFromSales(subject, Array.from({ length: 4 }, (_, i) => sale(i, { price: 80 * (25_000 + i * 12_000) })), null, today);
    expect(w.status === "ok" && w.confidence).toBe("lav");
  });

  it("a house never gets high confidence, even with its own earlier sale", () => {
    const idx = { label: "DST", series: { "2022K2": 100, "2026K2": 100, "2026K3": 100 } };
    const hus = Array.from({ length: 14 }, (_, i) => sale(i, { type: "hus", area: 140, price: 140 * (20_000 + (i % 3) * 200), yearBuilt: 1970 }));
    const v = valueFromSales({ ...subject, type: "hus", area: 140, yearBuilt: 1970, priorSales: [{ date: "2022-05-01", price: 2_800_000, area: 140 }] }, hus, idx, today);
    expect(v.status === "ok" && v.confidence).toBe("middel");
  });

  it("leaves out sales from before the house was built (the plot), as comparables and as the home's own sale", () => {
    const built = Array.from({ length: 6 }, (_, i) => sale(i, { type: "hus", area: 150, price: 150 * 20_000, yearBuilt: 2010 }));
    const plots = Array.from({ length: 6 }, (_, i) => sale(40 + i, { type: "hus", area: 150, price: 600_000, date: "2024-03-01", yearBuilt: 2025 }));
    const s: Subject = { ...subject, type: "hus", area: 150, yearBuilt: 2023, priorSales: [{ date: "2022-06-01", price: 700_000 }] };
    const v = valueFromSales(s, [...built, ...plots], null, today);
    if (v.status !== "ok") throw new Error("expected ok");
    expect(v.nUsed).toBe(6);
    expect(v.value.mid).toBe(3_000_000);
    expect(v.anchor).toBeNull();
    expect(v.method.some((m) => m.includes("byggeår"))).toBe(true);
  });

  it("the interval is never narrower than ±12 % and is wider for houses than for flats", () => {
    const same = valueFromSales(subject, Array.from({ length: 10 }, (_, i) => sale(i)), null, today);
    if (same.status !== "ok") throw new Error("expected ok");
    expect(same.ppm.low).toBe(35_200);
    expect(same.ppm.high).toBe(44_800);
    const spread = (type: "lejlighed" | "hus") => {
      const v = valueFromSales({ ...subject, type }, Array.from({ length: 30 }, (_, i) => sale(i, { type, price: 80 * (30_000 + i * 700) })), null, today);
      if (v.status !== "ok") throw new Error("expected ok");
      return v.dispersion;
    };
    expect(spread("hus")).toBeGreaterThan(spread("lejlighed"));
  });

  it("the home's own earlier sale weighs more for a flat than for a house, and counts up to 15 years back", () => {
    const idx = { label: "DST", series: { "2013K2": 100, "2022K2": 100, "2026K2": 100, "2026K3": 100 } };
    const comps = (type: "lejlighed" | "hus") => Array.from({ length: 8 }, (_, i) => sale(i, { type }));
    const own = [{ date: "2022-05-01", price: 4_000_000, area: 80 }];
    const flat = valueFromSales({ ...subject, priorSales: own }, comps("lejlighed"), idx, today);
    const house = valueFromSales({ ...subject, type: "hus", priorSales: own }, comps("hus"), idx, today);
    if (flat.status !== "ok" || house.status !== "ok" || !flat.anchor || !house.anchor) throw new Error("expected anchors");
    expect(flat.anchor.weightAsSales).toBeGreaterThan(house.anchor.weightAsSales);
    expect(flat.value.mid).toBeGreaterThan(house.value.mid);
    expect(house.value.mid).toBeGreaterThan(3_200_000);
    const old = valueFromSales({ ...subject, priorSales: [{ date: "2013-05-01", price: 4_000_000, area: 80 }] }, comps("lejlighed"), idx, today);
    expect(old.status === "ok" && old.anchor?.date).toBe("2013-05-01");
    const tooOld = valueFromSales({ ...subject, priorSales: [{ date: "2009-05-01", price: 4_000_000, area: 80 }] }, comps("lejlighed"), idx, today);
    expect(tooOld.status === "ok" && tooOld.anchor).toBeNull();
  });

  it("range always contains the middle", () => {
    const v = valueFromSales(subject, Array.from({ length: 7 }, (_, i) => sale(i, { price: 80 * (30_000 + i * 3_000) })), null, today);
    if (v.status !== "ok") throw new Error("expected ok");
    expect(v.value.low).toBeLessThanOrEqual(v.value.mid);
    expect(v.value.high).toBeGreaterThanOrEqual(v.value.mid);
  });
});

describe("thin markets", () => {
  const idx = { label: "DST EJ56", series: { "2018K1": 80, "2020K1": 90, "2024K1": 100, "2026K3": 110 } };
  const house: Subject = { area: 120, type: "hus", zip: "9999", lat: 56.0, lon: 9.0, yearBuilt: 1960 };
  // ~0.09° latitude ≈ 10 km: nothing within 6 km, five sales 10–11 km away, 6 years old.
  const far = [0, 1, 2, 3, 4].map((i) => sale(i, { type: "hus", zip: "9998", area: 120, price: 120 * 9_000, date: "2020-02-01", lat: 56.09 + i * 0.002, lon: 9.0, yearBuilt: 1965 }));
  it("reaches farther and older sales, and says the value is uncertain", () => {
    const v = valueFromSales(house, far, idx, today);
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.radiusKm).toBe(12);
    expect(v.confidence).toBe("lav");
    expect(v.value.mid).toBeGreaterThan(120 * 9_000 * 1.1); // brought forward with the index
    expect((v.value.high - v.value.low) / v.value.mid).toBeGreaterThanOrEqual(0.39);
    expect(v.reasons[0]).toMatch(/Få handler/);
  });
  it("falls back to the home's own earlier sale when there are no sales at all", () => {
    const v = valueFromSales({ ...house, priorSales: [{ date: "2018-02-01", price: 900_000 }] }, [], idx, today);
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.value.mid).toBe(roundKr(900_000 * 110 / 80));
    expect(v.confidence).toBe("lav");
  });
  it("still refuses to guess with neither sales nor an own sale", () => {
    expect(valueFromSales(house, [], idx, today).status).toBe("insufficient");
  });
});

describe("valueFromAverage (last resort)", () => {
  it("always gives a wide, low-confidence value from the town's kr/m²", async () => {
    const { valueFromAverage } = await import("./valuation");
    const v = valueFromAverage(226, { ppm: 9000, n: 12, kind: "handler" }, "Søllested");
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.value.mid).toBeCloseTo(2_034_000, -4);
    expect(v.confidence).toBe("lav");
    expect(v.value.low).toBeLessThan(v.value.mid * 0.8);
    expect(v.reasons[0]).toMatch(/Søllested/);
  });
});
