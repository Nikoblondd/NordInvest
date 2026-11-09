import { describe, expect, it } from "vitest";
import { mergeRooms, innerWalls, type Plan } from "./floorplan";
import { EMPTY_SELECTION, costLines, priceList, suggest, total, valueAfter } from "./renovation";
import { rentRules } from "./rent-rules";

const plan: Plan = {
  source: "tegnet", openings: [], bearing: {},
  rooms: [
    { id: "stue", name: "Stue", kind: "stue", rects: [{ x: 0, y: 0, w: 6, h: 5 }] },
    { id: "kok", name: "Køkken", kind: "koekken", rects: [{ x: 6, y: 0, w: 4, h: 5 }] },
    { id: "bad", name: "Bad", kind: "bad", rects: [{ x: 0, y: 5, w: 3, h: 2 }] },
    { id: "vae", name: "Værelse", kind: "vaerelse", rects: [{ x: 3, y: 5, w: 7, h: 2 }] },
  ],
};
const prices = priceList();
// Local kr/m² rises linearly from 20.000 (q=0) to 40.000 (q=1).
const ppmAt = (q: number) => 20_000 + 20_000 * q;

describe("price list", () => {
  it("overrides replace the standard price", () => {
    expect(priceList({ gulv: 500 }).gulv.price).toBe(500);
    expect(priceList().gulv.price).toBe(650);
  });
});

describe("costs", () => {
  it("room work is priced per m² or per piece", () => {
    const l = costLines(plan, plan, { ...EMPTY_SELECTION, rooms: { kok: ["koekken"], stue: ["gulv"] } }, prices);
    expect(l.find((x) => x.key === "koekken")!.amount).toBe(95_000);
    expect(l.find((x) => x.key === "gulv")!.amount).toBe(650 * 30);
    expect(l.find((x) => x.key === "affald")).toBeTruthy();
  });
  it("removing a wall is charged per metre", () => {
    const after = mergeRooms(plan, "stue", "kok", "alrum");
    const l = costLines(plan, after, EMPTY_SELECTION, prices);
    expect(l.find((x) => x.key === "vaeg_ned")!.qty).toBe(5);
    expect(l.find((x) => x.key === "ingenioer")).toBeUndefined();
  });
  it("a load-bearing wall adds beam, engineer and permit, and they cannot be skipped", () => {
    const key = innerWalls(plan).find((w) => w.rooms.includes("stue") && w.rooms.includes("kok"))!.key;
    const before = { ...plan, bearing: { [key]: "måske" as const } };
    const after = mergeRooms(before, "stue", "kok", "alrum");
    const l = costLines(before, after, EMPTY_SELECTION, prices);
    expect(l.filter((x) => x.mandatory).map((x) => x.key).sort()).toEqual(["ingenioer", "tilladelse", "vaeg_baerende"]);
  });
  it("K2/K3 from the condition report are mandatory lines", () => {
    const l = costLines(plan, plan, EMPTY_SELECTION, prices, [
      { id: "1", grade: "K3", text: "Utæt tag", cost: 80_000, included: true },
      { id: "2", grade: "K1", text: "Slidt fuge", cost: 2_000, included: false },
    ]);
    expect(total(l)).toBe(80_000 + 12_000);
    expect(l[0].mandatory).toBe(true);
  });
});

describe("value", () => {
  it("as-is value follows the condition, full renovation sits at the top", () => {
    const v = valueAfter(ppmAt, "slidt", 70, 70, EMPTY_SELECTION, false, false);
    expect(v.asIs.mid).toBeCloseTo(26_000 * 70);
    expect(v.full.mid).toBeCloseTo(37_000 * 70);
    expect(v.after.mid).toBeCloseTo(v.asIs.mid);
  });
  it("kitchen + bath close their share of the gap", () => {
    const v = valueAfter(ppmAt, "slidt", 70, 70, { ...EMPTY_SELECTION, rooms: { kok: ["koekken"], bad: ["bad"] } }, false, false);
    expect(v.after.mid - v.asIs.mid).toBeCloseTo((37_000 - 26_000) * 70 * 0.44, 0);
  });
  it("never above the local top", () => {
    const all = { ...EMPTY_SELECTION, rooms: { a: ["koekken", "bad", "gulv", "maling", "doere"] }, home: { vinduer: 6, el: 1, vvs: 1, isolering: 1 } };
    const v = valueAfter(ppmAt, "renoveringskraevende", 70, 70, all, true, true);
    expect(v.after.mid).toBeLessThanOrEqual(v.full.high);
  });
});

describe("suggestions", () => {
  const s = suggest({ plan, prices, ppmAt, condition: "slidt", yearBuilt: 1935, isFlat: true, energyLabel: "F", rooms: 2 });
  it("suggests the køkkenalrum and flags a possibly load-bearing wall in an old flat", () => {
    const a = s.find((x) => x.id.startsWith("alrum"))!;
    expect(a).toBeTruthy();
    expect(a.flags.join(" ")).toMatch(/bærende/);
    expect(a.cost.high).toBeGreaterThan(a.cost.low);
  });
  it("every suggestion has a verdict that matches its numbers", () => {
    for (const x of s) {
      if (x.verdict === "god") expect(x.value.low).toBeGreaterThanOrEqual(x.cost.mid);
      if (x.verdict === "dårlig") expect(x.value.mid).toBeLessThan(x.cost.mid);
    }
  });
  it("a cheap area makes an expensive kitchen a bad idea", () => {
    const flat = (q: number) => 10_000 + 1_000 * q;
    const k = suggest({ plan, prices, ppmAt: flat, condition: "middel", isFlat: false }).find((x) => x.id.startsWith("koekken"))!;
    expect(k.verdict).toBe("dårlig");
  });
});

describe("rent rules", () => {
  it("built after 1991 is free rent", () => {
    expect(rentRules({ yearBuilt: 2005, kind: "ejerlejlighed" }).regime).toBe("fri");
  });
  it("old building with 7+ homes is cost-based and the market rent is not allowed", () => {
    const r = rentRules({ yearBuilt: 1932, unitsInProperty: 24, kind: "ejerlejlighed", improvementCost: 120_000 });
    expect(r.regime).toBe("omkostningsbestemt");
    expect(r.marketAllowed).toBe(false);
    expect(r.improvementSurcharge).toBe(700);
  });
  it("old house with 1 home is 'det lejedes værdi'", () => {
    expect(rentRules({ yearBuilt: 1960, unitsInProperty: 1, kind: "hus" }).regime).toBe("lejedes_vaerdi");
  });
  it("missing year says so instead of guessing", () => {
    const r = rentRules({ kind: "hus" });
    expect(r.regime).toBe("ukendt");
    expect(r.marketAllowed).toBe(false);
  });
});
