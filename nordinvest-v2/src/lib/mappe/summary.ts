/*
 * Due diligence across all the documents read in one case (ejendomsmappe).
 *
 * The per-document reviews (lib/mappe/checklist DocReview, made by
 * /api/mappe/dokument) are turned into one prioritised list of red flags, the
 * contradictions between the documents, and the investor's own share by
 * fordelingstal.
 *
 * Everything with a number is done here in code: amounts, years and
 * fordelingstal are parsed from the reviews, every amount keeps its document
 * and page, and the share is plain arithmetic that is shown. A model is used
 * only to say which entries are about the same matter and to explain it. It
 * answers with references to entries and amounts that already exist, so it
 * cannot introduce a number. Explanations that contain a number we cannot
 * find in the cited entries are thrown away.
 *
 * Without a model, groupByCode() gives a simpler grouping, so the caller
 * always gets a result.
 */

import type { DocReview } from "./checklist";

// ---------------------------------------------------------------- parsing

export type Per = "md" | "aar" | "fordelingstal" | "enhed" | null;
export type Amount = { ref: string; value: number; raw: string; per: Per };
export type Level = "hoej" | "middel" | "lav";

/** One fact or risk from one document, with what could be parsed from it. */
export type Entry = {
  id: string;
  docId: string;
  docTitle: string;
  docType: string;
  page: number | null;
  kind: "fakta" | "risiko";
  level: Level | null;
  label: string;
  text: string;
  quote: string | null;
  amounts: Amount[];
  years: number[];
};

const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?`;
const MIO = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*(?:mio|mill|million(?:er)?)\b\.?(?:\s*kr\b\.?)?`, "gi");
const TKR = new RegExp(String.raw`(${NUM})\s*(?:t\.\s?kr|tkr|tusind\s+kr)\b\.?`, "gi");
const KR_BEFORE = new RegExp(String.raw`\b(?:kr\.?|dkk)\s*(${NUM})(?!\s*(?:mio|mill|t\.\s?kr|tkr))`, "gi");
const KR_AFTER = new RegExp(String.raw`(${NUM})\s*(?:kr\b\.?|kroner\b|dkk\b|,-)`, "gi");

/** "4.300.000" → 4300000, "2,1" → 2.1, "1.850,50" → 1850.5. */
export function parseNumber(s: string): number {
  const t = s.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  return Number(t.replace(",", "."));
}

function perOf(after: string): Per {
  const a = after.slice(0, 28).toLowerCase();
  if (/^\s*(?:\+\s*moms\s*)?(?:pr\.?|per|\/|om)\s*(?:md|måned|mdr)|^\s*månedlig|^\s*om måneden|^\s*\/md/.test(a)) return "md";
  if (/^\s*(?:\+\s*moms\s*)?(?:(?:pr\.?|per|\/|om)\s*(?:år|året)\b|årlig|om året|p\.\s?a\.)/.test(a)) return "aar";
  if (/^\s*(?:pr\.?|per|\/)\s*fordelingstal/.test(a)) return "fordelingstal";
  if (/^\s*(?:\+\s*moms\s*)?(?:pr\.?|per|\/)\s*(?:lejlighed|ejerlejlighed|enhed|elevator|m2|m²|kvm|stk)/.test(a)) return "enhed";
  return null;
}

/** Every amount in kroner in a Danish text, in reading order, without duplicates of the same span. */
export function parseAmounts(text: string): { value: number; raw: string; per: Per }[] {
  const hits: { at: number; end: number; value: number; raw: string; per: Per }[] = [];
  const add = (m: RegExpExecArray, value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const at = m.index, end = m.index + m[0].length;
    if (hits.some((h) => at < h.end && end > h.at)) return;
    hits.push({ at, end, value: Math.round(value * 100) / 100, raw: m[0].trim(), per: perOf(text.slice(end)) });
  };
  for (const m of Array.from(text.matchAll(MIO))) add(m, parseNumber(m[1].replace(".", ",")) * 1_000_000);
  for (const m of Array.from(text.matchAll(TKR))) add(m, parseNumber(m[1]) * 1_000);
  for (const m of Array.from(text.matchAll(KR_BEFORE))) add(m, parseNumber(m[1]));
  for (const m of Array.from(text.matchAll(KR_AFTER))) add(m, parseNumber(m[1]));
  return hits.sort((a, b) => a.at - b.at).map(({ value, raw, per }) => ({ value, raw, per }));
}

/** Calendar years 1990–2049 mentioned in a text (not parts of amounts). */
export function parseYears(text: string): number[] {
  const out = new Set<number>();
  for (const m of Array.from(text.matchAll(/(?<!\d)(199\d|20[0-4]\d)(?!\d|[.,]\d|\s*(?:kr\b|kroner|mio|mill|t\.\s?kr|tkr))/g))) out.add(Number(m[1]));
  return Array.from(out).sort((a, b) => a - b);
}

export type Fordelingstal = { taeller: number; naevner: number };

/** "412/10.000", "412 af 10.000", "412 ud af i alt 10.000" → { 412, 10000 }. */
export function parseFordelingstal(text: string): Fordelingstal | null {
  const m = text.match(new RegExp(String.raw`(${NUM})\s*(?:\/|af i alt|ud af i alt|ud af|af)\s*(${NUM})`, "i"));
  if (!m) return null;
  const taeller = parseNumber(m[1]), naevner = parseNumber(m[2]);
  return taeller > 0 && naevner > 0 && taeller <= naevner ? { taeller, naevner } : null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** All facts and risks from all documents as entries with stable ids (d1.f2, d3.r1) and amount refs (d1.f2#0). */
export function collectEntries(docs: DocReview[]): Entry[] {
  const out: Entry[] = [];
  docs.forEach((d, di) => {
    const base = { docId: d.id, docTitle: d.title || d.name, docType: d.type };
    const push = (id: string, kind: Entry["kind"], level: Level | null, label: string, text: string, page: number | null, quote: string | null) => {
      const all = [label, text, quote ?? ""].join(" · ");
      // Amounts from the text first; the quote only adds amounts the text did not have.
      const amounts: Amount[] = [];
      for (const a of [...parseAmounts(`${label} ${text}`), ...parseAmounts(quote ?? "")]) {
        if (amounts.some((x) => x.value === a.value && x.per === a.per)) continue;
        amounts.push({ ...a, ref: `${id}#${amounts.length}` });
      }
      out.push({ id, ...base, page, kind, level, label, text, quote, amounts, years: parseYears(all) });
    };
    (d.facts ?? []).forEach((f, i) => push(`d${di + 1}.f${i + 1}`, "fakta", null, str(f.label), str(f.value), f.page ?? null, null));
    (d.risks ?? []).forEach((r, i) => push(`d${di + 1}.r${i + 1}`, "risiko", r.level, str(r.title), str(r.detail), r.page ?? null, r.quote ?? null));
  });
  return out;
}

// ------------------------------------------------------------ fordelingstal

export type ShareBasis = Fordelingstal & {
  /** Where each half comes from: a document (with page) or the member's own input. */
  taellerKilde: Source | "bruger";
  naevnerKilde: Source | "bruger";
};
export type Source = { docId: string; docTitle: string; docType: string; page: number | null; quote: string | null };

const srcOf = (e: Entry): Source => ({ docId: e.docId, docTitle: e.docTitle, docType: e.docType, page: e.page, quote: e.quote });
/** Documents about this one flat. Only they can say what the flat's own fordelingstal is. */
const UNIT_DOCS = new Set(["salgsopstilling", "ejerlejlighedsskema"]);

/**
 * The flat's fordelingstal. The flat's own number is only taken from the
 * member's input or from a document about the flat (salgsopstilling,
 * ejerlejlighedsskema), never from a referat, where "3.691/6.535" is the
 * turnout at a meeting. The total may come from any of the association's papers.
 */
export function findFordelingstal(entries: Entry[], input?: { taeller?: number | null; naevner?: number | null } | null): { basis: ShareBasis | null; note: string } {
  const labelled = entries.filter((e) => e.kind === "fakta" && /fordelingstal/i.test(`${e.label} ${e.text}`));
  let taeller: number | null = null, naevner: number | null = null;
  let tk: ShareBasis["taellerKilde"] | null = null, nk: ShareBasis["naevnerKilde"] | null = null;

  if (input?.taeller && input.taeller > 0) { taeller = input.taeller; tk = "bruger"; }
  if (input?.naevner && input.naevner > 0) { naevner = input.naevner; nk = "bruger"; }

  if (taeller === null) {
    for (const e of labelled.filter((x) => UNIT_DOCS.has(x.docType))) {
      const both = parseFordelingstal(e.text);
      if (both) { taeller = both.taeller; tk = srcOf(e); if (naevner === null) { naevner = both.naevner; nk = srcOf(e); } break; }
      const one = e.text.match(new RegExp(`^\\D*(${NUM})\\D*$`));
      if (one && !/i alt|samlede|total/i.test(`${e.label} ${e.text}`)) { taeller = parseNumber(one[1]); tk = srcOf(e); break; }
    }
  }
  if (naevner === null) {
    // "Samlet fordelingstal 6.535", "668 af i alt 1869": the total is the same in every paper from the association.
    const totals = new Map<number, Entry>();
    for (const e of labelled) {
      const both = parseFordelingstal(e.text);
      const total = both?.naevner ?? (/i alt|samlede?|total/i.test(`${e.label} ${e.text}`) ? Number(parseNumber((e.text.match(new RegExp(NUM)) ?? ["0"])[0])) : 0);
      if (total > 0 && !totals.has(total)) totals.set(total, e);
    }
    if (totals.size === 1) { const [n, e] = Array.from(totals.entries())[0]; naevner = n; nk = srcOf(e); }
    else if (totals.size > 1) {
      return { basis: null, note: `Dokumenterne nævner flere forskellige samlede fordelingstal (${Array.from(totals.keys()).map(kr0).join(", ")}). Angiv lejlighedens fordelingstal og det samlede tal, så regner vi din andel.` };
    }
  }
  if (taeller === null) return { basis: null, note: "Lejlighedens fordelingstal står ikke i de læste dokumenter. Det står i salgsopstillingen eller ejerlejlighedsskemaet. Din andel er derfor ikke regnet ud." };
  if (naevner === null) return { basis: null, note: "Foreningens samlede fordelingstal står ikke i de læste dokumenter. Din andel er derfor ikke regnet ud." };
  if (taeller > naevner) return { basis: null, note: "Lejlighedens fordelingstal er større end det samlede fordelingstal. Tjek tallene. Din andel er ikke regnet ud." };
  return { basis: { taeller, naevner, taellerKilde: tk!, naevnerKilde: nk! }, note: "" };
}

// ------------------------------------------------------------ model contract

export const CASE_TYPES = ["vedtaget_arbejde", "planlagt_arbejde", "gaeld", "ekstra_indbetaling", "faellesudgift", "skade", "udlejning", "oekonomi", "andet"] as const;
export type CaseType = (typeof CASE_TYPES)[number];
export const STATUSES = ["vedtaget", "planlagt", "udfoert", "usikkert"] as const;
export type Status = (typeof STATUSES)[number];

/** What the model (or groupByCode) hands back: only references, labels and prose. */
export type Match = {
  sager: {
    poster: string[];
    titel: string;
    type: CaseType;
    status: Status;
    niveau: Level;
    /** Reference to the amount that is the total cost of the matter, e.g. "d2.r1#0". */
    beloeb: string | null;
    /** True when the amount is a cost for the whole association that the owners share by fordelingstal. */
    fordeles: boolean;
    aar: number | null;
    forklaring: string;
  }[];
  modsigelser: { type: "beloeb" | "mangler_i_budget" | "andet"; a: string | null; b: string | null; poster: string[]; forklaring: string }[];
};

const nullable = (t: Record<string, unknown>) => ({ anyOf: [t, { type: "null" }] });
/** JSON schema for structured outputs (Claude output_config.format and OpenAI response_format). */
export const MATCH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sager", "modsigelser"],
  properties: {
    sager: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["poster", "titel", "type", "status", "niveau", "beloeb", "fordeles", "aar", "forklaring"],
        properties: {
          poster: { type: "array", items: { type: "string" } },
          titel: { type: "string" },
          type: { type: "string", enum: [...CASE_TYPES] },
          status: { type: "string", enum: [...STATUSES] },
          niveau: { type: "string", enum: ["hoej", "middel", "lav"] },
          beloeb: nullable({ type: "string" }),
          fordeles: { type: "boolean" },
          aar: nullable({ type: "integer" }),
          forklaring: { type: "string" },
        },
      },
    },
    modsigelser: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "a", "b", "poster", "forklaring"],
        properties: {
          type: { type: "string", enum: ["beloeb", "mangler_i_budget", "andet"] },
          a: nullable({ type: "string" }),
          b: nullable({ type: "string" }),
          poster: { type: "array", items: { type: "string" } },
          forklaring: { type: "string" },
        },
      },
    },
  },
} as const;

export const MATCH_SYSTEM = `Du er en erfaren dansk købers rådgiver. En investor overvejer at købe en bolig, typisk en ejerlejlighed til udlejning. Hvert dokument i sagen er allerede læst for sig. Du får resultatet som en liste af poster. Hver post har et id (fx d2.r1), dokument, type, side og tekst. De beløb, koden har fundet i en post, står som referencer (fx d2.r1#0 = 2.100.000 kr.).

DIN OPGAVE er at samle posterne på tværs af dokumenterne. Du skal ikke regne og ikke finde nye tal.

1. SAGER. Saml poster, der handler om samme forhold, til én sag, også når de står i forskellige dokumenter (fx tagudskiftning nævnt i referat, budget og vedligeholdelsesplan). En post må kun stå i én sag. Tag kun sager med, der kan koste investoren penge, begrænse udlejning eller sænke værdien. Rene oplysninger uden risiko (adresse, bestyrelsens navne, almindelig drift) udelades.
   - type: vedtaget_arbejde (besluttet på en generalforsamling), planlagt_arbejde (står i en plan, en rapport eller er varslet, men er ikke vedtaget), gaeld (foreningens lån og gæld), ekstra_indbetaling (ekstraordinær opkrævning hos ejerne), faellesudgift (stigning i de løbende fællesudgifter), skade (konstateret skade eller mangel), udlejning (begrænsning af udlejning), oekonomi (underskud, lav egenkapital, tom grundfond), andet.
   - status: vedtaget, planlagt, udfoert (arbejdet er lavet og betalt) eller usikkert.
   - niveau: hoej, middel eller lav, efter hvor meget det kan koste investoren.
   - beloeb: referencen til det ene beløb, der er sagens samlede pris for foreningen (fx "d2.r1#0"). Vælg kun en reference, der står i listen. Er der intet samlet beløb, eller er du i tvivl om hvilket, så skriv null. Vælg ikke et beløb pr. måned eller pr. enhed som samlet pris.
   - fordeles: true, når beløbet er en udgift eller gæld for hele foreningen, som ejerne skal dække efter fordelingstal. false, når beløbet allerede er pr. lejlighed eller pr. fordelingstal, når det er betalt, eller når det ikke er en udgift (fx egenkapital).
   - aar: det år, arbejdet udføres eller betalingen falder. Vælg kun et år, der står i sagens poster, ellers null.
   - forklaring: 1-2 sætninger på almindeligt dansk om, hvad det betyder for investoren. Skriv ingen tal, beløb eller årstal i forklaringen. Tallene sætter koden ind.

2. MODSIGELSER. Find steder, hvor dokumenterne ikke passer sammen:
   - beloeb: to dokumenter angiver forskellige beløb for samme forhold. Sæt a og b til de to beløbsreferencer.
   - mangler_i_budget: et arbejde er vedtaget eller planlagt til et år, men budgettet for det år har ikke beløbet. Sæt a til beløbsreferencen fra referatet eller planen, og b til null. Brug kun denne type, når der er et budget blandt dokumenterne.
   - andet: andre modsigelser (fx vedtægterne tillader udlejning, men et referat har vedtaget en begrænsning). a og b er null.
   Skriv posternes id i "poster". Forklaringen er uden tal. Find ikke på modsigelser: er der ingen, er listen tom.

REGLER
- Brug kun id'er og referencer, der står i listen.
- Skriv på dansk, kort og konkret, uden jura-sprog.`;

/** The list of entries as the model sees it. */
export function matchPrompt(entries: Entry[], docs: DocReview[]): string {
  const head = docs.map((d, i) => `d${i + 1}: ${d.title || d.name} (${d.type}, ${d.pages} sider)`).join("\n");
  const lines = entries.map((e) => {
    const amounts = e.amounts.length ? ` | beløb: ${e.amounts.map((a) => `${a.ref} = ${kr(a.value)}${a.per ? ` pr. ${PER_LABEL[a.per]}` : ""}`).join("; ")}` : "";
    const years = e.years.length ? ` | år: ${e.years.join(", ")}` : "";
    const lvl = e.level ? ` [${e.level}]` : "";
    const quote = e.quote ? ` | citat: "${e.quote}"` : "";
    return `${e.id} (${e.docType}, s. ${e.page ?? "?"}) ${e.kind}${lvl}: ${e.label}: ${e.text}${quote}${amounts}${years}`;
  });
  return `DOKUMENTER\n${head}\n\nPOSTER\n${lines.join("\n")}\n\nSaml posterne til sager og find modsigelserne.`;
}

const PER_LABEL: Record<Exclude<Per, null>, string> = { md: "måned", aar: "år", fordelingstal: "fordelingstal", enhed: "enhed" };

// ---------------------------------------------------------- code-only grouping

const TOPICS: [string, RegExp][] = [
  ["tag", /\btag(?:et|e|udskiftning|renovering|render|pap|vinduer)?\b/i],
  ["facade", /facade|murværk|puds|fuger|gavl/i],
  ["vinduer", /vindue|altandør/i],
  ["altaner", /altan/i],
  ["faldstammer", /faldstamme|stigrør|vandrør|brugsvand/i],
  ["kloak", /kloak|afløb|dræn/i],
  ["elevator", /elevator/i],
  ["varme", /varmeanlæg|fjernvarme|varmecentral|kedel|radiator/i],
  ["ventilation", /ventilation|udsugning/i],
  ["el", /elinstallation|el-installation|eltavle|ulovlig.*install/i],
  ["kaelder", /kælder|fugt|skimmel/i],
  ["gaeld", /\blån\b|gæld|kassekredit|realkredit/i],
  ["ekstra", /ekstraordinær (?:indbetaling|opkrævning)|engangsindbetaling|særopkrævning/i],
  ["faellesudgift", /fællesudgift|fællesbidrag|ejerforeningsbidrag|ejerbidrag/i],
  ["oekonomi", /underskud|egenkapital|grundfond|likviditet/i],
  ["udlejning", /udlej|korttid|airbnb/i],
];
const TOPIC_TYPE: Record<string, CaseType> = { gaeld: "gaeld", ekstra: "ekstra_indbetaling", faellesudgift: "faellesudgift", oekonomi: "oekonomi", udlejning: "udlejning" };

/**
 * Grouping without a model: every risk is a matter, and entries about the same
 * building part (tag, facade, elevator …) with a shared year or amount are put
 * together. Cruder than the model, and it does not look for contradictions
 * other than differing amounts.
 */
export function groupByCode(entries: Entry[]): Match {
  const topicOf = (e: Entry) => TOPICS.find(([, re]) => re.test(`${e.label} ${e.text}`))?.[0] ?? null;
  const groups: { topic: string | null; items: Entry[] }[] = [];
  const relevant = entries.filter((e) => e.kind === "risiko" || (topicOf(e) && e.amounts.length > 0));
  for (const e of relevant) {
    const topic = topicOf(e);
    const g = topic && groups.find((x) => x.topic === topic && x.items.some((i) =>
      i.years.some((y) => e.years.includes(y)) || i.amounts.some((a) => e.amounts.some((b) => a.value === b.value)) || (!i.years.length && !e.years.length)));
    if (g) g.items.push(e); else groups.push({ topic, items: [e] });
  }
  const sager: Match["sager"] = groups.map((g) => {
    const text = g.items.map((i) => `${i.label} ${i.text}`).join(" ");
    const risk = g.items.find((i) => i.kind === "risiko") ?? g.items[0];
    const decided = /vedtaget|vedtog|besluttet|godkendt/i.test(text);
    const done = /er udført|blev udført|gennemført i|afsluttet/i.test(text) && !decided;
    const planned = /planlagt|planlægges|forventes|anbefales|estimat|overslag|varsl/i.test(text);
    const type: CaseType = (g.topic && TOPIC_TYPE[g.topic]) || (decided ? "vedtaget_arbejde" : planned ? "planlagt_arbejde" : g.items.some((i) => i.docType === "tilstandsrapport" || i.docType === "elinstallationsrapport") ? "skade" : g.topic ? "planlagt_arbejde" : "andet");
    // An amount is only chosen when there is exactly one one-off amount to choose from.
    const oneOff = unique(g.items.flatMap((i) => i.amounts).filter((a) => a.per === null), (a) => a.value);
    const works = type === "vedtaget_arbejde" || type === "planlagt_arbejde" || type === "gaeld" || type === "ekstra_indbetaling";
    return {
      poster: g.items.map((i) => i.id),
      titel: risk.label,
      type,
      status: done ? "udfoert" : decided ? "vedtaget" : planned ? "planlagt" : "usikkert",
      niveau: (g.items.map((i) => i.level).filter(Boolean).sort((a, b) => LEVELS.indexOf(a!) - LEVELS.indexOf(b!))[0] ?? "middel") as Level,
      beloeb: oneOff.length === 1 ? oneOff[0].ref : null,
      fordeles: works && oneOff.length === 1,
      aar: null,
      forklaring: "",
    };
  });
  return { sager, modsigelser: [] };
}

// ------------------------------------------------------------------ assembly

export type Certainty = "hoej" | "middel" | "lav";
export type Share = { amount: number; calc: string };
export type Flag = {
  title: string;
  type: CaseType;
  status: Status;
  level: Level;
  /** Total for the association, straight from the cited document. Null when no document gives one. */
  amount: number | null;
  amountSource: Source | null;
  year: number | null;
  detail: string;
  sources: Source[];
  certainty: Certainty;
  certaintyWhy: string;
  share: Share | null;
  /** Why no share was calculated, when there is an amount. */
  shareNote: string | null;
  contradicted: boolean;
  entries: string[];
};
export type Contradiction = {
  type: "beloeb" | "mangler_i_budget" | "andet";
  title: string;
  detail: string;
  a: { amount: number; source: Source } | null;
  b: { amount: number; source: Source } | null;
  difference: number | null;
  sources: Source[];
};
export type CaseSummary = {
  flags: Flag[];
  contradictions: Contradiction[];
  fordelingstal: ShareBasis | null;
  fordelingstalNote: string;
  /** Sum of the investor's shares, by status. Null without a fordelingstal. */
  shareTotals: { vedtaget: number; planlagt: number; gaeld: number; total: number } | null;
  rental: { allowed: string; note: string; source: Source }[];
  documents: { id: string; title: string; type: string; pages: number }[];
  /** Papers a buyer of a flat normally needs that have not been read in this case. */
  missing: string[];
  /** The model that matched and explained, or "kode" for the code-only grouping. */
  matchedBy: string;
};

const LEVELS: Level[] = ["hoej", "middel", "lav"];
const TYPE_LABEL: Record<CaseType, string> = { vedtaget_arbejde: "Vedtaget arbejde", planlagt_arbejde: "Planlagt arbejde", gaeld: "Foreningens gæld", ekstra_indbetaling: "Ekstraordinær indbetaling", faellesudgift: "Fællesudgift", skade: "Skade", udlejning: "Udlejning", oekonomi: "Foreningens økonomi", andet: "Andet" };
export const typeLabel = (t: CaseType) => TYPE_LABEL[t];

function unique<T>(xs: T[], key: (x: T) => unknown): T[] {
  const seen = new Set<unknown>();
  return xs.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
}
const kr0 = (n: number) => Math.round(n).toLocaleString("da-DK");
/** "2.100.000 kr." */
export const kr = (n: number) => `${kr0(n)} kr.`;
const tal = (n: number) => (Number.isInteger(n) ? kr0(n) : n.toLocaleString("da-DK", { maximumFractionDigits: 2 }));

/** The investor's share of an amount, with the calculation written out. */
export function shareOf(amount: number, f: Fordelingstal): Share {
  const exact = (amount * f.taeller) / f.naevner;
  const shown = exact >= 10_000 ? Math.round(exact / 100) * 100 : Math.round(exact);
  return { amount: Math.round(exact), calc: `${kr0(amount)} kr. × ${tal(f.taeller)}/${tal(f.naevner)} = ca. ${kr0(shown)} kr.` };
}

/** Number tokens in a text, comparable across "2.100.000", "2100000" and "2,1". */
function numberTokens(text: string): string[] {
  return (text.match(/\d[\d.,]*\d|\d/g) ?? []).map((t) => t.replace(/\.(?=\d{3}\b)/g, "").replace(/[.,]$/, ""));
}
/** True when every number in `text` (two digits or more) also stands in the sources. */
export function numbersGrounded(text: string, sources: string): boolean {
  const have = new Set(numberTokens(sources));
  return numberTokens(text).filter((t) => t.replace(/\D/g, "").length >= 2).every((t) => have.has(t));
}

const DOC_NEEDS: [string, string][] = [
  ["vedtaegter", "Ejerforeningens vedtægter"],
  ["regnskab", "Seneste regnskab"],
  ["budget", "Budget"],
  ["referat", "Referat fra seneste generalforsamling"],
  ["vedligeholdelsesplan", "Vedligeholdelsesplan"],
];

export type SummaryOptions = {
  fordelingstal?: { taeller?: number | null; naevner?: number | null } | null;
  /** "hus" skips the list of missing ejerforening papers. */
  kind?: "lejlighed" | "hus" | null;
  matchedBy?: string;
};

/**
 * The whole case from the per-document reviews and a match (from the model, or
 * groupByCode). Everything the match says is checked against the entries:
 * unknown ids and references are dropped, numbers come only from the entries.
 */
export function summarize(docs: DocReview[], match: Match | null, opts: SummaryOptions = {}): CaseSummary {
  const entries = collectEntries(docs);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const amountByRef = new Map(entries.flatMap((e) => e.amounts.map((a) => [a.ref, { a, e }] as const)));
  const m = match ?? groupByCode(entries);
  const { basis, note } = findFordelingstal(entries, opts.fordelingstal);
  const hasBudget = docs.some((d) => d.type === "budget");

  // --- contradictions (checked in code)
  const contradictions: Contradiction[] = [];
  const contradicted = new Set<string>();
  const addContradiction = (c: Contradiction, ids: string[]) => {
    if (contradictions.some((x) => x.type === c.type && x.a?.amount === c.a?.amount && x.b?.amount === c.b?.amount && x.detail === c.detail)) return;
    contradictions.push(c);
    ids.forEach((id) => contradicted.add(id));
  };
  for (const c of m.modsigelser ?? []) {
    const es = unique((c.poster ?? []).map((id) => byId.get(id)).filter((e): e is Entry => !!e), (e) => e.id);
    const A = c.a ? amountByRef.get(c.a) : undefined, B = c.b ? amountByRef.get(c.b) : undefined;
    const all = unique([...(A ? [A.e] : []), ...(B ? [B.e] : []), ...es], (e) => e.id);
    const text = all.map((e) => `${e.label} ${e.text} ${e.quote ?? ""}`).join(" ");
    const why = c.forklaring && numbersGrounded(c.forklaring, text) ? c.forklaring.trim() : "";
    if (c.type === "beloeb") {
      // Two real amounts from two different places that differ by more than 1 %.
      if (!A || !B || A.e.id === B.e.id) continue;
      if (A.e.docId === B.e.docId && A.e.page === B.e.page) continue;
      if (A.a.per !== B.a.per) continue;
      const diff = Math.abs(A.a.value - B.a.value);
      if (diff <= Math.max(A.a.value, B.a.value) * 0.01) continue;
      addContradiction({
        type: "beloeb", title: "Dokumenterne har forskellige beløb",
        detail: why || `${A.e.docTitle} har ${kr(A.a.value)}, ${B.e.docTitle} har ${kr(B.a.value)} for samme forhold.`,
        a: { amount: A.a.value, source: srcOf(A.e) }, b: { amount: B.a.value, source: srcOf(B.e) }, difference: diff, sources: all.map(srcOf),
      }, all.map((e) => e.id));
    } else if (c.type === "mangler_i_budget") {
      // Only when a budget has been read and no budget entry carries the same amount.
      if (!hasBudget || !A || A.e.docType === "budget") continue;
      const inBudget = entries.some((e) => e.docType === "budget" && e.amounts.some((x) => Math.abs(x.value - A.a.value) <= A.a.value * 0.01));
      if (inBudget) continue;
      addContradiction({
        type: "mangler_i_budget", title: "Beløbet står ikke i budgettet",
        detail: why || `${A.e.docTitle} har ${kr(A.a.value)}, men beløbet står ikke i det læste budget.`,
        a: { amount: A.a.value, source: srcOf(A.e) }, b: null, difference: null, sources: all.map(srcOf),
      }, all.map((e) => e.id));
    } else if (all.length >= 2 && why) {
      addContradiction({ type: "andet", title: "Dokumenterne passer ikke sammen", detail: why, a: null, b: null, difference: null, sources: all.map(srcOf) }, all.map((e) => e.id));
    }
  }

  // --- flags
  const used = new Set<string>();
  const flags: Flag[] = [];
  for (const s of m.sager ?? []) {
    const es = unique((s.poster ?? []).map((id) => byId.get(id)).filter((e): e is Entry => !!e && !used.has(e.id)), (e) => e.id);
    if (!es.length) continue;
    es.forEach((e) => used.add(e.id));
    const text = es.map((e) => `${e.label} ${e.text} ${e.quote ?? ""}`).join(" ");

    // The amount must be one of this matter's own entries.
    const picked = s.beloeb ? amountByRef.get(s.beloeb) : undefined;
    const amt = picked && es.some((e) => e.id === picked.e.id) ? picked : undefined;

    // Same matter, different one-off totals in different documents: a contradiction found without the model.
    if (amt && amt.a.per === null) {
      for (const e of es) {
        if (e.docId === amt.e.docId) continue;
        const other = e.amounts.filter((x) => x.per === null);
        if (other.length !== 1) continue;
        const diff = Math.abs(other[0].value - amt.a.value);
        if (diff > Math.max(other[0].value, amt.a.value) * 0.01 && !contradictions.some((c) => c.type === "beloeb" && [c.a?.amount, c.b?.amount].includes(other[0].value) && [c.a?.amount, c.b?.amount].includes(amt.a.value))) {
          addContradiction({
            type: "beloeb", title: "Dokumenterne har forskellige beløb",
            detail: `${amt.e.docTitle} har ${kr(amt.a.value)}, ${e.docTitle} har ${kr(other[0].value)} for samme forhold.`,
            a: { amount: amt.a.value, source: srcOf(amt.e) }, b: { amount: other[0].value, source: srcOf(e) }, difference: diff, sources: es.map(srcOf),
          }, es.map((x) => x.id));
        }
      }
    }

    const years = unique(es.flatMap((e) => e.years), (y) => y);
    const year = s.aar && years.includes(s.aar) ? s.aar : null;
    const title = s.titel && numbersGrounded(s.titel, text) ? s.titel.trim().slice(0, 120) : es[0].label;
    const own = es.filter((e) => e.kind === "risiko").map((e) => e.text).filter(Boolean)[0] ?? es.map((e) => `${e.label}: ${e.text}`)[0];
    const detail = s.forklaring && numbersGrounded(s.forklaring, text) ? s.forklaring.trim().slice(0, 400) : own;
    const level = LEVELS.includes(s.niveau) ? s.niveau : "middel";
    const type = (CASE_TYPES as readonly string[]).includes(s.type) ? s.type : "andet";
    const status = (STATUSES as readonly string[]).includes(s.status) ? s.status : "usikkert";
    const isContradicted = es.some((e) => contradicted.has(e.id));

    // Certainty: can the amount be checked on a page, and is the matter decided?
    const src = amt?.e ?? es.find((e) => e.page !== null) ?? es[0];
    const verbatim = !!amt && !!amt.e.quote && parseAmounts(amt.e.quote).some((x) => x.value === amt.a.value);
    let certainty: Certainty, why: string;
    if (isContradicted) { certainty = "lav"; why = "Dokumenterne er ikke enige om dette."; }
    else if (src.page === null) { certainty = "lav"; why = "Der er ikke noget sidetal at tjekke oplysningen på."; }
    else if (status === "usikkert") { certainty = "lav"; why = "Det fremgår ikke, om det er vedtaget."; }
    else if (status === "planlagt") { certainty = "middel"; why = amt ? "Beløbet er et skøn fra en plan eller rapport og er ikke vedtaget." : "Det er planlagt, men ikke vedtaget."; }
    else if (amt && !verbatim && es.length === 1) { certainty = "middel"; why = "Beløbet står i gennemgangen af dokumentet med sidetal, men uden ordret citat."; }
    else { certainty = "hoej"; why = es.length > 1 ? "Står i flere dokumenter med sidetal." : amt ? "Beløbet står ordret i dokumentet med sidetal." : "Står i dokumentet med sidetal."; }

    // The investor's share: only one-off totals for the whole association.
    let share: Share | null = null, shareNote: string | null = null;
    if (amt) {
      const shareable = type === "vedtaget_arbejde" || type === "planlagt_arbejde" || type === "gaeld" || type === "ekstra_indbetaling" || type === "skade";
      if (status === "udfoert") shareNote = "Arbejdet er udført, så der er ikke regnet en andel.";
      else if (amt.a.per === "fordelingstal") shareNote = "Beløbet er pr. fordelingstal. Gang det med lejlighedens fordelingstal, og tjek i dokumentet, om det er pr. måned eller pr. år.";
      else if (amt.a.per) shareNote = `Beløbet er pr. ${PER_LABEL[amt.a.per]}, så der er ikke regnet en andel.`;
      else if (!s.fordeles || !shareable) shareNote = "Beløbet fordeles ikke efter fordelingstal.";
      else if (!basis) shareNote = note;
      if (!shareNote && basis) share = shareOf(amt.a.value, basis);
    }

    flags.push({
      title, type, status, level, amount: amt ? amt.a.value : null, amountSource: amt ? srcOf(amt.e) : null, year, detail,
      sources: unique(es.map(srcOf), (x) => `${x.docId}:${x.page}`), certainty, certaintyWhy: why, share, shareNote, contradicted: isContradicted, entries: es.map((e) => e.id),
    });
  }

  // High risks the match left out are still shown: nothing a document called "høj" disappears.
  for (const e of entries) {
    if (e.kind !== "risiko" || e.level !== "hoej" || used.has(e.id)) continue;
    flags.push({
      title: e.label, type: "andet", status: "usikkert", level: "hoej", amount: null, amountSource: null, year: null, detail: e.text, sources: [srcOf(e)],
      certainty: e.page === null ? "lav" : "middel", certaintyWhy: e.page === null ? "Der er ikke noget sidetal at tjekke oplysningen på." : "Står i dokumentet med sidetal, men er ikke sat sammen med de andre dokumenter.",
      share: null, shareNote: null, contradicted: contradicted.has(e.id), entries: [e.id],
    });
  }

  // Priority: level, then the investor's share (or the total), then the nearest year.
  const weight = (f: Flag) => f.share?.amount ?? (f.amount !== null && basis ? (f.amount * basis.taeller) / basis.naevner : f.amount ?? 0);
  flags.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || Number(b.status !== "udfoert") - Number(a.status !== "udfoert") || weight(b) - weight(a) || (a.year ?? 9999) - (b.year ?? 9999));

  const sum = (fs: Flag[]) => fs.reduce((t, f) => t + (f.share?.amount ?? 0), 0);
  const shared = flags.filter((f) => f.share);
  const shareTotals = basis ? {
    vedtaget: sum(shared.filter((f) => f.type !== "gaeld" && f.status === "vedtaget")),
    planlagt: sum(shared.filter((f) => f.type !== "gaeld" && f.status !== "vedtaget")),
    gaeld: sum(shared.filter((f) => f.type === "gaeld")),
    total: sum(shared),
  } : null;

  const types = new Set(docs.map((d) => d.type));
  return {
    flags,
    contradictions,
    fordelingstal: basis,
    fordelingstalNote: note,
    shareTotals,
    rental: docs.filter((d) => d.rental && d.rental.allowed !== "ukendt").map((d) => ({ allowed: d.rental!.allowed, note: d.rental!.note, source: { docId: d.id, docTitle: d.title || d.name, docType: d.type, page: d.rental!.page, quote: null } })),
    documents: docs.map((d) => ({ id: d.id, title: d.title || d.name, type: d.type, pages: d.pages })),
    missing: opts.kind === "hus" ? [] : DOC_NEEDS.filter(([t]) => !types.has(t)).map(([, label]) => label),
    matchedBy: match ? opts.matchedBy ?? "model" : "kode",
  };
}
