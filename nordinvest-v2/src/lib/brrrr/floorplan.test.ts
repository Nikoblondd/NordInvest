import { describe, expect, it } from "vitest";
import { adjacent, floorsIn, onFloor, withFloor, areaCheck, diffPlans, fitToBbr, innerWalls, mergeRooms, moveWall, planArea, roomArea, scalePlan, sharedLength, splitRoom, walls, type Plan } from "./floorplan";

// 10 × 6 m flat: stue (6×4) | køkken (4×4) on top, bad (3×2) | værelse (7×2) below.
const plan: Plan = {
  source: "tegnet", openings: [], bearing: {},
  rooms: [
    { id: "stue", name: "Stue", kind: "stue", rects: [{ x: 0, y: 0, w: 6, h: 4 }] },
    { id: "kok", name: "Køkken", kind: "koekken", rects: [{ x: 6, y: 0, w: 4, h: 4 }] },
    { id: "bad", name: "Bad", kind: "bad", rects: [{ x: 0, y: 4, w: 3, h: 2 }] },
    { id: "vae", name: "Værelse", kind: "vaerelse", rects: [{ x: 3, y: 4, w: 7, h: 2 }] },
  ],
};

describe("areas", () => {
  it("room and plan area", () => {
    expect(roomArea(plan.rooms[0])).toBe(24);
    expect(planArea(plan)).toBe(60);
  });
});

describe("walls", () => {
  it("finds the inner walls once each", () => {
    const iw = innerWalls(plan);
    // stue|køkken 4 m, stue|bad 3 m, stue|værelse 3 m, køkken|værelse 4 m, bad|værelse 2 m
    expect(iw.reduce((s, w) => s + w.length, 0)).toBeCloseTo(16);
    expect(sharedLength(plan, "stue", "kok")).toBeCloseTo(4);
    expect(adjacent(plan, "bad", "kok")).toBe(false);
  });
  it("outer walls make the 32 m perimeter", () => {
    expect(walls(plan).filter((w) => w.outer).reduce((s, w) => s + w.length, 0)).toBeCloseTo(32);
  });
});

describe("editing", () => {
  it("merging stue and køkken removes their wall and keeps the m²", () => {
    const m = mergeRooms(plan, "stue", "kok", "alrum");
    expect(m.rooms).toHaveLength(3);
    expect(planArea(m)).toBe(60);
    expect(sharedLength(m, "stue", "kok")).toBe(0);
    expect(walls(m).some((w) => w.x1 === 6 && w.x2 === 6 && w.y1 === 0 && w.y2 === 4)).toBe(false);
    const d = diffPlans(plan, m);
    expect(d.removedWalls.reduce((s, w) => s + w.length, 0)).toBeCloseTo(4);
    expect(d.changedRooms).toEqual(["stue"]);
    expect(d.untouchedRooms.sort()).toEqual(["bad", "vae"]);
  });
  it("splitting a room adds a wall and a room, same m²", () => {
    const { plan: s, newRoomId } = splitRoom(plan, "stue", 0, "x", 3);
    expect(newRoomId).toBeTruthy();
    expect(s.rooms).toHaveLength(5);
    expect(planArea(s)).toBe(60);
    expect(diffPlans(plan, s).newWalls.reduce((a, w) => a + w.length, 0)).toBeCloseTo(4);
  });
  it("cannot split at the very edge", () => {
    expect(splitRoom(plan, "stue", 0, "x", 0.2).newRoomId).toBeNull();
  });
  it("moving the stue|køkken wall moves m² between them", () => {
    const w = innerWalls(plan).find((x) => x.rooms.includes("stue") && x.rooms.includes("kok"))!;
    const m = moveWall(plan, w.key, 7);
    expect(roomArea(m.rooms.find((r) => r.id === "stue")!)).toBe(28);
    expect(roomArea(m.rooms.find((r) => r.id === "kok")!)).toBe(12);
    expect(planArea(m)).toBe(60);
  });
  it("refuses to make a room thinner than 60 cm", () => {
    const w = innerWalls(plan).find((x) => x.rooms.includes("stue") && x.rooms.includes("kok"))!;
    expect(moveWall(plan, w.key, 9.8)).toBe(plan);
  });
});

describe("BBR check", () => {
  it("accepts inner area a little under BBR", () => {
    expect(areaCheck(plan, 65).ok).toBe(true);
  });
  it("flags a plan that is bigger than BBR", () => {
    expect(areaCheck(plan, 50).ok).toBe(false);
  });
  it("flags missing rooms", () => {
    expect(areaCheck(plan, 90).ok).toBe(false);
  });
  it("fit to BBR scales the plan to BBR minus walls", () => {
    const k = fitToBbr(plan, 100, 0.08);
    expect(planArea(scalePlan(plan, k))).toBeCloseTo(92, 6);
  });
});

import { overlapArea, resolveOverlaps, subtractAll } from "./floorplan";
describe("shapes without overlap", () => {
  it("drawing over a room keeps only the free floor", () => {
    const parts = subtractAll({ x: 0, y: 0, w: 6, h: 4 }, [{ x: 0, y: 0, w: 3, h: 4 }]);
    expect(parts).toEqual([{ x: 3, y: 0, w: 3, h: 4 }]);
  });
  it("an L-shape around a room gives two parts and the same area", () => {
    const parts = subtractAll({ x: 0, y: 0, w: 5, h: 5 }, [{ x: 3, y: 3, w: 2, h: 2 }]);
    expect(parts.reduce((s, q) => s + q.w * q.h, 0)).toBeCloseTo(21);
  });
  it("resolveOverlaps lets the small room keep its floor", () => {
    const p = { source: "ai" as const, openings: [], bearing: {}, rooms: [
      { id: "s", name: "Stue", kind: "stue" as const, rects: [{ x: 0, y: 0, w: 6, h: 5 }] },
      { id: "g", name: "Gang", kind: "gang" as const, rects: [{ x: 0, y: 4, w: 6, h: 1.1 }] },
    ] };
    expect(overlapArea(p)).toBeCloseTo(6);
    const q = resolveOverlaps(p);
    expect(overlapArea(q)).toBe(0);
    expect(q.rooms.find((r) => r.id === "g")!.rects[0].h).toBeCloseTo(1.1);
    expect(q.rooms.find((r) => r.id === "s")!.rects[0].h).toBeCloseTo(4);
  });
});

describe("floors", () => {
  const r = (id: string, x: number, floor?: number) => ({ id, name: id, kind: "vaerelse" as const, rects: [{ x, y: 0, w: 3, h: 3 }], ...(floor === undefined ? {} : { floor }) });
  const plan = { rooms: [r("a", 0), r("b", 3), r("c", 0, 1), r("d", 3, 1)], openings: [], bearing: {}, source: "tegnet" as const };
  it("keeps the floors apart: no overlap, walls per floor, area adds up", () => {
    expect(overlapArea(plan)).toBe(0);
    const inner = innerWalls(plan);
    expect(inner).toHaveLength(2);
    expect(new Set(inner.map((w) => w.key)).size).toBe(2);
    expect(planArea(plan)).toBe(36);
    expect(floorsIn(plan)).toEqual([0, 1]);
  });
  it("edits one floor without touching the other", () => {
    const sub = onFloor(plan, 1);
    expect(sub.rooms.map((x) => x.id)).toEqual(["c", "d"]);
    const next = withFloor(plan, 1, { ...sub, rooms: [...sub.rooms, r("e", 6)] });
    expect(onFloor(next, 0).rooms.map((x) => x.id)).toEqual(["a", "b"]);
    expect(onFloor(next, 1).rooms.map((x) => x.id).sort()).toEqual(["c", "d", "e"]);
    expect(resolveOverlaps(next).rooms).toHaveLength(5);
  });
});

describe("simplePlan", () => {
  it("covers the official area with the usual rooms", async () => {
    const { simplePlan, planArea } = await import("./floorplan");
    const p = simplePlan(100, 4);
    expect(Math.abs(planArea(p) - 100)).toBeLessThan(1.5);
    expect(p.rooms.filter((r) => r.kind === "vaerelse")).toHaveLength(3);
    expect(p.rooms.some((r) => r.kind === "koekken") && p.rooms.some((r) => r.kind === "bad")).toBe(true);
  });
});
