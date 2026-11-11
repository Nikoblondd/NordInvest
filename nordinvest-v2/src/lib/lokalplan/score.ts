/*
 * Scores a lokalplan reading against a hand-written answer key (facit) for the
 * key fields. Used by scripts/lokalplan-batch.ts --eval.
 */
import type { LokalplanUdtraek } from "./extract";

/** null means "the plan does not state it" and the reading must be null too. A field left out is not scored. */
export type Facit = Partial<{
  status: string;
  forslagsdato: string | null;
  hoeringsfrist: string | null;
  vedtaget: string | null;
  anvendelse: string;
  antalBoliger: number | null;
  bebyggelsesprocent: number | null;
  maxEtager: number | null;
  maxHoejdeM: number | null;
  pladserPrBolig: number | null;
  bevaring: boolean;
}>;
export type FacitField = keyof Facit;
export const FIELDS: FacitField[] = ["status", "forslagsdato", "hoeringsfrist", "vedtaget", "anvendelse", "antalBoliger", "bebyggelsesprocent", "maxEtager", "maxHoejdeM", "pladserPrBolig", "bevaring"];

/** rigtig: same as the key. forkert: another value. mangler: the plan has it, the reading does not. opfundet: the reading has a value the plan does not state. */
export type Verdict = "rigtig" | "forkert" | "mangler" | "opfundet";

export function readingValue(u: LokalplanUdtraek, f: FacitField): string | number | boolean | null {
  switch (f) {
    case "status": return u.status.status;
    case "forslagsdato": return u.status.forslagsdato.vaerdi;
    case "hoeringsfrist": return u.status.hoeringsfrist.vaerdi;
    case "vedtaget": return u.status.vedtaget.vaerdi;
    case "anvendelse": return u.anvendelse.kategori;
    case "antalBoliger": return u.antalBoliger.vaerdi;
    case "bebyggelsesprocent": return u.bebyggelsesprocent.vaerdi;
    case "maxEtager": return u.maxEtager.vaerdi;
    case "maxHoejdeM": return u.maxHoejdeM.vaerdi;
    case "pladserPrBolig": return u.parkering.pladserPrBolig;
    case "bevaring": return u.bevaring.findes;
  }
}

export function verdict(expected: string | number | boolean | null, got: string | number | boolean | null): Verdict {
  if (expected === null) return got === null ? "rigtig" : "opfundet";
  if (got === null) return "mangler";
  if (typeof expected === "number") return typeof got === "number" && Math.abs(expected - got) < 0.011 ? "rigtig" : "forkert";
  return expected === got ? "rigtig" : "forkert";
}

export type Row = { planId: string; field: FacitField; expected: unknown; got: unknown; verdict: Verdict };

export function scorePlan(planId: string, facit: Facit, u: LokalplanUdtraek): Row[] {
  return FIELDS.filter((f) => facit[f] !== undefined).map((f) => {
    const expected = facit[f] as string | number | boolean | null, got = readingValue(u, f);
    return { planId, field: f, expected, got, verdict: verdict(expected, got) };
  });
}

export function summary(rows: Row[]): { total: number; rigtig: number; forkert: number; mangler: number; opfundet: number; pct: number } {
  const n = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const rigtig = n("rigtig");
  return { total: rows.length, rigtig, forkert: n("forkert"), mangler: n("mangler"), opfundet: n("opfundet"), pct: rows.length ? Math.round((rigtig / rows.length) * 1000) / 10 : 0 };
}

/** Share of the values a reading found that carry both a paragraph and a page. */
export function sourceCoverage(u: LokalplanUdtraek): { found: number; withSource: number } {
  const fields = [u.status.forslagsdato, u.status.hoeringsfrist, u.status.vedtaget, u.antalBoliger, u.bebyggelsesprocent, u.maxEtagearealM2, u.maxHoejdeM, u.maxEtager].filter((f) => f.vaerdi !== null);
  const others = [u.anvendelse, ...(u.parkering.tekst ? [u.parkering] : []), ...(u.bevaring.findes ? [u.bevaring] : []), ...u.delomraader, ...u.krav];
  const all = [...fields, ...others];
  return { found: all.length, withSource: all.filter((k) => k.paragraf && k.side).length };
}
