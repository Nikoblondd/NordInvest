import { describe, expect, it } from "vitest";
import type { DocReview } from "./checklist";
import { collectEntries, findFordelingstal, groupByCode, numbersGrounded, parseAmounts, parseFordelingstal, parseYears, shareOf, summarize, type Match } from "./summary";

const doc = (id: string, type: string, title: string, facts: DocReview["facts"], risks: DocReview["risks"] = []): DocReview =>
  ({ id, name: `${id}.pdf`, pages: 10, at: "2026-11-01", type, title, summary: "", facts, risks, rental: null, questions: [] });

const referat = doc("a", "referat", "Referat, generalforsamling 2026", [], [
  { level: "hoej", title: "Nyt tag vedtaget", detail: "Generalforsamlingen vedtog nyt tag i 2027 for 2,1 mio. kr.", page: 4, quote: "Udskiftning af tag i 2027 til 2,1 mio. kr. blev vedtaget" },
  { level: "middel", title: "Fællesudgifter stiger", detail: "Fællesudgiften stiger til 1.850 kr. pr. md. fra 2027.", page: 5, quote: null },
]);
const budget = doc("b", "budget", "Budget 2027", [{ label: "Tagudskiftning", value: "1.500.000 kr. i 2027", page: 2 }, { label: "Samlet fordelingstal", value: "10.000", page: 3 }]);
const salg = doc("c", "salgsopstilling", "Salgsopstilling", [{ label: "Fordelingstal", value: "412/10.000", page: 1 }]);

const match: Match = {
  sager: [
    { poster: ["d1.r1", "d2.f1"], titel: "Nyt tag", type: "vedtaget_arbejde", status: "vedtaget", niveau: "hoej", beloeb: "d1.r1#0", fordeles: true, aar: 2027, forklaring: "Ejerne skal betale for det nye tag efter fordelingstal." },
    { poster: ["d1.r2"], titel: "Fællesudgifter stiger", type: "faellesudgift", status: "vedtaget", niveau: "middel", beloeb: "d1.r2#0", fordeles: false, aar: 2027, forklaring: "Din månedlige udgift stiger." },
  ],
  modsigelser: [{ type: "beloeb", a: "d1.r1#0", b: "d2.f1#0", poster: ["d1.r1", "d2.f1"], forklaring: "Budgettet har et lavere beløb end det vedtagne." }],
};

describe("parsing", () => {
  it("reads Danish amounts", () => {
    expect(parseAmounts("nyt tag til 2,1 mio. kr. i 2027").map((a) => a.value)).toEqual([2_100_000]);
    expect(parseAmounts("45.000 kr. og kr. 2.492.735,40 samt 600 t.kr.").map((a) => a.value)).toEqual([45_000, 2_492_735.4, 600_000]);
    expect(parseAmounts("1.850 kr. pr. md.")[0]).toMatchObject({ value: 1850, per: "md" });
    expect(parseAmounts("800.000 kr. om året")[0].per).toBe("aar");
    expect(parseAmounts("50 kr. pr. fordelingstal")[0].per).toBe("fordelingstal");
    expect(parseAmounts("stigning på 55% fra 2024")).toEqual([]);
  });
  it("reads years but not amounts", () => {
    expect(parseYears("vedtaget 1.6.2024, udføres 2027 for 2.025 kr. og 2030 kr.")).toEqual([2024, 2027]);
  });
  it("reads fordelingstal", () => {
    expect(parseFordelingstal("412/10.000")).toEqual({ taeller: 412, naevner: 10000 });
    expect(parseFordelingstal("668 af i alt 1869")).toEqual({ taeller: 668, naevner: 1869 });
    expect(parseFordelingstal("fordelingstal 412")).toBeNull();
  });
  it("checks that numbers in prose exist in the sources", () => {
    expect(numbersGrounded("Taget koster 2,1 mio. kr. i 2027", "nyt tag 2027 til 2,1 mio. kr.")).toBe(true);
    expect(numbersGrounded("Taget koster 3,4 mio. kr.", "nyt tag 2027 til 2,1 mio. kr.")).toBe(false);
  });
});

describe("fordelingstal", () => {
  it("takes the flat's number from the salgsopstilling", () => {
    const { basis } = findFordelingstal(collectEntries([referat, budget, salg]));
    expect(basis).toMatchObject({ taeller: 412, naevner: 10000 });
    expect(basis!.taellerKilde).toMatchObject({ docId: "c", page: 1 });
  });
  it("never takes the turnout at a meeting as the flat's number", () => {
    const r = doc("r", "referat", "Referat", [{ label: "Fordelingstal repræsenteret", value: "3.691/6.535", page: 3 }]);
    const { basis, note } = findFordelingstal(collectEntries([r]));
    expect(basis).toBeNull();
    expect(note).toMatch(/står ikke/);
    expect(findFordelingstal(collectEntries([r]), { taeller: 100 }).basis).toMatchObject({ taeller: 100, naevner: 6535, taellerKilde: "bruger" });
  });
  it("shows the calculation", () => {
    expect(shareOf(2_100_000, { taeller: 412, naevner: 10_000 })).toEqual({ amount: 86_520, calc: "2.100.000 kr. × 412/10.000 = ca. 86.500 kr." });
  });
});

describe("summarize", () => {
  const s = summarize([referat, budget, salg], match, { matchedBy: "test" });
  const tag = s.flags[0];
  it("puts the biggest flag first with amount, year, source and share", () => {
    expect(tag).toMatchObject({ title: "Nyt tag", amount: 2_100_000, year: 2027, status: "vedtaget", level: "hoej" });
    expect(tag.amountSource).toMatchObject({ docId: "a", page: 4 });
    expect(tag.share).toEqual({ amount: 86_520, calc: "2.100.000 kr. × 412/10.000 = ca. 86.500 kr." });
    expect(s.shareTotals).toMatchObject({ vedtaget: 86_520, total: 86_520 });
  });
  it("finds the budget that does not have the adopted amount", () => {
    expect(s.contradictions).toHaveLength(1);
    expect(s.contradictions[0]).toMatchObject({ type: "beloeb", difference: 600_000 });
    expect(tag.contradicted).toBe(true);
    expect(tag.certainty).toBe("lav");
  });
  it("does not share a monthly amount", () => {
    const f = s.flags.find((x) => x.type === "faellesudgift")!;
    expect(f.amount).toBe(1850);
    expect(f.share).toBeNull();
    expect(f.shareNote).toMatch(/pr\. måned/);
  });
  it("does not calculate without a fordelingstal, and says so", () => {
    const t = summarize([referat, budget], match);
    expect(t.fordelingstal).toBeNull();
    expect(t.shareTotals).toBeNull();
    expect(t.flags[0].share).toBeNull();
    expect(t.flags[0].shareNote).toMatch(/fordelingstal står ikke/);
  });
  it("ignores references and numbers the model made up", () => {
    const bad: Match = {
      sager: [{ poster: ["d1.r1", "d9.x9"], titel: "Tag til 9,9 mio. kr.", type: "vedtaget_arbejde", status: "vedtaget", niveau: "hoej", beloeb: "d2.f1#7", fordeles: true, aar: 2031, forklaring: "Det koster 9,9 mio. kr." }],
      modsigelser: [{ type: "beloeb", a: "d1.r1#0", b: "d1.r1#0", poster: [], forklaring: "" }, { type: "mangler_i_budget", a: "d1.r2#5", b: null, poster: [], forklaring: "" }],
    };
    const t = summarize([referat, budget, salg], bad);
    const f = t.flags.find((x) => x.entries.includes("d1.r1"))!;
    expect(f).toMatchObject({ title: "Nyt tag vedtaget", amount: null, year: null, share: null });
    expect(f.detail).toBe(referat.risks[0].detail);
    expect(t.contradictions).toEqual([]);
    expect(JSON.stringify(t)).not.toContain("9,9");
  });
  it("drops 'mangler i budget' when the budget has the amount", () => {
    const b2 = doc("b", "budget", "Budget 2027", [{ label: "Tag", value: "2.100.000 kr.", page: 2 }]);
    const m: Match = { sager: [], modsigelser: [{ type: "mangler_i_budget", a: "d1.r1#0", b: null, poster: ["d1.r1"], forklaring: "" }] };
    expect(summarize([referat, b2], m).contradictions).toEqual([]);
    const empty = doc("b", "budget", "Budget 2027", [{ label: "Drift", value: "400.000 kr.", page: 2 }]);
    expect(summarize([referat, empty], m).contradictions[0]).toMatchObject({ type: "mangler_i_budget", a: { amount: 2_100_000 } });
  });
  it("keeps every high risk and lists missing papers", () => {
    const t = summarize([referat], { sager: [], modsigelser: [] });
    expect(t.flags.map((f) => f.title)).toEqual(["Nyt tag vedtaget"]);
    expect(t.missing).toContain("Ejerforeningens vedtægter");
    expect(summarize([referat], null, { kind: "hus" }).missing).toEqual([]);
  });
  it("works without a model", () => {
    const t = summarize([referat, budget, salg], null);
    expect(t.matchedBy).toBe("kode");
    const g = groupByCode(collectEntries([referat, budget, salg]));
    expect(g.sager.find((x) => x.poster.includes("d1.r1"))!.poster).toContain("d2.f1");
    const f = t.flags.find((x) => x.entries.includes("d1.r1"))!;
    expect(f.amount === null || f.amountSource !== null).toBe(true);
    for (const x of t.flags) if (x.amount !== null) expect([2_100_000, 1_500_000, 1850]).toContain(x.amount);
  });
});
