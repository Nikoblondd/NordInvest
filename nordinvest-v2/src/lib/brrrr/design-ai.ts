/*
 * The two agents behind Arkitektforslag. Both run on the server.
 *
 *  - Architect agent (Claude, vision): reads today's plan, the listing's floor plan and the
 *    interior photos together; reads doors, windows and fixed installations; considers several
 *    directions and challenges the first; proposes OPERATIONS only. lib/brrrr/design applies
 *    and validates them in code.
 *  - Visualisation agent: renders an after picture from an original photo with Higgsfield,
 *    then has Claude compare it with the photo and the approved plan. Only a picture that
 *    passes is kept. Without access to Higgsfield or to the checker it says so and makes nothing up.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import Anthropic from "@anthropic-ai/sdk";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseJson } from "@/lib/vision-images";
import { ROOM_LABEL, type RoomKind } from "./floorplan";
import type { Concept, DesignOp, Direction, Figure, Finish, FinishArea, Fixture } from "./design";

export const ARCHITECT_MODEL = process.env.NORDINVEST_ARCHITECT_MODEL || "claude-opus-5-5";
const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];

type Img = { media_type: string; data: string };

/** One Claude call with images, adaptive thinking and server-side fallback; plain retry if the fallback beta is refused. */
export async function claudeJson(system: string, content: any[], opts: { maxTokens: number; effort: "medium" | "high" | "xhigh"; timeoutMs: number; retries?: number; /** Called with the answer so far, as it is written (for progress). */ onText?: (snapshot: string) => void; onThinking?: () => void }): Promise<{ data: any | null; model: string | null; error: string | null }> {
  if (!process.env.ANTHROPIC_API_KEY) return { data: null, model: null, error: "ANTHROPIC_API_KEY mangler på serveren." };
  const client = new Anthropic({ timeout: opts.timeoutMs, maxRetries: opts.retries ?? 1 });
  const body: any = { model: ARCHITECT_MODEL, max_tokens: opts.maxTokens, thinking: { type: "adaptive" }, output_config: { effort: opts.effort }, system, messages: [{ role: "user", content }] };
  const watch = (st: any) => {
    if (opts.onText) st.on("text", (_d: string, snap: string) => opts.onText!(snap));
    if (opts.onThinking) st.on("thinking", () => opts.onThinking!());
    return st;
  };
  const read = (m: any) => {
    if (m?.stop_reason === "refusal") return { data: null, model: m.model ?? ARCHITECT_MODEL, error: "Modellen afviste opgaven." };
    const text = (m?.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    const data = parseJson(text);
    return { data, model: m?.model ?? ARCHITECT_MODEL, error: data ? null : m?.stop_reason === "max_tokens" ? "Svaret blev for langt og blev afbrudt." : "Svaret var ikke gyldig JSON." };
  };
  try {
    const m = await watch((client.beta.messages as any).stream({ ...body, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })).finalMessage();
    return read(m);
  } catch (e: any) {
    if (e?.status !== 400) return { data: null, model: null, error: /timed? ?out|timeout/i.test(String(e?.message ?? e?.name)) ? "Arkitekten nåede ikke at blive færdig i tide." : `AI-tjenesten svarede ikke (${e?.status ?? e?.message ?? "fejl"}).` };
  }
  try {
    const m = await watch((client.messages as any).stream(body)).finalMessage();
    return read(m);
  } catch (e: any) {
    return { data: null, model: null, error: `AI-tjenesten svarede ikke (${e?.status ?? e?.message ?? "fejl"}).` };
  }
}

export const ARCHITECT_SYSTEM = `Du er NordInvests arkitektteam: en erfaren dansk boligarkitekt, en indretningsarkitekt og en byggesagkyndig, der arbejder med boligflips. I tænker i rumkvalitet, dagslys, adgang, privatliv og hverdagsfunktion først; økonomi kommer bagefter.

Du får dagens plan som tal (rum med id, rektangler i meter, vægge), annoncens plantegning som billede og annoncens indvendige fotos. Plantegningsbilledet ligger, så billedets venstre kant er x=0, øverste kant er y=0, og billedets bredde svarer til den oplyste bredde i meter. Læs plantegning og fotos sammen.

Brug rum-id'er KUN i JSON-felterne roomId/room/a/b. I al tekst, brugeren læser, skriver du rummets navn.

OPGAVE 1, aflæsning (opfind intet):
- Aflæs døre, vinduer og åbne passager som linjestykker i meter på de vægge, planen har (x1,y1,x2,y2). Et vindue kan kun sidde på en ydre kant. Er tegningen uklar, så lad dem være og sæt doorsKnown/windowsKnown til false.
- Aflæs faste elementer, du faktisk kan se: køkken, bad/toilet, faldstamme, skorsten, trappe, skakt.
- Aflæs m², der står skrevet på tegningen, pr. rum-id.
- Bind hvert foto til ét rum-id (eller null) og beskriv kameraet: hvor det står, hvilken retning det ser, og hvilke vægge, vinduer og døre der ses. Giv en sikkerhed 0-1.
- Skriv præcist, hvad kilden ikke viser (fx vindueshøjder, væggenes type, installationer i vægge).

OPGAVE 2, forslag:
- Overvej mindst tre retninger. Udfordr den første idé. Mindst én retning skal være UDEN at flytte vægge (lys, loft, overflader, gulve, opbevaring, møbler, farver).
- Tænk bredt: ekstra værelse uden at ødelægge stuen, bedre brug af gangareal, flytning af køkken, åbning mellem køkken og stue, walk-in, bryggers, bedre opbevaring.
- Et nyt rum skal have realistisk adgang (ikke gennem et værelse eller bad) og dagslys fra et vindue, der allerede findes. Nye vægge må ikke ramme vinduer eller døre. Vinduer og facade ændres aldrig.
- Beskriv geometri KUN som operationer på dagens plan:
  {"op":"use","roomId":"<id>","kind":"<type>","name":"<navn>"}
  {"op":"merge","a":"<id>","b":"<id>","kind":"<type>","name":"<navn>"}   (væggen mellem a og b fjernes)
  {"op":"split","roomId":"<id>","axis":"x"|"y","at":<meter>,"newKind":"<type>","newName":"<navn>","newId":"<kort id, fx ny1>"}   (ny let væg; axis "x" = lodret væg ved x=at)
  {"op":"moveWall","a":"<id>","b":"<id>","to":<ny koordinat i meter>}
  {"op":"door","a":"<id>","b":"<id>","at":<meter fra væggens start (laveste x eller y)>,"width":<meter, mindst 0.8>}   (rum-id fra split må bruges)
  {"op":"closeDoor","openingId":"<id fra aflæsningen, fx d3>"}   (aflæsningens døre nummereres d1, d2… i den rækkefølge du giver dem; vinduer v1, v2…)
  Rumtyper: ${KINDS.join(", ")}.
- Overflader og indretning som "finishes": {"roomId":"<id eller null for hele boligen>","area":"gulv|vægge|loft|lys|køkken|bad|opbevaring|møbler|døre|farver","text":"konkret"}. Én sammenhængende udtryk, der passer til husets alder og arkitektur.
- buyerAppeal: kort, hvad en køber får ud af det. costWarning: hvor et dyrt indgreb æder gevinsten (eller null).
- figures: tal KUN når de følger af data i opgaven, altid med kilde. Ellers en tom liste.
- critique: dit eget argument mod retningen (null for den anbefalede).

Svar KUN med ét JSON-objekt:
{"reading":{"openings":[{"kind":"dør|vindue|åbning","room":"<id>","x1":0,"y1":0,"x2":0,"y2":0}],"doorsKnown":true,"windowsKnown":true,"fixtures":[{"roomId":"<id>","kind":"køkken|bad|toilet|faldstamme|skorsten|trappe|skakt|andet","note":"…"}],"labels":[{"roomId":"<id>","areaM2":0}],"photos":[{"index":1,"roomId":"<id eller null>","camera":"…","shows":"…","confidence":0.8}],"missing":["…"]},
"concept":{"expression":"…","palette":"…","materials":"…","light":"…"},
"directions":[{"id":"a","title":"…","idea":"…","quality":"…","ops":[],"finishes":[],"buyerAppeal":"…","costWarning":null,"figures":[],"critique":null}],
"recommended":"a"}
SPROG: Dansk, som en erfaren arkitekt skriver i en kort rapport til en investor. Konkret og nøgternt. Ingen superlativer, fyldord, udråbstegn eller salgssprog ("unik", "fantastisk", "drømmebolig", "løfter", "skaber en følelse af"). Hellere et tal eller et rum end et adjektiv.
LÆNGDE (hold dig til det):
- title: højst 6 ord. idea: højst 2 sætninger. quality: højst 2 sætninger. buyerAppeal: 1 sætning. costWarning og critique: højst 2 sætninger.
- concept.expression: højst 2 sætninger. palette, materials, light: hver én kort sætning.
- finishes: højst 6 pr. retning, hver højst 20 ord. missing: højst 6 punkter. camera og shows: højst 15 ord.`;

const s = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
const AREAS: FinishArea[] = ["gulv", "vægge", "loft", "lys", "køkken", "bad", "opbevaring", "møbler", "døre", "farver"];
const FIX: Fixture["kind"][] = ["køkken", "bad", "toilet", "faldstamme", "skorsten", "trappe", "skakt", "andet"];

/** Strict parsing of one operation. Anything malformed is reported, never repaired by guessing. */
function parseOp(o: any): DesignOp | string {
  const k = (x: unknown) => (KINDS.includes(x as RoomKind) ? (x as RoomKind) : null);
  switch (o?.op) {
    case "use": return s(o.roomId) && k(o.kind) ? { op: "use", roomId: s(o.roomId, 40), kind: k(o.kind)!, name: s(o.name, 40) || undefined } : "En ændring af rumtype manglede rum eller type.";
    case "merge": return s(o.a) && s(o.b) ? { op: "merge", a: s(o.a, 40), b: s(o.b, 40), kind: k(o.kind) ?? undefined, name: s(o.name, 40) || undefined } : "En sammenlægning manglede rum.";
    case "split": return s(o.roomId) && (o.axis === "x" || o.axis === "y") && Number.isFinite(n(o.at)) && k(o.newKind) ? { op: "split", roomId: s(o.roomId, 40), axis: o.axis, at: n(o.at), newKind: k(o.newKind)!, newName: s(o.newName, 40) || undefined, newId: s(o.newId, 24) || undefined } : "En opdeling manglede rum, retning, position eller type.";
    case "moveWall": return s(o.a) && s(o.b) && Number.isFinite(n(o.to)) ? { op: "moveWall", a: s(o.a, 40), b: s(o.b, 40), to: n(o.to) } : "En vægflytning manglede rum eller position.";
    case "door": return s(o.a) && s(o.b) && Number.isFinite(n(o.at)) && n(o.width) > 0 ? { op: "door", a: s(o.a, 40), b: s(o.b, 40), at: n(o.at), width: n(o.width) } : "En ny dør manglede rum, position eller bredde.";
    case "closeDoor": return s(o.openingId) ? { op: "closeDoor", openingId: s(o.openingId, 24) } : "En lukket dør manglede id.";
    default: return `Ukendt operation "${s(o?.op, 20)}".`;
  }
}

export type ParsedArchitect = {
  readingRaw: { kind: string; room?: string; x1: number; y1: number; x2: number; y2: number }[];
  doorsKnown: boolean; windowsKnown: boolean;
  fixtures: Fixture[]; labels: { roomId: string; areaM2: number }[];
  photos: { index: number; roomId: string | null; camera: string; shows: string; confidence: number }[];
  missing: string[];
  concept: Concept;
  directions: (Direction & { bad: string[] })[];
  recommended: string | null;
};

export function parseArchitect(j: any, roomIds: Set<string>): ParsedArchitect {
  const r = j?.reading ?? {};
  const directions = (Array.isArray(j?.directions) ? j.directions : []).slice(0, 5).map((d: any, i: number) => {
    const ops: DesignOp[] = [], bad: string[] = [];
    for (const o of Array.isArray(d?.ops) ? d.ops.slice(0, 12) : []) { const x = parseOp(o); if (typeof x === "string") bad.push(x); else ops.push(x); }
    const finishes: Finish[] = (Array.isArray(d?.finishes) ? d.finishes : []).slice(0, 24).map((f: any) => ({ roomId: roomIds.has(s(f?.roomId)) ? s(f.roomId) : null, area: AREAS.includes(f?.area) ? f.area : "farver", text: s(f?.text, 300) })).filter((f: Finish) => f.text);
    const figures: Figure[] = (Array.isArray(d?.figures) ? d.figures : []).slice(0, 6).map((f: any) => ({ label: s(f?.label, 80), value: s(f?.value, 60), source: s(f?.source, 160) })).filter((f: Figure) => f.label && f.value && f.source);
    return { id: s(d?.id, 12) || String.fromCharCode(97 + i), title: s(d?.title, 90) || `Retning ${i + 1}`, idea: s(d?.idea, 700), quality: s(d?.quality, 700), ops, finishes, buyerAppeal: s(d?.buyerAppeal, 500), costWarning: s(d?.costWarning, 400) || null, figures, critique: s(d?.critique, 400) || null, bad };
  });
  const seen = new Set<string>();
  for (const d of directions) { while (seen.has(d.id)) d.id = `${d.id}x`; seen.add(d.id); }
  return {
    readingRaw: (Array.isArray(r.openings) ? r.openings : []).slice(0, 80).map((o: any) => ({ kind: s(o?.kind, 10), room: s(o?.room, 40) || undefined, x1: n(o?.x1), y1: n(o?.y1), x2: n(o?.x2), y2: n(o?.y2) })),
    doorsKnown: r.doorsKnown === true, windowsKnown: r.windowsKnown === true,
    fixtures: (Array.isArray(r.fixtures) ? r.fixtures : []).slice(0, 30).filter((f: any) => roomIds.has(s(f?.roomId))).map((f: any) => ({ roomId: s(f.roomId), kind: FIX.includes(f?.kind) ? f.kind : "andet", note: s(f?.note, 200) })),
    labels: (Array.isArray(r.labels) ? r.labels : []).filter((l: any) => roomIds.has(s(l?.roomId)) && n(l?.areaM2) > 0.5 && n(l?.areaM2) < 300).map((l: any) => ({ roomId: s(l.roomId), areaM2: n(l.areaM2) })),
    photos: (Array.isArray(r.photos) ? r.photos : []).slice(0, 20).map((ph: any) => ({ index: Math.round(n(ph?.index)), roomId: roomIds.has(s(ph?.roomId)) ? s(ph.roomId) : null, camera: s(ph?.camera, 300), shows: s(ph?.shows, 300), confidence: Math.max(0, Math.min(1, n(ph?.confidence) || 0)) })).filter((ph: any) => ph.index >= 1),
    missing: (Array.isArray(r.missing) ? r.missing : []).slice(0, 12).map((x: unknown) => s(x, 240)).filter(Boolean),
    concept: { expression: s(j?.concept?.expression, 500), palette: s(j?.concept?.palette, 300), materials: s(j?.concept?.materials, 400), light: s(j?.concept?.light, 300) },
    directions,
    recommended: s(j?.recommended, 12) || null,
  };
}

/* ---------- Visualisation ---------- */

const CLI = [process.env.HIGGSFIELD_BIN, join(homedir(), ".local/bin/higgsfield"), "/usr/local/bin/higgsfield", "/opt/homebrew/bin/higgsfield"].find((p) => p && existsSync(p));
const HF_ID = () => process.env.HF_API_KEY_ID || process.env.HIGGSFIELD_API_KEY_ID;
const HF_SECRET = () => process.env.HF_API_KEY_SECRET || process.env.HIGGSFIELD_API_KEY_SECRET;
const HF_MODEL = () => process.env.HIGGSFIELD_IMAGE_MODEL;

/** Which Higgsfield route the server can use, or exactly why none. */
export function higgsfieldAccess(): { ok: true; via: "api" | "cli" } | { ok: false; reason: string } {
  if (HF_ID() && HF_SECRET()) {
    if (!HF_MODEL()) return { ok: false, reason: "Higgsfield-nøglen er sat, men HIGGSFIELD_IMAGE_MODEL (stien til en billedmodel, der tager et referencebillede) mangler." };
    return { ok: true, via: "api" };
  }
  if (CLI) return { ok: true, via: "cli" };
  return { ok: false, reason: "Higgsfield er ikke forbundet på serveren: HF_API_KEY_ID og HF_API_KEY_SECRET mangler. Ingen efterbilleder er lavet." };
}

const ASPECTS = ["1:1", "3:2", "2:3", "4:3", "3:4", "4:5", "5:4", "16:9", "9:16"] as const;
export function nearestAspect(r: number): string {
  return ASPECTS.map((a) => { const [w, h] = a.split(":").map(Number); return { a, d: Math.abs(Math.log(w / h / r)) }; }).sort((x, y) => x.d - y.d)[0].a;
}

/** Make one after picture from the original photo. Returns the image URL or why not. */
export async function renderWithHiggsfield(photo: { bytes: Buffer; type: string }, prompt: string, aspect: string, timeoutMs: number): Promise<{ url: string | null; provider: string; error: string | null }> {
  const acc = higgsfieldAccess();
  if (!acc.ok) return { url: null, provider: "higgsfield", error: acc.reason };
  if (acc.via === "api") {
    const auth = { authorization: `Key ${HF_ID()}:${HF_SECRET()}`, "content-type": "application/json" };
    const deadline = Date.now() + timeoutMs;
    try {
      const up = await fetch("https://api.higgsfield.ai/files/generate-upload-url", { method: "POST", headers: auth, body: JSON.stringify({ content_type: photo.type === "image/jpg" ? "image/jpeg" : photo.type }) });
      const uj = (await up.json().catch(() => null)) as { public_url?: string; upload_url?: string; upload_headers?: Record<string, string> } | null;
      if (!up.ok || !uj?.upload_url || !uj.public_url) return { url: null, provider: "higgsfield-api", error: `Higgsfield afviste upload af fotoet (${up.status}).` };
      const put = await fetch(uj.upload_url, { method: "PUT", headers: uj.upload_headers ?? { "content-type": photo.type }, body: new Uint8Array(photo.bytes) });
      if (!put.ok) return { url: null, provider: "higgsfield-api", error: `Fotoet kunne ikke lægges op hos Higgsfield (${put.status}).` };
      const model = HF_MODEL()!.replace(/^\/+/, "");
      const r = await fetch(`https://api.higgsfield.ai/${model}`, { method: "POST", headers: auth, body: JSON.stringify({ prompt, image_url: uj.public_url, image_urls: [uj.public_url], aspect_ratio: aspect }) });
      const rj = (await r.json().catch(() => null)) as { request_id?: string; status_url?: string; detail?: string } | null;
      if (!r.ok || !rj?.request_id) return { url: null, provider: `higgsfield-api:${model}`, error: `Higgsfield-modellen afviste opgaven (${r.status}${rj?.detail ? `: ${String(rj.detail).slice(0, 120)}` : ""}).` };
      while (Date.now() < deadline) {
        await new Promise((ok) => setTimeout(ok, 3000));
        const st = await fetch(`https://api.higgsfield.ai/requests/${rj.request_id}/status`, { headers: auth }).then((x) => x.json()).catch(() => null) as { status?: string; images?: { url: string }[]; error?: string } | null;
        if (st?.status === "completed") return { url: st.images?.[0]?.url ?? null, provider: `higgsfield-api:${model}`, error: st.images?.[0]?.url ? null : "Higgsfield gav intet billede." };
        if (st && ["failed", "nsfw", "canceled"].includes(st.status ?? "")) return { url: null, provider: `higgsfield-api:${model}`, error: `Higgsfield: ${st.status}${st.error ? ` (${st.error.slice(0, 120)})` : ""}.` };
      }
      return { url: null, provider: `higgsfield-api:${model}`, error: "Higgsfield blev ikke færdig i tide." };
    } catch (e: any) {
      return { url: null, provider: "higgsfield-api", error: `Higgsfield svarede ikke (${e?.message ?? "fejl"}).` };
    }
  }
  const dir = await mkdtemp(join(tmpdir(), "ni-vis-"));
  try {
    const file = join(dir, `foto.${photo.type.includes("png") ? "png" : photo.type.includes("webp") ? "webp" : "jpg"}`);
    await writeFile(file, photo.bytes);
    const run = (args: string[], ms: number) => new Promise<string>((resolve) => {
      execFile(CLI!, args, { timeout: ms, env: { ...process.env, HOME: homedir() }, maxBuffer: 4_000_000 }, (_err, stdout, stderr) => resolve(`${stdout}\n${stderr}`));
    });
    // Upload on its own first: the CLI's inline upload of a path fails its S3 signature (1.1.2).
    const up = await run(["upload", "create", file, "--json"], 60_000);
    const uploadId = up.match(/"id":\s*"([0-9a-f-]{36})"/)?.[1];
    if (!uploadId) return { url: null, provider: "higgsfield-cli:nano_banana_pro", error: `Fotoet kunne ikke sendes til Higgsfield${/auth|login/i.test(up) ? " (ikke logget ind)" : ""}.` };
    const out = await new Promise<string>((resolve) => {
      execFile(CLI!, ["generate", "create", "nano_banana_pro", "--prompt", prompt, "--image", uploadId, "--aspect_ratio", aspect, "--resolution", "1k", "--wait", "--wait-timeout", `${Math.round(timeoutMs / 1000)}s`], { timeout: timeoutMs + 15_000, env: { ...process.env, HOME: homedir() }, maxBuffer: 4_000_000 }, (_err, stdout, stderr) => resolve(`${stdout}\n${stderr}`));
    });
    const m = out.match(/https:\/\/\S+?\.(?:png|jpe?g|webp)(?:\?[^\s"']*)?/i);
    return { url: m ? m[0] : null, provider: "higgsfield-cli:nano_banana_pro", error: m ? null : `Higgsfield gav intet billede${/nsfw/i.test(out) ? " (Higgsfields indholdsfilter afviste fotoet)" : /credit/i.test(out) ? " (kreditter?)" : /auth|login/i.test(out) ? " (ikke logget ind)" : ""}.` };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export const CHECK_SYSTEM = `Du er kontrollant for NordInvests visualiseringer. Du får (1) det originale foto af et rum, (2) et efterbillede lavet af en billedmodel og (3) den godkendte plan for rummet. Afgør nøgternt, om efterbilledet viser SAMME rum fra SAMME kameravinkel med de godkendte ændringer og intet andet.
Afvis, hvis: kameravinklen er en anden; rummets form, loftshøjde eller væggenes placering er ændret ud over planen; vinduer er tilføjet, fjernet, flyttet eller ændret størrelse; døre er flyttet; faste elementer (skorsten, radiator under vindue, trappe, bjælker) er forsvundet eller flyttet uden at planen siger det; planens ændringer ikke ses; eller billedet ikke ligner et ægte foto.
Svar KUN med JSON: {"pass":true|false,"camera":"ok|afviger","shape":"ok|afviger","windows":"ok|afviger","doors":"ok|afviger","fixed":"ok|afviger","changes":"ok|mangler","reasons":["kort på dansk"]}`;

export async function checkVisual(before: Img, after: Img, spec: string): Promise<{ pass: boolean | null; reasons: string[]; model: string | null; error: string | null }> {
  const r = await claudeJson(CHECK_SYSTEM, [
    { type: "text", text: "Originalt foto:" }, { type: "image", source: { type: "base64", ...before } },
    { type: "text", text: "Efterbillede:" }, { type: "image", source: { type: "base64", ...after } },
    { type: "text", text: `Godkendt plan for rummet:\n${spec}` },
  ], { maxTokens: 4000, effort: "high", timeoutMs: 90_000 });
  if (!r.data) return { pass: null, reasons: [], model: r.model, error: r.error };
  const parts = ["camera", "shape", "windows", "doors", "fixed"].every((k) => r.data[k] === "ok") && r.data.changes === "ok";
  return { pass: r.data.pass === true && parts, reasons: (Array.isArray(r.data.reasons) ? r.data.reasons : []).map((x: unknown) => s(x, 200)).filter(Boolean).slice(0, 6), model: r.model, error: null };
}
