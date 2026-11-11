/*
 * Evaluation of the case summary (src/lib/mappe/summary) on real, public
 * ejerforening papers.
 *
 *   npx tsx scripts/dd-eval.ts           read (cached), summarise and score every case
 *   npx tsx scripts/dd-eval.ts --reread  read the documents again
 *   npx tsx scripts/dd-eval.ts --code    score the code-only grouping (no model for matching)
 *
 * Each case is a folder under scripts/data/dd/ (gitignored) with text/<doc>.txt
 * (pdftotext -layout, pages marked "[Side N]") and facit.json: the flags a
 * careful reader must find, written by hand from the documents. Step 1 reads
 * each document with the prompt of /api/mappe/dokument (taken from the route
 * file, so it is the same prompt). Step 2 is the summary. The score says how
 * many facit flags survive each step, and whether every amount in the result
 * can be found in the cited document.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DocReview } from "../src/lib/mappe/checklist";
import { collectEntries, summarize, type CaseSummary, type Entry } from "../src/lib/mappe/summary";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "data", "dd");
for (const line of readFileSync(join(HERE, "..", ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

type Facit = { name: string; fordelingstal: { taeller: number } | null; naevner: number | null;
  flags: { id: string; text: string; docs: string[]; amounts?: number[]; kw?: string }[];
  contradictions: { id: string; text: string; kw: string }[] };

const SYSTEM = readFileSync(join(HERE, "..", "src/app/api/mappe/dokument/route.ts"), "utf8").match(/const SYSTEM = `([\s\S]*?)`;/)![1];
const LEVELS = ["hoej", "middel", "lav"];
const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const pg = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);

async function readDoc(id: string, text: string, aiJson: typeof import("../src/lib/ai-json").aiJson): Promise<{ review: DocReview | null; source: string | null }> {
  const pages = text.split(/\[Side \d+\]\n?/).length - 1;
  const r = await aiJson<any>(SYSTEM, `Filnavn: ${id}.pdf\n\n${text.slice(0, 180_000)}\n\nGennemgå dokumentet. Svar kun med JSON-objektet.`, { maxTokens: 8000, timeoutMs: 180_000 });
  const raw = r.data;
  if (!raw) { console.error("  læsning fejlede:", id, r.errors.at(-1)); return { review: null, source: null }; }
  // Same normalisation as the route.
  return { source: r.source, review: {
    id, name: `${id}.pdf`, pages, at: new Date().toISOString(), type: s(raw.type, 40) || "andet", title: s(raw.title, 120) || id, summary: s(raw.summary, 400),
    facts: (Array.isArray(raw.facts) ? raw.facts : []).slice(0, 16).map((f: any) => ({ label: s(f?.label, 60), value: s(f?.value, 120), page: pg(f?.page) })).filter((f: any) => f.label && f.value),
    risks: (Array.isArray(raw.risks) ? raw.risks : []).slice(0, 12).map((x: any) => ({ level: LEVELS.includes(x?.level) ? x.level : "middel", title: s(x?.title, 100), detail: s(x?.detail, 300), page: pg(x?.page), quote: s(x?.quote, 220) || null })).filter((x: any) => x.title),
    rental: raw.rental && ["ja", "nej", "betinget", "ukendt"].includes(raw.rental.allowed) ? { allowed: raw.rental.allowed, note: s(raw.rental.note, 240), page: pg(raw.rental.page) } : null,
    questions: (Array.isArray(raw.questions) ? raw.questions : []).map((q: any) => s(q, 200)).filter(Boolean).slice(0, 8),
  } };
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.01);
/** Can the amount be read in the text, as "2.100.000", "2100000", "2,1 mio" or "600 t.kr."? */
function inText(value: number, text: string): boolean {
  const t = text.replace(/\s+/g, " ");
  const da = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 2 });
  const forms = [da(value), String(Math.round(value)), da(Math.round(value))];
  if (value >= 1e6) forms.push(`${da(value / 1e6)} mi`, `${da(value / 1e6).replace(",", ".")} mi`);
  if (value >= 1e3 && value % 1e3 === 0) forms.push(`${da(value / 1e3)} t`, `${value / 1e3} t`);
  return forms.some((f) => t.includes(f));
}

async function main() {
  const reread = process.argv.includes("--reread"), codeOnly = process.argv.includes("--code");
  const { aiJson } = await import("../src/lib/ai-json");
  const { matchCase } = await import("../src/lib/mappe/summary-ai");
  const rows: any[] = [];
  for (const dir of readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, "facit.json")))) {
    const facit: Facit = JSON.parse(readFileSync(join(ROOT, dir, "facit.json"), "utf8"));
    const texts = new Map(readdirSync(join(ROOT, dir, "text")).filter((f) => f.endsWith(".txt")).map((f) => [f.replace(/\.txt$/, ""), readFileSync(join(ROOT, dir, "text", f), "utf8")]));
    const skipped = Array.from(texts).filter(([, t]) => t.replace(/\[Side \d+\]/g, "").trim().length < 200).map(([id]) => id);
    const cache = join(ROOT, dir, "reviews.json");
    let saved: { docs: DocReview[]; readBy: string[] } = existsSync(cache) && !reread ? JSON.parse(readFileSync(cache, "utf8")) : { docs: [], readBy: [] };
    // Reads only what is not read yet, so a run that stopped (no credits) can be resumed.
    if (Array.from(texts.keys()).some((id) => !skipped.includes(id) && !saved.docs.some((d) => d.id === id))) {
      for (const [id, text] of Array.from(texts)) {
        if (skipped.includes(id) || saved.docs.some((d) => d.id === id)) continue;
        const { review, source } = await readDoc(id, text, aiJson);
        if (review) { saved.docs.push(review); if (source && !saved.readBy.includes(source)) saved.readBy.push(source); }
      }
      writeFileSync(cache, JSON.stringify(saved, null, 1));
    }
    const docs = saved.docs;
    const entries = collectEntries(docs);
    const t0 = Date.now();
    const ai = codeOnly ? { match: null, source: null, errors: [] as string[] } : await matchCase(docs, { timeoutMs: 180_000 });
    const sum: CaseSummary = summarize(docs, ai.match, { fordelingstal: facit.fordelingstal, matchedBy: ai.source ?? undefined });
    writeFileSync(join(ROOT, dir, codeOnly ? "samlet-kode.json" : "samlet.json"), JSON.stringify({ ai: { source: ai.source, errors: ai.errors }, summary: sum }, null, 1));

    const byId = new Map(entries.map((e) => [e.id, e]));
    const hit = (f: Facit["flags"][number], es: Entry[], amount: number | null, prose: string) => {
      if (!es.some((e) => f.docs.includes(e.docId))) return false;
      if (f.amounts) return f.amounts.some((a) => (amount !== null && near(amount, a)) || es.some((e) => e.amounts.some((x) => near(x.value, a))));
      return new RegExp(f.kw!, "i").test(prose + " " + es.map((e) => `${e.label} ${e.text} ${e.quote ?? ""}`).join(" "));
    };
    const stage1 = facit.flags.filter((f) => entries.some((e) => hit(f, [e], null, "")));
    const stage2 = facit.flags.filter((f) => sum.flags.some((fl) => hit(f, fl.entries.map((id) => byId.get(id)!), fl.amount, `${fl.title} ${fl.detail}`)));
    const contra = facit.contradictions.filter((c) => sum.contradictions.some((x) => new RegExp(c.kw, "i").test(`${x.title} ${x.detail} ${x.sources.map((q) => q.quote ?? "").join(" ")}`) || sum.flags.some((fl) => fl.contradicted && new RegExp(c.kw, "i").test(`${fl.title} ${fl.detail}`))));

    // Grounding: every amount in the result must stand in the cited document, and on the cited page.
    const withAmount = sum.flags.filter((f) => f.amount !== null);
    const pageText = (docId: string, page: number | null) => (page === null ? "" : (texts.get(docId) ?? "").split(/\[Side \d+\]/)[page] ?? "");
    const inDoc = withAmount.filter((f) => inText(f.amount!, texts.get(f.amountSource!.docId) ?? ""));
    const onPage = withAmount.filter((f) => inText(f.amount!, pageText(f.amountSource!.docId, f.amountSource!.page)));
    const shares = sum.flags.filter((f) => f.share);
    const sharesOk = shares.filter((f) => sum.fordelingstal && f.share!.amount === Math.round((f.amount! * sum.fordelingstal.taeller) / sum.fordelingstal.naevner));
    const row = {
      case: dir, name: facit.name, docs: docs.length, skipped, readBy: saved.readBy, matchedBy: sum.matchedBy, errors: ai.errors, ms: Date.now() - t0, entries: entries.length,
      unread: Array.from(texts.keys()).filter((id) => !skipped.includes(id) && !docs.some((d) => d.id === id)),
      facitRead: facit.flags.filter((f) => f.docs.some((d) => docs.some((x) => x.id === d))).length,
      facit: facit.flags.length, stage1: stage1.length, stage2: stage2.length, missed1: facit.flags.filter((f) => !stage1.includes(f)).map((f) => f.id), missed2: facit.flags.filter((f) => stage1.includes(f) && !stage2.includes(f)).map((f) => f.id),
      flags: sum.flags.length, withAmount: withAmount.length, inDoc: inDoc.length, onPage: onPage.length, notInDoc: withAmount.filter((f) => !inDoc.includes(f)).map((f) => `${f.title}: ${f.amount}`),
      contradictions: sum.contradictions.map((c) => `${c.type}: ${c.detail}`), facitContra: facit.contradictions.length, contraFound: contra.length,
      naevnerFacit: facit.naevner, fordelingstal: sum.fordelingstal ? `${sum.fordelingstal.taeller}/${sum.fordelingstal.naevner}` : null, note: sum.fordelingstalNote, shares: shares.length, sharesOk: sharesOk.length, shareTotals: sum.shareTotals,
      top: sum.flags.slice(0, 6).map((f) => `[${f.level}/${f.certainty}] ${f.title}${f.amount !== null ? ` · ${f.amount} (${f.amountSource!.docId} s.${f.amountSource!.page})` : ""}${f.year ? ` · ${f.year}` : ""}${f.share ? ` · ${f.share.calc}` : ""}`),
    };
    rows.push(row);
    console.log(JSON.stringify(row, null, 1));
  }
  writeFileSync(join(ROOT, codeOnly ? "result-kode.json" : "result.json"), JSON.stringify(rows, null, 1));
  const t = (k: string) => rows.reduce((a, r) => a + r[k], 0);
  console.log(`\nI ALT: facit ${t("facit")} · efter læsning ${t("stage1")} · i samlet liste ${t("stage2")} · beløb ${t("withAmount")}, i dokument ${t("inDoc")}, på siden ${t("onPage")} · andele ${t("sharesOk")}/${t("shares")} · modsigelser ${t("contraFound")}/${t("facitContra")}`);
}
main();
