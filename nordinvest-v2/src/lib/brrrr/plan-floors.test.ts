import { describe, expect, it } from "vitest";
import { chosenFor, drawingFloors, drawingFor, firstFloor, floorOfLabel, isStandIn } from "./plan-floors";
import { simplePlan } from "./floorplan";

describe("floorOfLabel", () => {
  it("reads the floor printed on Danish broker drawings", () => {
    expect(floorOfLabel("1. sal")).toBe(1);
    expect(floorOfLabel("2.sal")).toBe(2);
    expect(floorOfLabel("1. etage")).toBe(1);
    expect(floorOfLabel("Kælder")).toBe(-1);
    expect(floorOfLabel("Kaelder")).toBe(-1);
    expect(floorOfLabel("Stueplan")).toBe(0);
    expect(floorOfLabel("Stueetage")).toBe(0);
    expect(floorOfLabel("Stue etage")).toBe(0);
    expect(floorOfLabel("Underetage")).toBe(-1);
  });
  it("gives no floor when it cannot tell, or when one drawing shows two floors", () => {
    expect(floorOfLabel(null)).toBeNull();
    expect(floorOfLabel("")).toBeNull();
    expect(floorOfLabel("Plantegning")).toBeNull();
    expect(floorOfLabel("Tagetage")).toBeNull();
    expect(floorOfLabel("Stueplan og 1. sal")).toBeNull();
    // A room called "Stue" is not the ground floor.
    expect(floorOfLabel("Stue")).toBeNull();
  });
});

// Kyndbyvej 36: Boligsiden lists the "1. sal" drawing first and the "Kælder" drawing second.
const SAL = "https://images.boligsiden.dk/a/1-sal.webp";
const KLD = "https://images.boligsiden.dk/a/kaelder.webp";

describe("drawing per floor (Kyndbyvej 36)", () => {
  const floors = drawingFloors([SAL, KLD], { [SAL]: 1, [KLD]: -1 }, "hus");

  it("never shows another floor's drawing on the ground floor", () => {
    // Before: the ground floor fell back to the first drawing, which is labelled "1. sal".
    expect(drawingFor(0, null, [SAL, KLD], floors)).toBeNull();
  });
  it("each floor shows the drawing labelled with it", () => {
    expect(drawingFor(1, null, [SAL, KLD], floors)).toBe(SAL);
    expect(drawingFor(-1, null, [SAL, KLD], floors)).toBe(KLD);
  });
  it("ignores a stored choice that is labelled with another floor (the kælder drawing saved as the ground floor's)", () => {
    expect(drawingFor(0, KLD, [SAL, KLD], floors)).toBeNull();
    expect(drawingFor(-1, KLD, [SAL, KLD], floors)).toBe(KLD);
  });
  it("keeps the member's own upload and unlabelled choices", () => {
    expect(drawingFor(0, "/api/projekter/x/plantegning/billede?k=1", [SAL, KLD], floors)).toBe("/api/projekter/x/plantegning/billede?k=1");
    expect(drawingFor(2, "https://x/unlabelled.png", [SAL, KLD], floors)).toBe("https://x/unlabelled.png");
  });
  it("opens on the lowest floor above ground that has a drawing", () => {
    expect(firstFloor([SAL, KLD], floors, null)).toBe(1);
    expect(firstFloor([SAL, KLD], floors, KLD)).toBe(1);
  });
});

describe("drawingFloors", () => {
  it("a home with one unlabelled drawing uses it for the ground floor", () => {
    expect(drawingFloors(["a"], {}, "hus")).toEqual({ a: 0 });
    expect(drawingFloors(["a"], undefined, "hus")).toEqual({ a: 0 });
  });
  it("several unlabelled drawings get no floor: the member picks", () => {
    expect(drawingFloors(["a", "b"], { a: null, b: null }, "hus")).toEqual({});
  });
  it("a flat's drawing is its ground floor whatever storey the flat is on", () => {
    expect(drawingFloors(["a"], { a: 3 }, "lejlighed")).toEqual({ a: 0 });
    expect(drawingFloors(["a", "b"], { a: 4, b: 5 }, "lejlighed")).toEqual({ a: 0, b: 1 });
  });
});

describe("chosenFor and stand-in plans", () => {
  it("reads the ground floor from imageUrl and other floors from floorImages", () => {
    const plan = { imageUrl: "g", floorImages: { "1": { url: "s" } } };
    expect(chosenFor(plan, 0)).toBe("g");
    expect(chosenFor(plan, 1)).toBe("s");
    expect(chosenFor(plan, -1)).toBeNull();
  });
  it("knows the plan made from the area alone", () => {
    expect(isStandIn(simplePlan(56, 3))).toBe(true);
    expect(isStandIn({ rooms: [], openings: [], bearing: {}, source: "tegnet" })).toBe(false);
    expect(isStandIn(null)).toBe(false);
  });
});
