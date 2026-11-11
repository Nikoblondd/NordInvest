import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/app/store", () => {
  const mem = new Map<string, unknown>();
  return {
    readCache: vi.fn(async (name: string) => mem.get(name) ?? null),
    writeCache: vi.fn(async (name: string, data: unknown) => { mem.set(name, data); }),
  };
});

import { writeCache } from "@/lib/app/store";
import {
  CLAUDE_MODEL, LIMITS, WIRE_SCHEMA, cacheName, claudeAnswer, claudeParams, costUsd, customId, fitsAsPdf, normalise, openaiBody, parseJson,
  storeExtract, storedExtract, toRecord, validDoklink, validPlanId, type PlanInput,
} from "./extract";
import { scorePlan, sourceCoverage, summary, verdict } from "./score";

const found = (vaerdi: number | string, paragraf = "§ 7.1", side = 11) => ({ fundet: true, vaerdi, paragraf, side });
const missing = (vaerdi: number | string = 0) => ({ fundet: false, vaerdi, paragraf: "", side: 0 });
const wire = () => ({
  plan: { navn: "Boligområde på Dalgasgade", nummer: "10-038", kommune: "Silkeborg" },
  status: { status: "vedtaget", forslagsdato: missing(""), hoeringsfrist: missing(""), vedtaget: found("2026-10-27", "Forside", 1) },
  anvendelse: { kategori: "bolig", beskrivelse: "Etageboliger", paragraf: "§ 3.1", side: 6 },
  antalBoliger: found(30, "§ 3.1", 6),
  bebyggelsesprocent: found(85),
  maxEtagearealM2: missing(),
  maxHoejdeM: found(19, "§ 7.4", 11),
  maxEtager: found(5, "§ 7.4", 11),
  delomraader: [{ navn: "Byggefelt A", type: "byggefelt", anvendelse: "", bebyggelsesprocent: -1, maxEtagearealM2: -1, maxHoejdeM: 19, maxEtager: 5, antalBoliger: -1, paragraf: "§ 7.2", side: 11 }],
  parkering: { fundet: true, tekst: "Min. 1 plads pr. bolig", pladserPrBolig: 1, paragraf: "§ 4.5", side: 7 },
  bevaring: { findes: false, beskrivelse: "", paragraf: "", side: 0 },
  krav: [{ type: "regnvand", tekst: "Regnvand skal håndteres på egen grund.", paragraf: "§ 6.2", side: 10 }],
  noter: "",
});
const input = (text: string | null = null): PlanInput => ({ planId: "12189084", doklink: "https://dokument.plandata.dk/20_12189084_1.pdf", pdf: new Uint8Array([37, 80, 68, 70, 45]), pages: 50, text });

/** Every object in the schema is closed and requires all of its properties; no union types anywhere. */
function checkSchema(s: Record<string, unknown>, path = "$"): string[] {
  const errors: string[] = [];
  if (Array.isArray(s.type) || "anyOf" in s || "oneOf" in s) errors.push(`${path}: union`);
  if (s.type === "object") {
    const props = s.properties as Record<string, Record<string, unknown>>;
    if (s.additionalProperties !== false) errors.push(`${path}: open object`);
    if (JSON.stringify(s.required) !== JSON.stringify(Object.keys(props))) errors.push(`${path}: required`);
    for (const [k, v] of Object.entries(props)) errors.push(...checkSchema(v, `${path}.${k}`));
  }
  if (s.type === "array") errors.push(...checkSchema(s.items as Record<string, unknown>, `${path}[]`));
  return errors;
}

describe("the answer schema", () => {
  it("is valid for strict structured outputs with both providers", () => {
    expect(checkSchema(WIRE_SCHEMA)).toEqual([]);
  });
  it("has the fields an investor needs", () => {
    expect(Object.keys(WIRE_SCHEMA.properties as object)).toEqual(["plan", "status", "anvendelse", "antalBoliger", "bebyggelsesprocent", "maxEtagearealM2", "maxHoejdeM", "maxEtager", "delomraader", "parkering", "bevaring", "krav", "noter"]);
  });
});

describe("normalise", () => {
  it("keeps found values with paragraph and page", () => {
    const u = normalise(wire());
    expect(u.bebyggelsesprocent).toEqual({ vaerdi: 85, paragraf: "§ 7.1", side: 11 });
    expect(u.status.vedtaget.vaerdi).toBe("2026-10-27");
    expect(u.parkering.pladserPrBolig).toBe(1);
    expect(u.krav[0].type).toBe("regnvand");
  });
  it("turns not-found fields and -1 into null, with no source", () => {
    const u = normalise(wire());
    expect(u.maxEtagearealM2).toEqual({ vaerdi: null, paragraf: null, side: null });
    expect(u.status.hoeringsfrist.vaerdi).toBeNull();
    expect(u.delomraader[0].bebyggelsesprocent).toBeNull();
    expect(u.delomraader[0].maxEtager).toBe(5);
    expect(u.bevaring).toEqual({ findes: false, beskrivelse: null, paragraf: null, side: null });
    expect(u.noter).toBeNull();
  });
  it("does not trust a value marked as not found, a filler 0 or a malformed date", () => {
    const w = wire();
    w.bebyggelsesprocent = { fundet: false, vaerdi: 85, paragraf: "§ 7.1", side: 11 };
    w.maxEtager = found(0);
    w.status.vedtaget = found("27. oktober 2026");
    const u = normalise(w);
    expect(u.bebyggelsesprocent.vaerdi).toBeNull();
    expect(u.maxEtager.vaerdi).toBeNull();
    expect(u.status.vedtaget.vaerdi).toBeNull();
  });
  it("never throws on a broken answer", () => {
    const u = normalise({ status: { status: "noget andet" }, krav: "x", delomraader: [{ navn: "" }] });
    expect(u.status.status).toBe("ukendt");
    expect(u.anvendelse.kategori).toBe("andet");
    expect(u.krav).toEqual([]);
    expect(u.delomraader).toEqual([]);
    expect(normalise(null).antalBoliger.vaerdi).toBeNull();
  });
});

describe("the requests", () => {
  it("sends the PDF to Claude as a document block with the schema, on Sonnet 5.5", () => {
    const p = claudeParams(input());
    expect(p.model).toBe(CLAUDE_MODEL);
    expect(CLAUDE_MODEL).toBe("claude-sonnet-5-5");
    const content = p.messages[0].content as { type: string; source?: { type: string; media_type: string; data: string } }[];
    expect(content[0].type).toBe("document");
    expect(content[0].source).toEqual({ type: "base64", media_type: "application/pdf", data: "JVBERi0=" });
    expect(p.output_config?.format).toEqual({ type: "json_schema", schema: WIRE_SCHEMA });
  });
  it("sends page-marked text instead when the PDF is too large", () => {
    const content = claudeParams(input("[SIDE 1]\nLokalplan")).messages[0].content as { type: string; text: string }[];
    expect(content).toHaveLength(1);
    expect(content[0].text).toContain("[SIDE 1]");
  });
  it("gives OpenAI the same schema, strict", () => {
    const b = openaiBody(input()) as { response_format: { json_schema: { strict: boolean; schema: unknown } }; messages: { content: unknown }[] };
    expect(b.response_format.json_schema.strict).toBe(true);
    expect(b.response_format.json_schema.schema).toBe(WIRE_SCHEMA);
    expect((b.messages[1].content as { type: string }[])[0].type).toBe("file");
  });
  it("knows when a PDF fits a provider", () => {
    expect(fitsAsPdf({ pdf: new Uint8Array(10), pages: 100 }, "openai")).toBe(true);
    expect(fitsAsPdf({ pdf: new Uint8Array(10), pages: 101 }, "openai")).toBe(false);
    expect(fitsAsPdf({ pdf: new Uint8Array(10), pages: 101 }, "claude")).toBe(true);
    expect(fitsAsPdf({ pdf: new Uint8Array(LIMITS.claude.bytes + 1), pages: 5 }, "claude")).toBe(false);
  });
  it("only fetches PDFs from Plandata and only takes numeric plan ids", () => {
    expect(validDoklink("https://dokument.plandata.dk/20_12189084_1.pdf")).toBe(true);
    expect(validDoklink("https://evil.example/20_1.pdf")).toBe(false);
    expect(validDoklink("http://dokument.plandata.dk/a.pdf")).toBe(false);
    expect(validPlanId("12189084")).toBe(true);
    expect(validPlanId("12189084;x")).toBe(false);
    expect(customId("12189084")).toBe("plan-12189084");
  });
});

describe("Claude's answer", () => {
  const message = (over: object) => ({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(wire()) }], usage: { input_tokens: 90000, output_tokens: 2000 }, ...over }) as never;
  it("becomes a reading with the token use", () => {
    const a = claudeAnswer(message({}), "pdf");
    expect(a.ok && a.udtraek.antalBoliger.vaerdi).toBe(30);
    expect(a.ok && a.usage).toEqual({ input: 90000, output: 2000 });
  });
  it("is an error on a refusal, a cut-off answer or no JSON", () => {
    expect(claudeAnswer(message({ stop_reason: "refusal", content: [] }), "pdf").ok).toBe(false);
    expect(claudeAnswer(message({ stop_reason: "max_tokens" }), "pdf").ok).toBe(false);
    expect(claudeAnswer(message({ content: [{ type: "text", text: "ingen plan" }] }), "pdf").ok).toBe(false);
  });
  it("parses JSON with text around it", () => {
    expect(parseJson('Her: {"a":1} tak')).toEqual({ a: 1 });
    expect(parseJson("{a")).toBeNull();
  });
});

describe("stored once per plan", () => {
  it("saves the first reading and never overwrites it", async () => {
    const a = claudeAnswer({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(wire()) }], usage: { input_tokens: 1, output_tokens: 1 } } as never, "pdf");
    if (!a.ok) throw new Error("no answer");
    const record = toRecord(input(), a, true, new Date("2026-11-11T10:00:00Z"));
    expect(cacheName("12189084")).toBe("lokalplan-12189084");
    expect(await storedExtract("12189084")).toBeNull();
    expect(await storeExtract(record)).toBe("gemt");
    expect(await storeExtract({ ...record, model: "another" })).toBe("fandtes");
    expect((await storedExtract("12189084"))?.model).toBe("claude-sonnet-5-5");
    expect(vi.mocked(writeCache)).toHaveBeenCalledTimes(1);
    expect(await storedExtract("../x")).toBeNull();
  });
  it("prices a reading, half for a batch", () => {
    expect(costUsd("claude-sonnet-5-5", { input: 100_000, output: 2_000 }, true)).toBeCloseTo(0.11);
    expect(costUsd("gpt-4.1-2025-04-14", { input: 100_000, output: 2_000 })).toBeCloseTo(0.216);
    expect(costUsd("unknown", { input: 1, output: 1 })).toBeNull();
  });
});

describe("scoring against the answer key", () => {
  it("separates right, wrong, missing and invented", () => {
    expect(verdict(85, 85)).toBe("rigtig");
    expect(verdict(85, 80)).toBe("forkert");
    expect(verdict(85, null)).toBe("mangler");
    expect(verdict(null, 85)).toBe("opfundet");
    expect(verdict(null, null)).toBe("rigtig");
  });
  it("scores only the fields the key has", () => {
    const rows = scorePlan("12189084", { status: "vedtaget", bebyggelsesprocent: 85, maxEtager: 4, hoeringsfrist: null, bevaring: false }, normalise(wire()));
    expect(rows.map((r) => r.verdict)).toEqual(["rigtig", "rigtig", "rigtig", "forkert", "rigtig"]);
    expect(summary(rows)).toMatchObject({ total: 5, rigtig: 4, forkert: 1, pct: 80 });
  });
  it("counts the values that have both paragraph and page", () => {
    const w = wire();
    w.maxEtager = found(5, "", 11);
    expect(sourceCoverage(normalise(w))).toEqual({ found: 9, withSource: 8 });
  });
});
