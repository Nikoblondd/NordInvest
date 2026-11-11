/*
 * Reads a lokalplan PDF once and keeps what an investor needs from it.
 *
 * The plan PDF (the `doklink` from Plandata) is downloaded once and sent to the
 * model as a document block, with a fixed schema for the answer. Every field
 * carries the paragraph and the PDF page it was read from. The result is saved
 * once per plan id in the shared cache and never read again.
 *
 * Model: Claude Sonnet 5.5 through the Message Batches API (half price), with
 * OpenAI as the fallback when Claude cannot answer, the same order as
 * src/lib/ai-json.ts. Nothing here runs on a request from a member: the batch
 * script (scripts/lokalplan-batch.ts) does the reading, the route only returns
 * what is stored.
 */

import Anthropic from "@anthropic-ai/sdk";
import { readCache, writeCache } from "@/lib/app/store";

export const CLAUDE_MODEL = "claude-sonnet-5-5";
export const OPENAI_MODEL = process.env.OPENAI_TEXT_MODEL || "gpt-4.1";
/** Bump when the schema or the prompt changes in a way that makes old results wrong. */
export const SCHEMA_VERSION = 1;

/** USD per million tokens. Claude batch requests cost half of this. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "gpt-4.1": { input: 2, output: 8 },
};

// ---------------------------------------------------------------------------
// The result an investor reads
// ---------------------------------------------------------------------------

/** Where in the plan a value was read: the paragraph ("§ 5.2") and the PDF page (first page is 1). */
export type Kilde = { paragraf: string | null; side: number | null };
export type Felt<T> = { vaerdi: T | null } & Kilde;

export const ANVENDELSER = ["bolig", "erhverv", "blandet", "offentlig", "rekreativ", "teknisk", "andet"] as const;
export const STATUSSER = ["forslag", "vedtaget", "aflyst", "ukendt"] as const;
export const KRAVTYPER = [
  "grundejerforening", "tilslutningspligt", "parkeringsanlaeg", "vej-og-sti", "stoejafskaermning", "regnvand",
  "faellesarealer", "beplantning", "materialer", "bevaring-og-nedrivning", "almene-boliger", "bopaelspligt",
  "udstykning", "udbygningsaftale", "ibrugtagning", "andet",
] as const;

export type Delomraade = {
  navn: string;
  type: "delomraade" | "byggefelt";
  anvendelse: string | null;
  bebyggelsesprocent: number | null;
  maxEtagearealM2: number | null;
  maxHoejdeM: number | null;
  maxEtager: number | null;
  antalBoliger: number | null;
} & Kilde;

export type LokalplanUdtraek = {
  plan: { navn: string | null; nummer: string | null; kommune: string | null };
  status: {
    status: (typeof STATUSSER)[number];
    /** Dates are YYYY-MM-DD. */
    forslagsdato: Felt<string>;
    hoeringsfrist: Felt<string>;
    vedtaget: Felt<string>;
  };
  anvendelse: { kategori: (typeof ANVENDELSER)[number]; beskrivelse: string | null } & Kilde;
  /** The number of homes the plan allows or expects in total. */
  antalBoliger: Felt<number>;
  /** The highest value allowed anywhere in the plan; the parts are in `delomraader`. */
  bebyggelsesprocent: Felt<number>;
  maxEtagearealM2: Felt<number>;
  maxHoejdeM: Felt<number>;
  maxEtager: Felt<number>;
  delomraader: Delomraade[];
  parkering: { tekst: string | null; pladserPrBolig: number | null } & Kilde;
  bevaring: { findes: boolean; beskrivelse: string | null } & Kilde;
  /** Bans and demands that cost the owner or the developer money. */
  krav: ({ type: (typeof KRAVTYPER)[number]; tekst: string } & Kilde)[];
  noter: string | null;
};

export type LokalplanRecord = {
  planId: string;
  doklink: string;
  schema: number;
  /** The model that answered. */
  model: string;
  /** Read through the Message Batches API (half price). */
  batch: boolean;
  /** Whether the model was given the PDF itself or the text taken out of it (too large a file). */
  input: "pdf" | "tekst";
  pages: number;
  readAt: string;
  usage: { input: number; output: number };
  udtraek: LokalplanUdtraek;
};

// ---------------------------------------------------------------------------
// The schema the model answers in
// ---------------------------------------------------------------------------
// No union types and no optional fields, so the same schema is valid for both
// Claude's and OpenAI's structured outputs. "Not stated in the plan" is
// `fundet: false` on a field and -1 on a number inside a list; `normalise`
// turns both into null.

type Schema = Record<string, unknown>;
const obj = (properties: Record<string, Schema>, description?: string): Schema =>
  ({ type: "object", ...(description ? { description } : {}), properties, required: Object.keys(properties), additionalProperties: false });
const str = (description: string): Schema => ({ type: "string", description });
const kilde = {
  paragraf: str('Paragraffen værdien står i, fx "§ 5.2". Står den kun i redegørelsen: "Redegørelse". Tom streng, hvis værdien ikke findes.'),
  side: { type: "integer", description: "PDF-sidens nummer, hvor forsiden er side 1 (ikke det trykte sidetal). 0, hvis værdien ikke findes." },
};
const felt = (type: "number" | "string", description: string): Schema =>
  obj({
    fundet: { type: "boolean", description: "false, hvis planen ikke angiver værdien. Gæt aldrig." },
    vaerdi: { type, description: `${description} ${type === "number" ? "0" : "Tom streng"}, hvis fundet er false.` },
    ...kilde,
  });
const tal = (description: string): Schema => ({ type: "number", description: `${description} -1, hvis ikke angivet.` });

export const WIRE_SCHEMA: Schema = obj({
  plan: obj({ navn: str("Planens navn."), nummer: str("Planens nummer, som det står i planen."), kommune: str("Kommunens navn.") }),
  status: obj({
    status: { type: "string", enum: [...STATUSSER], description: "forslag: planen er i høring. vedtaget: endeligt vedtaget. aflyst: planen ophæver kun en anden plan." },
    forslagsdato: felt("string", "Datoen, forslaget blev vedtaget eller offentliggjort, som ÅÅÅÅ-MM-DD."),
    hoeringsfrist: felt("string", "Sidste dag for høringssvar, som ÅÅÅÅ-MM-DD."),
    vedtaget: felt("string", "Datoen, planen blev endeligt vedtaget, som ÅÅÅÅ-MM-DD."),
  }),
  anvendelse: obj({
    kategori: { type: "string", enum: [...ANVENDELSER], description: "bolig, erhverv (også butikker og center uden boliger), blandet (bolig sammen med erhverv eller center), offentlig, rekreativ, teknisk eller andet." },
    beskrivelse: str("Kort på dansk: hvad området må bruges til, fx 'tæt-lav boliger' eller 'etageboliger og butikker i stueetagen'."),
    ...kilde,
  }),
  antalBoliger: felt("number", "Det samlede antal boliger, planen giver mulighed for. Er der et interval, det højeste tal."),
  bebyggelsesprocent: felt("number", "Den højeste bebyggelsesprocent, planen tillader noget sted i området."),
  maxEtagearealM2: felt("number", "Det samlede højeste etageareal i m², hvis planen angiver et (i stedet for eller ud over en procent)."),
  maxHoejdeM: felt("number", "Den højeste bygningshøjde i meter over terræn eller niveauplan, planen tillader noget sted (også når planen kalder det byggehøjdegrænse eller bygningskote over reguleret terræn). Kun når højden alene er angivet som en absolut kote (DVR90), er fundet false, og koten nævnes i noter."),
  maxEtager: felt("number", "Det højeste antal etager, planen tillader noget sted. 1,5 etage skrives 1.5."),
  delomraader: {
    type: "array",
    description: "Et element pr. delområde og pr. byggefelt med egne regler. Tom liste, hvis planen ikke er opdelt.",
    items: obj({
      navn: str('Navnet i planen, fx "Delområde I" eller "Byggefelt B2".'),
      type: { type: "string", enum: ["delomraade", "byggefelt"] },
      anvendelse: str("Hvad denne del må bruges til. Tom streng, hvis ikke angivet særskilt."),
      bebyggelsesprocent: tal("Bebyggelsesprocent for denne del."),
      maxEtagearealM2: tal("Højeste etageareal i m² for denne del."),
      maxHoejdeM: tal("Højeste bygningshøjde i meter for denne del."),
      maxEtager: tal("Højeste antal etager for denne del."),
      antalBoliger: tal("Højeste antal boliger i denne del."),
      ...kilde,
    }),
  },
  parkering: obj({
    fundet: { type: "boolean", description: "false, hvis planen ikke har et parkeringskrav." },
    tekst: str("Parkeringskravet kort, med alle normer, fx '1,5 plads pr. bolig, 1 plads pr. 50 m² erhverv'."),
    pladserPrBolig: tal("Antal bilparkeringspladser pr. bolig. Er der flere normer, den for den mest almindelige boligtype i planen."),
    ...kilde,
  }),
  bevaring: obj({
    findes: { type: "boolean", description: "true, hvis planen udpeger bevaringsværdige bygninger eller forbyder nedrivning af bestemte bygninger. Bevaringsværdige træer og beplantning tæller ikke her; de hører under krav." },
    beskrivelse: str("Hvilke bygninger, og hvad der gælder for dem. Tom streng, hvis findes er false."),
    ...kilde,
  }),
  krav: {
    type: "array",
    description: "Forbud og krav, der koster ejeren eller bygherren penge. Kun det, planen selv bestemmer. Højst 12, de dyreste først.",
    items: obj({
      type: { type: "string", enum: [...KRAVTYPER] },
      tekst: str("Kravet i én sætning på dansk, med tal hvor planen har dem."),
      ...kilde,
    }),
  },
  noter: str("Forbehold, en læser skal kende: modstridende tal, højde angivet som kote, bestemmelser der kun gælder dele af området. Tom streng, hvis der ingen er."),
});

export const SYSTEM = `Du læser en dansk lokalplan for en ejendomsinvestor og udfylder et fast skema.

Regler:
- Brug kun det, der står i dokumentet. Står en værdi ikke i planen, sættes fundet til false. Gæt aldrig, og regn ikke en værdi ud fra andre.
- Bestemmelserne (paragrafferne) går forud for redegørelsen. Står en værdi kun i redegørelsen, er paragraffen "Redegørelse".
- Værdier, der kun beskriver gældende kommuneplanrammer eller andre planer, er ikke lokalplanens egne og tages ikke med.
- Hvert felt har paragraf og PDF-side. Siden er sidens nummer i filen, hvor forsiden er side 1. Er dokumentet givet som tekst, står sidens nummer i mærket [SIDE n] før sidens tekst.
- Har delområder eller byggefelter forskellige grænser, er feltet øverst den højeste værdi i planen, og hver del står i delomraader.
- Status: Står der "forslag" på planen, eller er der en høringsperiode uden en endelig vedtagelse, er planen et forslag. Datoer skrives ÅÅÅÅ-MM-DD.
- Krav, der koster penge: medlemspligt af grundejerforening, tilslutning til kollektiv varmeforsyning, parkeringskælder, anlæg af veje og stier, støjafskærmning, håndtering af regnvand på egen grund, fælles opholdsarealer, beplantning, materialekrav, bevaring og nedrivningsforbud, almene boliger, bopælspligt, mindste grundstørrelser, og hvad der skal være anlagt før ibrugtagning.
- Skriv kort og på dansk.`;

const USER = "Læs lokalplanen, og udfyld skemaet.";

// ---------------------------------------------------------------------------
// From the model's answer to the stored result
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;
const rec = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const number = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const page = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : null);
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const source = (r: Raw, found: boolean): Kilde => ({ paragraf: found ? text(r.paragraf) : null, side: found ? page(r.side) : null });
const isoDate = (v: unknown): string | null => {
  const s = text(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

function numField(v: unknown): Felt<number> {
  const r = rec(v);
  const value = r.fundet === true ? number(r.vaerdi) : null;
  // A found value of 0 is the "not found" filler, never a real limit.
  const vaerdi = value === 0 ? null : value;
  return { vaerdi, ...source(r, vaerdi !== null) };
}
function dateField(v: unknown): Felt<string> {
  const r = rec(v);
  const vaerdi = r.fundet === true ? isoDate(r.vaerdi) : null;
  return { vaerdi, ...source(r, vaerdi !== null) };
}

/** The model's answer (wire format) as the stored result. Tolerates missing parts; never throws. */
export function normalise(wire: unknown): LokalplanUdtraek {
  // gpt-4.1 sometimes writes "§" as a broken escape (NUL + "a7"): repair it before anything is stored.
  try { wire = JSON.parse(JSON.stringify(wire).replace(/\\u0000a7/gi, "§").replace(/\\u0000/g, "")); } catch { /* keep as is */ }
  const w = rec(wire);
  const plan = rec(w.plan), status = rec(w.status), anv = rec(w.anvendelse), park = rec(w.parkering), bev = rec(w.bevaring);
  const parkFound = park.fundet === true;
  const bevFound = bev.findes === true;
  return {
    plan: { navn: text(plan.navn), nummer: text(plan.nummer), kommune: text(plan.kommune) },
    status: {
      status: pick(status.status, STATUSSER, "ukendt"),
      forslagsdato: dateField(status.forslagsdato),
      hoeringsfrist: dateField(status.hoeringsfrist),
      vedtaget: dateField(status.vedtaget),
    },
    anvendelse: { kategori: pick(anv.kategori, ANVENDELSER, "andet"), beskrivelse: text(anv.beskrivelse), ...source(anv, true) },
    antalBoliger: numField(w.antalBoliger),
    bebyggelsesprocent: numField(w.bebyggelsesprocent),
    maxEtagearealM2: numField(w.maxEtagearealM2),
    maxHoejdeM: numField(w.maxHoejdeM),
    maxEtager: numField(w.maxEtager),
    delomraader: (Array.isArray(w.delomraader) ? w.delomraader : []).map(rec).filter((d) => text(d.navn)).map((d) => ({
      navn: text(d.navn)!,
      type: pick(d.type, ["delomraade", "byggefelt"] as const, "delomraade"),
      anvendelse: text(d.anvendelse),
      bebyggelsesprocent: number(d.bebyggelsesprocent),
      maxEtagearealM2: number(d.maxEtagearealM2),
      maxHoejdeM: number(d.maxHoejdeM),
      maxEtager: number(d.maxEtager),
      antalBoliger: number(d.antalBoliger),
      ...source(d, true),
    })),
    parkering: { tekst: parkFound ? text(park.tekst) : null, pladserPrBolig: parkFound ? number(park.pladserPrBolig) : null, ...source(park, parkFound) },
    bevaring: { findes: bevFound, beskrivelse: bevFound ? text(bev.beskrivelse) : null, ...source(bev, bevFound) },
    krav: (Array.isArray(w.krav) ? w.krav : []).map(rec).filter((k) => text(k.tekst)).map((k) => ({ type: pick(k.type, KRAVTYPER, "andet"), tekst: text(k.tekst)!, ...source(k, true) })),
    noter: text(w.noter),
  };
}

/** The first JSON object in a model answer, or null. */
export function parseJson(s: string): unknown {
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// ---------------------------------------------------------------------------
// The PDF
// ---------------------------------------------------------------------------

/** What is sent to the model for one plan. `text` is only set when the PDF is too large to send as it is. */
export type PlanInput = { planId: string; doklink: string; pdf: Uint8Array; pages: number; text: string | null };

/** Largest PDF a provider takes as a document. Above this the page text is sent instead. */
export const LIMITS = {
  claude: { bytes: 22 * 1024 * 1024, pages: 600 },
  openai: { bytes: 20 * 1024 * 1024, pages: 100 },
} as const;
export const fitsAsPdf = (input: Pick<PlanInput, "pdf" | "pages">, provider: keyof typeof LIMITS): boolean =>
  input.pdf.byteLength <= LIMITS[provider].bytes && input.pages <= LIMITS[provider].pages;

export const validPlanId = (id: string): boolean => /^\d{1,12}$/.test(id);

/** Only Plandata's own document host is ever fetched. */
export const validDoklink = (url: string): boolean => {
  try { const u = new URL(url); return u.protocol === "https:" && u.hostname === "dokument.plandata.dk" && u.pathname.toLowerCase().endsWith(".pdf"); } catch { return false; }
};

/** Download the plan PDF. One request; the caller keeps the bytes. */
export async function fetchPlanPdf(doklink: string): Promise<Uint8Array> {
  if (!validDoklink(doklink)) throw new Error("doklink er ikke en PDF hos dokument.plandata.dk");
  const r = await fetch(doklink, { headers: { "user-agent": "nordinvest/1.0 (lokalplan-laeser)" }, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`PDF kunne ikke hentes: ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") throw new Error("doklink gav ikke en PDF");
  return bytes;
}

type PdfDoc = { numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }>; destroy(): Promise<void> };
async function openPdf(pdf: Uint8Array): Promise<PdfDoc> {
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as { getDocument(o: object): { promise: Promise<PdfDoc> } };
  // pdf.js takes over the buffer it is given, so it gets a copy.
  return pdfjs.getDocument({ data: pdf.slice(), useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
}

export async function pdfPageCount(pdf: Uint8Array): Promise<number> {
  const doc = await openPdf(pdf);
  try { return doc.numPages; } finally { await doc.destroy(); }
}

/** The text of every page, each preceded by a [SIDE n] mark so the model can cite the page. */
export async function pdfText(pdf: Uint8Array): Promise<string> {
  const doc = await openPdf(pdf);
  try {
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      out.push(`[SIDE ${n}]\n${items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ").trim()}`);
    }
    return out.join("\n\n");
  } finally { await doc.destroy(); }
}

/** Download a plan and get it ready for a provider. The text is only taken out when the PDF is too large to send. */
export async function preparePlan(planId: string, doklink: string, provider: keyof typeof LIMITS, pdf?: Uint8Array): Promise<PlanInput> {
  const bytes = pdf ?? (await fetchPlanPdf(doklink));
  const pages = await pdfPageCount(bytes);
  const input: PlanInput = { planId, doklink, pdf: bytes, pages, text: null };
  if (!fitsAsPdf(input, provider)) input.text = await pdfText(bytes);
  return input;
}

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
const asText = (input: PlanInput): string => `Lokalplanen som tekst, side for side:\n\n${input.text}\n\n${USER}`;

// ---------------------------------------------------------------------------
// Claude: Message Batches
// ---------------------------------------------------------------------------

export type Answer = { ok: true; udtraek: LokalplanUdtraek; model: string; input: "pdf" | "tekst"; usage: { input: number; output: number } } | { ok: false; error: string };

/** A client for Anthropic's own API. The base URL is fixed so a proxy set in the shell is never used for plan documents. */
export const claudeClient = (apiKey: string): Anthropic => new Anthropic({ apiKey, baseURL: "https://api.anthropic.com" });

export function claudeParams(input: PlanInput): Anthropic.Messages.MessageCreateParamsNonStreaming {
  const asPdf = input.text === null;
  return {
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: WIRE_SCHEMA } },
    messages: [{
      role: "user",
      content: asPdf
        ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: base64(input.pdf) } }, { type: "text", text: USER }]
        : [{ type: "text", text: asText(input) }],
    }],
  };
}

export const customId = (planId: string): string => `plan-${planId}`;

/** Send the plans as one batch. Returns the batch id; the answers are collected later with `claudeBatchResults`. */
export async function claudeBatchCreate(client: Anthropic, inputs: PlanInput[]): Promise<string> {
  const batch = await client.messages.batches.create({ requests: inputs.map((i) => ({ custom_id: customId(i.planId), params: claudeParams(i) })) });
  return batch.id;
}

/** "ended" when every request in the batch has an answer. */
export async function claudeBatchStatus(client: Anthropic, batchId: string): Promise<{ ended: boolean; processing: number; succeeded: number; errored: number }> {
  const b = await client.messages.batches.retrieve(batchId);
  return { ended: b.processing_status === "ended", processing: b.request_counts.processing, succeeded: b.request_counts.succeeded, errored: b.request_counts.errored };
}

export function claudeAnswer(message: Anthropic.Messages.Message, input: "pdf" | "tekst"): Answer {
  if (message.stop_reason === "refusal") return { ok: false, error: "Claude afviste dokumentet" };
  if (message.stop_reason === "max_tokens") return { ok: false, error: "Claude nåede ikke at skrive hele svaret" };
  const wire = parseJson(message.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
  if (!wire) return { ok: false, error: "Claude svarede uden JSON" };
  const u = message.usage;
  return { ok: true, udtraek: normalise(wire), model: message.model, input, usage: { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens } };
}

/** The answers of an ended batch, by plan id. Results arrive in any order. */
export async function claudeBatchResults(client: Anthropic, batchId: string, inputs: Map<string, "pdf" | "tekst">): Promise<Map<string, Answer>> {
  const out = new Map<string, Answer>();
  for await (const r of await client.messages.batches.results(batchId)) {
    const planId = r.custom_id.replace(/^plan-/, "");
    if (r.result.type === "succeeded") out.set(planId, claudeAnswer(r.result.message, inputs.get(planId) ?? "pdf"));
    else out.set(planId, { ok: false, error: r.result.type === "errored" ? `Claude: ${r.result.error.error.message.slice(0, 120)}` : `Claude: ${r.result.type}` });
  }
  return out;
}

// ---------------------------------------------------------------------------
// OpenAI: the fallback
// ---------------------------------------------------------------------------

export function openaiBody(input: PlanInput): Record<string, unknown> {
  const asPdf = input.text === null;
  return {
    model: OPENAI_MODEL,
    temperature: 0,
    max_tokens: 8000,
    response_format: { type: "json_schema", json_schema: { name: "lokalplan", strict: true, schema: WIRE_SCHEMA } },
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: asPdf
          ? [{ type: "file", file: { filename: `lokalplan-${input.planId}.pdf`, file_data: `data:application/pdf;base64,${base64(input.pdf)}` } }, { type: "text", text: USER }]
          : [{ type: "text", text: asText(input) }],
      },
    ],
  };
}

export async function openaiExtract(apiKey: string, input: PlanInput): Promise<Answer> {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(openaiBody(input)),
    signal: AbortSignal.timeout(300_000),
  }).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }) as unknown as Response);
  const j = (await r.json().catch(() => null)) as { model?: string; choices?: { finish_reason?: string; message?: { content?: string; refusal?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } } | null;
  if (!r.ok) return { ok: false, error: `${OPENAI_MODEL}: ${r.status} ${j?.error?.message?.slice(0, 160) ?? ""}` };
  const choice = j?.choices?.[0];
  if (choice?.message?.refusal) return { ok: false, error: `${OPENAI_MODEL} afviste dokumentet` };
  if (choice?.finish_reason === "length") return { ok: false, error: `${OPENAI_MODEL} nåede ikke at skrive hele svaret` };
  const wire = parseJson(choice?.message?.content ?? "");
  if (!wire) return { ok: false, error: `${OPENAI_MODEL} svarede uden JSON` };
  return { ok: true, udtraek: normalise(wire), model: OPENAI_MODEL, input: asInput(input), usage: { input: j?.usage?.prompt_tokens ?? 0, output: j?.usage?.completion_tokens ?? 0 } };
}

const asInput = (input: PlanInput): "pdf" | "tekst" => (input.text === null ? "pdf" : "tekst");

// ---------------------------------------------------------------------------
// Stored once per plan id
// ---------------------------------------------------------------------------

export const cacheName = (planId: string): string => `lokalplan-${planId}`;

/** The stored reading of a plan, or null when it has not been read. Never expires. */
export async function storedExtract(planId: string): Promise<LokalplanRecord | null> {
  if (!validPlanId(planId)) return null;
  const r = await readCache<LokalplanRecord>(cacheName(planId), Infinity);
  return r && r.planId === planId && r.udtraek ? r : null;
}

export function toRecord(input: PlanInput, a: Extract<Answer, { ok: true }>, batch = false, now = new Date()): LokalplanRecord {
  return { planId: input.planId, doklink: input.doklink, schema: SCHEMA_VERSION, model: a.model, batch, input: a.input, pages: input.pages, readAt: now.toISOString(), usage: a.usage, udtraek: a.udtraek };
}

/** Save a reading. Does nothing when the plan already has one: a plan is read once. */
export async function storeExtract(record: LokalplanRecord): Promise<"gemt" | "fandtes"> {
  if (!validPlanId(record.planId)) throw new Error("ugyldigt plan-id");
  if (await storedExtract(record.planId)) return "fandtes";
  await writeCache(cacheName(record.planId), record);
  return "gemt";
}

/** What one reading cost in USD. Claude batch requests are half price. */
export function costUsd(model: string, usage: { input: number; output: number }, batch = false): number | null {
  const p = PRICES[model] ?? PRICES[Object.keys(PRICES).find((k) => model.startsWith(k)) ?? ""];
  if (!p) return null;
  return ((usage.input * p.input + usage.output * p.output) / 1_000_000) * (batch ? 0.5 : 1);
}

// ---------------------------------------------------------------------------
// One plan, now (a member asks from the map)
// ---------------------------------------------------------------------------

const WFS = "https://geoserver.plandata.dk/geoserver/ows";

/** The plan's PDF link from Plandata, or null when the plan is unknown or has no PDF. */
export async function plandataDoklink(planId: string): Promise<string | null> {
  if (!validPlanId(planId)) return null;
  for (const layer of ["forslag", "vedtaget"]) {
    const url = `${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=pdk:theme_pdk_lokalplan_${layer}&outputFormat=application/json&count=1&propertyName=planid,doklink&CQL_FILTER=${encodeURIComponent(`planid=${planId}`)}`;
    const j = (await fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => r.json()).catch(() => null)) as { features?: { properties: { doklink?: string } }[] } | null;
    const doklink = j?.features?.[0]?.properties.doklink;
    if (doklink && validDoklink(doklink)) return doklink;
  }
  return null;
}

/** One direct Claude request (full price, answers in a minute or two instead of within the hour). */
export async function claudeExtract(apiKey: string, input: PlanInput): Promise<Answer> {
  try {
    const message = await claudeClient(apiKey).messages.create(claudeParams(input), { timeout: 240_000, maxRetries: 0 });
    return claudeAnswer(message, asInput(input));
  } catch (e) {
    return { ok: false, error: `Claude: ${e instanceof Anthropic.APIError ? `${e.status ?? ""} ${e.message}` : String(e)}`.slice(0, 200) };
  }
}

const lockName = (planId: string): string => `lokalplan-laeser-${planId}`;
const LOCK_MS = 6 * 60 * 1000;

export type ReadNow =
  | { status: "klar"; record: LokalplanRecord }
  /** Another request is reading this plan right now; ask again in a moment. */
  | { status: "i-gang" }
  | { status: "fejl"; error: string };

/**
 * The stored reading of a plan, or read it now and store it. Claude first, OpenAI when Claude cannot answer.
 * A plan that is stored is never read again, and a short lock keeps two members from paying for the same plan at once.
 */
export async function readPlanNow(planId: string): Promise<ReadNow> {
  if (!validPlanId(planId)) return { status: "fejl", error: "ugyldigt plan-id" };
  const stored = await storedExtract(planId);
  if (stored) return { status: "klar", record: stored };
  const lock = await readCache<{ released?: boolean }>(lockName(planId), LOCK_MS);
  if (lock && !lock.released) return { status: "i-gang" };
  const akey = process.env.ANTHROPIC_API_KEY, okey = process.env.OPENAI_API_KEY;
  if (!akey && !okey) return { status: "fejl", error: "Ingen AI-nøgle på serveren." };
  const doklink = await plandataDoklink(planId);
  if (!doklink) return { status: "fejl", error: "Planen har ingen PDF hos Plandata." };
  await writeCache(lockName(planId), { released: false });
  const errors: string[] = [];
  try {
    const pdf = await fetchPlanPdf(doklink);
    let answer: Answer | null = null, input: PlanInput | null = null;
    if (akey) {
      input = await preparePlan(planId, doklink, "claude", pdf);
      answer = await claudeExtract(akey, input);
      if (!answer.ok) errors.push(answer.error);
    }
    if (!answer?.ok && okey) {
      input = await preparePlan(planId, doklink, "openai", pdf);
      answer = await openaiExtract(okey, input);
      // A PDF the provider will not take as a file is sent once more as text.
      if (!answer.ok && input.text === null) {
        errors.push(answer.error);
        input = { ...input, text: await pdfText(pdf) };
        answer = await openaiExtract(okey, input);
      }
      if (!answer.ok) errors.push(answer.error);
    }
    if (!answer?.ok || !input) return { status: "fejl", error: errors.join(" | ").slice(0, 400) };
    const record = toRecord(input, answer);
    await storeExtract(record);
    return { status: "klar", record };
  } catch (e) {
    return { status: "fejl", error: String((e as Error).message ?? e).slice(0, 200) };
  } finally {
    await writeCache(lockName(planId), { released: true });
  }
}
