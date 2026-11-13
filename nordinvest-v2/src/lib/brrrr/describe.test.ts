import { describe, expect, it } from "vitest";
import { parseWork } from "./describe";
import type { Plan } from "./floorplan";

const r = (id: string, kind: string, x: number) => ({ id, name: id, kind: kind as never, rects: [{ x, y: 0, w: 4, h: 4 }] });
const plan: Plan = { rooms: [r("k", "koekken", 0), r("s", "stue", 4), r("v", "vaerelse", 8), r("b", "bad", 12)], openings: [], bearing: {}, source: "tegnet" };

describe("parseWork", () => {
  it("turns plain Danish into ticked work", () => {
    const p = parseWork("Jeg vil male alle vægge, skifte gulvet og sætte et nyt køkken ind. Nyt bad også.", plan);
    expect(p.rooms.k).toEqual(expect.arrayContaining(["koekken", "maling"]));
    expect(p.rooms.s).toEqual(expect.arrayContaining(["maling", "gulv"]));
    expect(p.rooms.b).toContain("bad");
    expect(p.understood).toEqual(expect.arrayContaining(["Nyt køkken", "Nyt bad", "Maling af hele boligen", "Nye gulve"]));
  });
  it("slibning when no new floor is mentioned; whole-home work with quantities", () => {
    const p = parseWork("slibe gulvene, nye vinduer og ny el", plan);
    expect(p.rooms.s).toContain("gulvslib");
    expect(p.home.vinduer).toBeGreaterThanOrEqual(4);
    expect(p.home.el).toBe(1);
  });
  it("says what it cannot do instead of guessing", () => {
    const p = parseWork("tilføje et badeværelse og nyt tag", { ...plan, rooms: plan.rooms.filter((x) => x.kind !== "bad") });
    expect(p.rooms.b).toBeUndefined();
    expect(p.notes.join(" ")).toMatch(/intet bad/);
    expect(p.notes.join(" ")).toMatch(/tag/);
  });
});

describe("parseWork wording", () => {
  it("'have renoveret' is a verb, not a garden", () => {
    expect(parseWork("Jeg vil gerne have renoveret køkkenet", plan).notes).toEqual([]);
  });
});
