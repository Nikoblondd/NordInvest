import { describe, expect, it } from "vitest";
import { applyOps, evaluate, hydrate, lean, planKey, placeReadOpenings, validate, openingSeg, type Direction, type SourceReading } from "./design";
import type { Plan } from "./floorplan";

// 10 × 7 m flat. Entré (2×4) and stue (8×4) on the street side, bad | køkken | værelse at the back.
const base: Plan = {
  source: "ai", openings: [], bearing: {},
  rooms: [
    { id: "entre", name: "Entré", kind: "entre", rects: [{ x: 0, y: 0, w: 2, h: 4 }] },
    { id: "stue", name: "Stue", kind: "stue", rects: [{ x: 2, y: 0, w: 8, h: 4 }] },
    { id: "bad", name: "Bad", kind: "bad", rects: [{ x: 0, y: 4, w: 2, h: 3 }] },
    { id: "kok", name: "Køkken", kind: "koekken", rects: [{ x: 2, y: 4, w: 3, h: 3 }] },
    { id: "vae", name: "Værelse", kind: "vaerelse", rects: [{ x: 5, y: 4, w: 5, h: 3 }] },
  ],
};
const raw = [
  { kind: "dør", room: "entre", x1: 0, y1: 1, x2: 0, y2: 1.9 }, // entrance from the stairwell
  { kind: "dør", room: "entre", x1: 2, y1: 1, x2: 2, y2: 1.9 },
  { kind: "dør", room: "bad", x1: 0.5, y1: 4, x2: 1.3, y2: 4 },
  { kind: "åbning", room: "kok", x1: 2.5, y1: 4, x2: 4.5, y2: 4 },
  { kind: "dør", room: "vae", x1: 6, y1: 4, x2: 6.9, y2: 4 },
  { kind: "vindue", room: "stue", x1: 3, y1: 0.08, x2: 5, y2: 0.08 }, // read a few cm off the wall
  { kind: "vindue", room: "stue", x1: 7, y1: 0, x2: 9, y2: 0 },
  { kind: "vindue", room: "kok", x1: 3, y1: 7, x2: 4.2, y2: 7 },
  { kind: "vindue", room: "vae", x1: 6, y1: 7, x2: 8, y2: 7 },
  { kind: "dør", room: "stue", x1: 4, y1: 2, x2: 5, y2: 2 }, // in the middle of the floor: must be dropped
];
const placed = placeReadOpenings(base, raw);
const reading: SourceReading = { openings: placed.openings, dropped: placed.dropped, doorsKnown: true, windowsKnown: true, fixtures: [], photos: [], labels: [], missing: [] };
const ctx = { bbrArea: 75, reading, isFlat: true, estimated: false };
const before = { ...base, openings: reading.openings };
const dir = (ops: Direction["ops"]): Direction => ({ id: "x", title: "x", idea: "", quality: "", ops, finishes: [], buyerAppeal: "", costWarning: null, figures: [], critique: null });

describe("reading openings", () => {
  it("snaps openings onto walls and drops what is not on one", () => {
    expect(placed.openings.length).toBe(9);
    expect(placed.dropped.length).toBe(1);
    const w = placed.openings.find((o) => o.id === "v6")!;
    expect(openingSeg(base, w)?.y1).toBe(0);
  });
});

describe("applying operations", () => {
  it("rejects operations on rooms that do not exist", () => {
    const a = applyOps(before, [{ op: "use", roomId: "nope", kind: "kontor" }]);
    expect(a.plan).toBeNull();
    expect(a.errors[0]).toMatch(/findes/);
  });
  it("splitting keeps every window on a wall and gives the new part its window", () => {
    const a = applyOps(before, [{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse", newName: "Værelse 2" }]);
    expect(a.plan).not.toBeNull();
    const nid = [...a.newRooms][0];
    expect(a.plan!.openings.filter((o) => o.kind === "vindue" && o.roomId === nid).length).toBe(1);
    expect(a.plan!.openings.filter((o) => o.kind === "vindue").length).toBe(4);
  });
});

describe("validation blocks what cannot be built", () => {
  it("a new bedroom that blocks the only way to another bedroom is blocked", () => {
    const [e] = evaluate(base, [dir([{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse", newName: "Værelse 2", newId: "ny1" }, { op: "door", a: "stue", b: "ny1", at: 1.5, width: 0.9 }])], ctx);
    // The old door to the bedroom now opens into the new bedroom.
    expect(e.report.ok).toBe(false);
    expect(e.plan).toBeNull();
    expect(e.report.blocking.join(" ")).toMatch(/kun nås gennem/);
  });
  it("the same idea with a door moved to the kitchen passes, with conditions", () => {
    const pre = applyOps(before, [{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse", newName: "Værelse 2" }]);
    const nid = [...pre.newRooms][0];
    const old = pre.plan!.openings.find((o) => o.kind === "dør" && openingSeg(pre.plan!, o)?.y1 === 4 && openingSeg(pre.plan!, o)!.x1 >= 6)!;
    const [e] = evaluate(base, [dir([{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse", newName: "Værelse 2" }, { op: "door", a: "stue", b: nid, at: 1.5, width: 0.9 }, { op: "closeDoor", openingId: old.id }, { op: "door", a: "kok", b: "vae", at: 0.5, width: 0.8 }])], ctx);
    expect(e.report.blocking).toEqual([]);
    expect(e.report.ok).toBe(true);
    expect(e.report.conditions.some((c) => c.kind === "redningsåbning")).toBe(true);
    expect(e.report.conditions.some((c) => c.kind === "forening")).toBe(true);
  });
  it("a too narrow door is blocked", () => {
    const [e] = evaluate(base, [dir([{ op: "door", a: "kok", b: "vae", at: 0.5, width: 0.6 }])], ctx);
    expect(e.report.ok).toBe(false);
  });
  it("merging kitchen and living room passes, but the wall type is a condition", () => {
    const [e] = evaluate(base, [dir([{ op: "merge", a: "stue", b: "kok", kind: "alrum", name: "Køkkenalrum" }])], ctx);
    expect(e.report.ok).toBe(true);
    expect(e.report.conditions.some((c) => c.kind === "statik")).toBe(true);
  });
  it("without readable windows a new bedroom is withheld", () => {
    const [e] = evaluate(base, [dir([{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse" }])], { ...ctx, reading: { ...reading, windowsKnown: false } });
    expect(e.report.ok).toBe(false);
    expect(e.report.blocking.join(" ")).toMatch(/dagslys/);
  });
  it("a new use for a room behind the same walls is not withheld for unreadable windows", () => {
    const [e] = evaluate(base, [dir([{ op: "use", roomId: "vae", kind: "kontor" }])], { ...ctx, estimated: true, reading: { ...reading, windowsKnown: false } });
    expect(e.report.blocking.join(" ")).not.toMatch(/dagslys/);
  });
  it("without readable doors any wall change is withheld", () => {
    const [e] = evaluate(base, [dir([{ op: "merge", a: "stue", b: "kok", kind: "alrum" }])], { ...ctx, reading: { ...reading, doorsKnown: false } });
    expect(e.report.ok).toBe(false);
  });
  it("an estimated plan never gets moved walls", () => {
    const [e] = evaluate(base, [dir([{ op: "merge", a: "stue", b: "kok", kind: "alrum" }])], { ...ctx, estimated: true });
    expect(e.report.ok).toBe(false);
  });
  it("a scale that contradicts BBR blocks a new layout, but not finishes", () => {
    const [geo, fin] = evaluate(base, [dir([{ op: "merge", a: "stue", b: "kok", kind: "alrum" }]), dir([])], { ...ctx, bbrArea: 120 });
    expect(geo.report.ok).toBe(false);
    expect(fin.report.ok).toBe(true);
  });
  it("a new wall through a window is refused", () => {
    const a = applyOps(before, [{ op: "split", roomId: "stue", axis: "x", at: 8, newKind: "vaerelse" }]);
    expect(a.errors.join(" ")).toMatch(/rammer et vindue/);
  });
  it("a bedroom under 7 m² is blocked", () => {
    const [e] = evaluate(base, [dir([{ op: "split", roomId: "stue", axis: "x", at: 9.2, newKind: "vaerelse" }])], ctx);
    expect(e.report.blocking.join(" ")).toMatch(/7 m²/);
  });
  it("validate refuses a plan that failed to apply", () => {
    const r = validate(before, applyOps(before, [{ op: "merge", a: "bad", b: "vae" }]), ctx);
    expect(r.ok).toBe(false);
  });
});

describe("lean storage", () => {
  it("a stored design rebuilds the same plans and checks, and is much smaller", () => {
    const ds = [
      dir([{ op: "split", roomId: "stue", axis: "x", at: 6, newKind: "vaerelse", newName: "Værelse 2", newId: "ny1" }, { op: "door", a: "stue", b: "ny1", at: 1.5, width: 0.9 }]),
      { ...dir([{ op: "merge", a: "kok", b: "stue", kind: "koekken" }]), id: "y" },
      { ...dir([]), id: "z" },
    ];
    const full = evaluate(base, ds, ctx);
    const stored = full.map((e, i) => lean(e, i === 2 ? ["Ugyldig operation."] : []));
    const design = { at: "", hash: planKey(base), model: "", reading, concept: { expression: "", palette: "", materials: "", light: "" }, directions: stored, ctx: { bbrArea: 75, isFlat: true, estimated: false }, recommendedId: null, status: "klar" as const, withheld: [], approved: null, visuals: [] };
    const back = hydrate(design, base);
    expect(back.map((e) => e.report.ok)).toEqual([full[0].report.ok, full[1].report.ok, false]);
    expect(planKey(back[1].plan)).toBe(planKey(full[1].plan));
    expect(back[2].report.blocking[0]).toBe("Ugyldig operation.");
    expect(stored.map((d) => d.ok)).toEqual([full[0].report.ok, full[1].report.ok, false]);
    expect(JSON.stringify(stored).length).toBeLessThan(JSON.stringify(full).length / 3);
  });
});
