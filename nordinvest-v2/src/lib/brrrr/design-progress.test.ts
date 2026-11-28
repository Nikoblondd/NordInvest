import { describe, expect, it } from "vitest";
import { progressOf } from "./design-progress";

describe("architect progress from the answer so far", () => {
  it("nothing yet", () => expect(progressOf("")).toEqual({ phase: null, titles: [] }));
  it("reading the plan and photos", () => expect(progressOf('{"reading":{"openings":[').phase).toBe("reading"));
  it("writing the concept", () => expect(progressOf('{"reading":{},"concept":{"expression":"Lys').phase).toBe("concept"));
  it("counts only finished titles, with escapes", () => {
    const s = '{"reading":{"photos":[{"title":"ikke et forslag"}]},"concept":{},"directions":[{"id":"a","title":"Nyt \\"alrum\\""},{"id":"b","title":"Ekstra vær';
    expect(progressOf(s)).toEqual({ phase: "directions", titles: ['Nyt "alrum"'] });
  });
});
