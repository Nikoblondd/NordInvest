import { describe, expect, it } from "vitest";
import { appraise, type AppraisalInput } from "./appraisal";

const base: AppraisalInput = { base: { low: 1_800_000, mid: 2_000_000, high: 2_200_000 }, nSales: 14, confidence: "høj", condition: "middel", report: { items: [] }, associationShare: null, papersRead: true, isFlat: true, planDrawn: true, own: null, asking: 2_300_000 };
const item = (grade: "K2" | "K3", cost: number, included = true) => ({ id: grade + cost, grade, text: "", cost, included });

describe("appraise", () => {
  it("with nothing particular the value is the comparable-sales value", () => {
    const a = appraise(base)!;
    expect(a.value).toEqual(base.base);
    expect(a.lines).toHaveLength(0);
    expect(a.overAsking).toBe(300_000);
    expect(a.confidence).toBe("høj");
  });
  it("deducts K3 in full, K2 by half, and the association's decided work", () => {
    const a = appraise({ ...base, report: { items: [item("K3", 100_000), item("K2", 60_000), item("K2", 40_000, false)] }, associationShare: 85_000 })!;
    expect(a.lines.map((l) => [l.id, l.amount])).toEqual([["k3", -100_000], ["k2", -30_000], ["forening", -85_000]]);
    expect(a.value.mid).toBe(1_785_000);
    expect(a.value.low).toBe(1_585_000);
  });
  it("does not count damage twice on a home already valued as worn", () => {
    const a = appraise({ ...base, condition: "slidt", report: { items: [item("K3", 100_000), item("K2", 60_000)] } })!;
    expect(a.lines.map((l) => l.amount)).toEqual([-50_000, -15_000]);
  });
  it("takes the member's own adjustment, lists what is not seen, and lowers the confidence", () => {
    const a = appraise({ ...base, report: null, papersRead: false, own: 50_000, ownNote: "Altan mod syd" })!;
    expect(a.value.mid).toBe(2_050_000);
    expect(a.lines[0]).toMatchObject({ id: "egen", note: "Altan mod syd" });
    expect(a.notSeen.length).toBeGreaterThanOrEqual(3);
    expect(a.confidence).toBe("middel");
    expect(appraise({ ...base, base: null })).toBeNull();
  });
});
