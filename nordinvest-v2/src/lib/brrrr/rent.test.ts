/*
 * The rent after renovation is compared with the rent before on the same footing: same rent
 * level, same caution. Work never makes the rent fall.
 */
import { describe, expect, it } from "vitest";
import { derive } from "./model";
import { newProject } from "./project";
import { EMPTY_SELECTION, priceList } from "./renovation";
import type { Plan } from "./floorplan";

const plan: Plan = {
  source: "tegnet", openings: [], bearing: {},
  rooms: [
    { id: "stue", name: "Stue", kind: "stue", rects: [{ x: 0, y: 0, w: 6, h: 5 }] },
    { id: "kok", name: "Køkken", kind: "koekken", rects: [{ x: 6, y: 0, w: 4, h: 5 }] },
    { id: "bad", name: "Bad", kind: "bad", rects: [{ x: 0, y: 5, w: 3, h: 2 }] },
    { id: "vae", name: "Værelse", kind: "vaerelse", rects: [{ x: 3, y: 5, w: 7, h: 2 }] },
  ],
};

function project(rooms: Record<string, string[]>, obs = false) {
  const p = newProject("t1", { id: "m", name: "M" }, {
    url: "https://x", address: "Testvej 1, 3630 Jægerspris", zip: "3630", city: "Jægerspris", price: 1_500_000, area: 64, rooms: 3,
    yearBuilt: 1962, type: "hus", rawType: "villa", lat: 55.8, lon: 11.9, images: [], floorPlanImages: [], monthlyExpense: null, energyLabel: null, bfe: null, daysOnMarket: null, priorSales: [],
  } as never);
  return {
    ...p,
    bbr: null,
    plan: { ...p.plan, keep: true, before: plan, after: plan },
    selection: { ...EMPTY_SELECTION, rooms },
    rent: { suggested: null, ppmMonth: 95, source: "postnummer", ruling: null },
    rentObservations: obs ? [{ id: "o1", label: "2 vær.", area: 60, rent: 6000 }] : [],
  };
}

describe("rent before and after renovation", () => {
  it("painting only: the rent after is not below the rent before", () => {
    const r = derive(project({ stue: ["maling"] }), priceList()).rent;
    expect(r.ruling.marketAllowed).toBe(true);
    expect(r.before).not.toBeNull();
    expect(r.after!.low).toBeGreaterThanOrEqual(r.before!.low);
    expect(r.after!.mid).toBeGreaterThanOrEqual(r.before!.mid);
    expect(r.used!).toBeGreaterThanOrEqual(r.before!.low);
  });
  it("a new kitchen and bath lift the rent by their share", () => {
    const r = derive(project({ kok: ["koekken"], bad: ["bad"] }), priceList()).rent;
    expect(r.workPct).toBeCloseTo(0.1);
    expect(r.after!.mid).toBeGreaterThan(r.before!.mid * 1.08);
  });
  it("no work: before and after are the same", () => {
    const r = derive(project({}), priceList()).rent;
    expect(r.after).toEqual(r.before);
  });
  it("with own rental ads, both sides use them", () => {
    const r = derive(project({ kok: ["koekken"] }, true), priceList()).rent;
    expect(r.after!.mid).toBeGreaterThan(r.before!.mid);
    expect(r.used).toBe(r.after!.mid);
  });
});
