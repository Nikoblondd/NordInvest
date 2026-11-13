import { describe, expect, it } from "vitest";
import { checkPlan, counts, ideas, layoutPremium, planHash } from "./architect";
import { priceList, valueAfter, EMPTY_SELECTION } from "./renovation";
import type { Plan } from "./floorplan";

// 10 × 8 m flat: stue (5×5), værelse (5×5), køkken (5×3), bad (2×3), værksted (3×3) in the middle row.
const plan: Plan = {
  source: "tegnet", openings: [], bearing: {},
  rooms: [
    { id: "s", name: "Stue", kind: "stue", rects: [{ x: 0, y: 0, w: 5, h: 5 }] },
    { id: "v", name: "Værelse", kind: "vaerelse", rects: [{ x: 5, y: 0, w: 5, h: 5 }] },
    { id: "k", name: "Køkken", kind: "koekken", rects: [{ x: 0, y: 5, w: 5, h: 3 }] },
    { id: "b", name: "Bad", kind: "bad", rects: [{ x: 5, y: 5, w: 2, h: 3 }] },
    { id: "w", name: "Værksted", kind: "andet", rects: [{ x: 7, y: 5, w: 3, h: 3 }] },
  ],
};
const ctx = { isFlat: false, movedBath: false, movedKitchen: false };
const prices = priceList();

describe("architect", () => {
  it("the plan as it is has no issues", () => {
    expect(checkPlan(plan, plan, ctx)).toEqual([]);
  });
  it("a new bedroom under 7 m² is an error with a fix", () => {
    const after: Plan = { ...plan, rooms: [...plan.rooms.filter((r) => r.id !== "w"), { id: "w", name: "Værelse", kind: "vaerelse", rects: [{ x: 7, y: 5, w: 3, h: 2 }] }, { id: "x", name: "Depot", kind: "depot", rects: [{ x: 7, y: 7, w: 3, h: 1 }] }] };
    const i = checkPlan(plan, after, ctx).find((x) => x.id === "lille-w");
    expect(i?.level).toBe("fejl");
    expect(i?.fix).toMatchObject({ kind: "kind", to: "kontor" });
  });
  it("a room without an outer wall cannot be a living room", () => {
    const inner: Plan = { ...plan, rooms: [...plan.rooms, { id: "i", name: "Midt", kind: "vaerelse" as const, rects: [{ x: 2, y: 2, w: 3, h: 3 }] }].map((r) => r.id === "s" ? { ...r, rects: [{ x: 0, y: 0, w: 5, h: 2 }, { x: 0, y: 2, w: 2, h: 3 }] } : r) };
    expect(checkPlan(plan, inner, ctx).some((x) => x.id === "vindue-i" && x.level === "fejl")).toBe(true);
    expect(checkPlan(plan, inner, { ...ctx, isFlat: true }).find((x) => x.id === "vindue-i")?.level).toBe("advarsel");
  });
  it("a new bath away from the drains needs the moved-bath cost", () => {
    const after: Plan = { ...plan, rooms: plan.rooms.map((r) => (r.id === "v" ? { ...r, kind: "bad" as const, name: "Bad 2" } : r)) };
    const i = checkPlan(plan, after, ctx).find((x) => x.id === "afloeb-v");
    expect(i?.fix).toMatchObject({ kind: "flag", key: "movedBath" });
    expect(checkPlan(plan, after, { ...ctx, movedBath: true }).some((x) => x.id === "afloeb-v")).toBe(false);
  });
  it("no kitchen after is an error", () => {
    const after: Plan = { ...plan, rooms: plan.rooms.map((r) => (r.id === "k" ? { ...r, kind: "vaerelse" as const } : r)) };
    expect(checkPlan(plan, after, ctx).some((x) => x.id === "intet-koekken")).toBe(true);
  });
  it("the workshop can become a bedroom and the value matches the value model", () => {
    const list = ideas(plan, plan, { prices, value: 2_000_000, isFlat: false });
    const v = list.find((s) => s.id === "arch-vaerelse-w")!;
    expect(v).toBeTruthy();
    const pct = layoutPremium(counts(plan), { ...counts(plan), bedrooms: 2 }, 80);
    expect(v.value.mid).toBeCloseTo(2_000_000 * pct);
    const va = valueAfter(() => 25_000, "middel", 80, 80, EMPTY_SELECTION, false, false, 0.08, { layoutPct: pct });
    expect(va.after.mid - va.asIs.mid).toBeCloseTo(va.asIs.mid * pct);
  });
  it("premium is bounded and symmetric", () => {
    const c = { bedrooms: 1, baths: 1, kitchens: 1 };
    expect(layoutPremium(c, { ...c, bedrooms: 2 }, 80)).toBeCloseTo(-layoutPremium({ ...c, bedrooms: 2 }, c, 80));
    expect(layoutPremium({ ...c, bedrooms: 0 }, { ...c, bedrooms: 9, baths: 5 }, 300)).toBeLessThanOrEqual(0.12);
  });
  it("hash changes with the plan", () => {
    expect(planHash(plan, {}, "slidt")).not.toBe(planHash({ ...plan, rooms: plan.rooms.slice(1) }, {}, "slidt"));
  });
});

describe("value with an anchor", () => {
  it("anchored full value weighs in the renovated kr/m² and keeps a narrow band", () => {
    const v = valueAfter((q) => 20_000 + q * 10_000, "slidt", 70, 70, { ...EMPTY_SELECTION, rooms: { k: ["koekken"] } }, false, false, 0.12, { anchorPpm: 32_000, anchorSource: "test" });
    expect(v.anchored).toBe(true);
    // Estimates: erfaringstal 20 %, listings 32.000/23.000 − 1 = 39 %, spread 28.500/23.000 − 1 = 24 %: the median.
    expect(v.full.mid / v.asIs.mid - 1).toBeCloseTo(28_500 / 23_000 - 1, 3);
    expect((v.after.high - v.after.low) / v.after.mid).toBeLessThan(0.2);
  });
});
