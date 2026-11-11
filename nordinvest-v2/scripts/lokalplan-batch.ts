/*
 * Reads lokalplan PDFs and stores what an investor needs from each, once per plan.
 *
 *   npx tsx scripts/lokalplan-batch.ts --plan 12189084,12191074   read these plan ids and store them in the shared cache
 *   npx tsx scripts/lokalplan-batch.ts --eval                     read the test plans, keep the readings locally and score them
 *   npx tsx scripts/lokalplan-batch.ts --eval --score-only        score the readings that are already there
 *
 *   --provider openai|claude   use only this provider (default: Claude first, OpenAI when Claude cannot answer)
 *   --force                    read a plan again even though it has a reading (costs money; only for a new schema or model)
 *
 * Claude Sonnet 5.5 runs through the Message Batches API (half price). A batch
 * can take up to an hour; the batch id is kept in scripts/data/lokalplaner/
 * pending-batch.json, so running the same command again picks the batch up
 * instead of sending the plans twice. When Claude cannot answer (no credits, an
 * outage), the plans go to OpenAI one at a time.
 *
 * Run by hand or by the local agent. No cron, nothing on Vercel. The PDFs are
 * kept under scripts/.cache/lokalplaner/ so a plan is downloaded once. Keys are
 * read from the env files into this process and never printed.
 */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLAUDE_MODEL, OPENAI_MODEL, cacheName, claudeBatchCreate, claudeBatchResults, claudeBatchStatus, claudeClient, costUsd, fetchPlanPdf, openaiExtract,
  pdfText, preparePlan, storeExtract, storedExtract, toRecord, validDoklink, validPlanId, type Answer, type LokalplanRecord, type PlanInput,
} from "../src/lib/lokalplan/extract";
import { writeCache } from "../src/lib/app/store";
import { FIELDS, scorePlan, sourceCoverage, summary, type Facit, type Row } from "../src/lib/lokalplan/score";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PDFS = join(HERE, ".cache", "lokalplaner");
const DATA = join(HERE, "data", "lokalplaner");
const READINGS = join(DATA, "udtraek");
const PENDING = join(DATA, "pending-batch.json");
const FACIT = join(DATA, "facit.json");
const RESULT = join(DATA, "eval-result.json");
const WFS = "https://geoserver.plandata.dk/geoserver/ows";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Read KEY=value lines into the process without overwriting what is already set. Values are never printed. */
function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

type TestPlan = { planId: string; kommune: string; plannr: string; navn: string; lag: "forslag" | "vedtaget"; doklink: string; facit: Facit };
type Meta = { planId: string; doklink: string };

async function plandata(planId: string): Promise<Meta | null> {
  for (const layer of ["forslag", "vedtaget"]) {
    const url = `${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=pdk:theme_pdk_lokalplan_${layer}&outputFormat=application/json&count=1&propertyName=planid,doklink&CQL_FILTER=${encodeURIComponent(`planid=${planId}`)}`;
    const j = (await fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => r.json()).catch(() => null)) as { features?: { properties: { doklink?: string } }[] } | null;
    const doklink = j?.features?.[0]?.properties.doklink;
    if (doklink && validDoklink(doklink)) return { planId, doklink };
  }
  return null;
}

/** The plan PDF from disk, or downloaded once and kept. */
async function pdfFor(m: Meta): Promise<Uint8Array> {
  const file = join(PDFS, `${m.planId}.pdf`);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  const bytes = await fetchPlanPdf(m.doklink);
  mkdirSync(PDFS, { recursive: true });
  writeFileSync(file, bytes);
  await sleep(1000);
  return bytes;
}

const readJson = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return null; } };
const usd = (n: number) => `$${n.toFixed(3)}`;

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.includes(`--${name}`);
  const value = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  const evalMode = flag("eval"), force = flag("force"), only = value("provider");
  for (const f of [".env.local", ".env.production.local", "../.env.local"]) loadEnv(join(ROOT, f));
  mkdirSync(READINGS, { recursive: true });

  const tests = evalMode ? readJson<TestPlan[]>(FACIT) ?? [] : [];
  if (evalMode && !tests.length) throw new Error(`Ingen testplaner i ${FACIT}`);
  const ids = evalMode ? tests.map((t) => t.planId) : (value("plan") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!ids.length || ids.some((id) => !validPlanId(id))) throw new Error("Angiv --plan <id,id,...> eller --eval");

  // In eval mode the readings stay on disk; otherwise they go to the shared cache the route reads.
  const readingFile = (id: string) => join(READINGS, `${id}.json`);
  const existing = async (id: string) => (evalMode ? readJson<LokalplanRecord>(readingFile(id)) : await storedExtract(id));
  const save = async (rec: LokalplanRecord) => {
    if (evalMode) { writeFileSync(readingFile(rec.planId), JSON.stringify(rec, null, 2)); return; }
    if (force) { await writeCache(cacheName(rec.planId), rec); return; }
    await storeExtract(rec);
  };

  const todo: string[] = [];
  for (const id of ids) { if (force || !(await existing(id))) todo.push(id); else console.log(`${id}: er læst, springes over`); }

  if (todo.length && !flag("score-only")) {
    const akey = only === "openai" ? undefined : process.env.ANTHROPIC_API_KEY;
    const okey = only === "claude" ? undefined : process.env.OPENAI_API_KEY;
    if (!akey && !okey) throw new Error("Ingen AI-nøgle fundet (ANTHROPIC_API_KEY eller OPENAI_API_KEY)");

    const metas = new Map<string, Meta>();
    for (const id of todo) {
      const known = tests.find((t) => t.planId === id);
      const m = known ? { planId: id, doklink: known.doklink } : await plandata(id);
      if (m) metas.set(id, m); else console.log(`${id}: findes ikke i Plandata eller har ingen PDF`);
    }
    const prepare = async (id: string, provider: "claude" | "openai"): Promise<PlanInput> => { const m = metas.get(id)!; return preparePlan(id, m.doklink, provider, await pdfFor(m)); };
    const answers = new Map<string, Answer>();
    const inputs = new Map<string, PlanInput>();
    const viaBatch = new Set<string>();
    let left = Array.from(metas.keys());

    if (akey && left.length) {
      const client = claudeClient(akey);
      try {
        let pending = readJson<{ batchId: string; planIds: string[]; eval: boolean }>(PENDING);
        if (pending && pending.eval !== evalMode) pending = null;
        if (!pending) {
          // A tiny request first, so 200 MB of PDFs are not uploaded to an account that cannot pay for them.
          await client.messages.create({ model: CLAUDE_MODEL, max_tokens: 16, messages: [{ role: "user", content: "ok" }] });
          const batchInputs: PlanInput[] = [];
          for (const id of left) batchInputs.push(await prepare(id, "claude"));
          const batchId = await claudeBatchCreate(client, batchInputs);
          pending = { batchId, planIds: left, eval: evalMode };
          writeFileSync(PENDING, JSON.stringify(pending));
          console.log(`Claude-batch ${batchId} sendt med ${left.length} planer`);
        } else console.log(`Fortsætter Claude-batch ${pending.batchId}`);
        for (;;) {
          const s = await claudeBatchStatus(client, pending.batchId);
          if (s.ended) break;
          console.log(`  venter: ${s.processing} i gang, ${s.succeeded} færdige`);
          await sleep(60_000);
        }
        const kinds = new Map<string, "pdf" | "tekst">();
        for (const id of pending.planIds) { if (!metas.has(id)) continue; const i = await prepare(id, "claude"); inputs.set(id, i); kinds.set(id, i.text === null ? "pdf" : "tekst"); }
        for (const [id, a] of Array.from(await claudeBatchResults(client, pending.batchId, kinds))) { answers.set(id, a); if (a.ok) viaBatch.add(id); }
        unlinkSync(PENDING);
        left = left.filter((id) => !answers.get(id)?.ok);
      } catch (e) {
        console.log(`Claude svarer ikke: ${String((e as Error).message ?? e).slice(0, 140)}`);
      }
    }

    if (okey && left.length) {
      console.log(`${left.length} planer læses med ${OPENAI_MODEL}`);
      for (const id of left) {
        const input = await prepare(id, "openai");
        inputs.set(id, input);
        let a = await openaiExtract(okey, input);
        // One retry after a pause for a rate limit; a too-large PDF is retried as text.
        if (!a.ok && /\b429\b/.test(a.error) && !/too large|tokens per min.*Requested/i.test(a.error)) { await sleep(65_000); a = await openaiExtract(okey, input); }
        if (!a.ok && input.text === null) {
          const asText = { ...input, text: await pdfText(input.pdf) };
          console.log(`  ${id}: PDF gik ikke (${a.error.slice(0, 90)}), prøver som tekst`);
          await sleep(/\b429\b/.test(a.error) ? 65_000 : 0);
          inputs.set(id, asText);
          a = await openaiExtract(okey, asText);
        }
        answers.set(id, a);
        console.log(`  ${id}: ${a.ok ? `${a.input}, ${a.usage.input} + ${a.usage.output} tokens` : a.error}`);
      }
    }

    for (const [id, a] of Array.from(answers)) {
      if (!a.ok) { console.log(`${id}: ikke læst (${a.error})`); continue; }
      await save(toRecord(inputs.get(id)!, a, viaBatch.has(id)));
      console.log(`${id}: gemt (${a.model})`);
    }
  }

  if (!evalMode) return;

  // ----- Score the readings against the answer key -----
  const rows: Row[] = [];
  const perPlan: Record<string, unknown>[] = [];
  let found = 0, withSource = 0, cost = 0, tokensIn = 0, tokensOut = 0, read = 0;
  const models = new Set<string>();
  for (const t of tests) {
    const rec = readJson<LokalplanRecord>(readingFile(t.planId));
    if (!rec) { perPlan.push({ planId: t.planId, kommune: t.kommune, laest: false }); continue; }
    read++;
    const r = scorePlan(t.planId, t.facit, rec.udtraek);
    rows.push(...r);
    const c = sourceCoverage(rec.udtraek);
    found += c.found; withSource += c.withSource;
    const usdPlan = costUsd(rec.model, rec.usage, rec.batch) ?? 0;
    cost += usdPlan; tokensIn += rec.usage.input; tokensOut += rec.usage.output; models.add(rec.model);
    perPlan.push({ planId: t.planId, kommune: t.kommune, plannr: t.plannr, lag: t.lag, sider: rec.pages, input: rec.input, model: rec.model, tokens: rec.usage, usd: Math.round(usdPlan * 10000) / 10000, ...summary(r), fejl: r.filter((x) => x.verdict !== "rigtig").map((x) => ({ felt: x.field, facit: x.expected, laest: x.got, dom: x.verdict })) });
  }
  const perField = Object.fromEntries(FIELDS.map((f) => [f, summary(rows.filter((r) => r.field === f))]));
  const total = summary(rows);
  const out = { koert: new Date().toISOString(), modeller: Array.from(models), planer: tests.length, laest: read, samlet: total, prFelt: perField, kilder: { vaerdier: found, medParagrafOgSide: withSource }, pris: { usdIAlt: Math.round(cost * 1000) / 1000, usdPrPlan: read ? Math.round((cost / read) * 1000) / 1000 : 0, tokensInd: tokensIn, tokensUd: tokensOut }, prPlan: perPlan };
  writeFileSync(RESULT, JSON.stringify(out, null, 2));

  console.log(`\nModel: ${Array.from(models).join(", ")}   planer læst: ${read}/${tests.length}`);
  console.log(`Træfsikkerhed: ${total.rigtig}/${total.total} = ${total.pct} %   (forkert ${total.forkert}, mangler ${total.mangler}, opfundet ${total.opfundet})`);
  for (const f of FIELDS) { const s = perField[f]; console.log(`  ${f.padEnd(20)} ${String(s.rigtig).padStart(2)}/${String(s.total).padEnd(2)}  ${s.pct} %`); }
  console.log(`Kilder: ${withSource}/${found} værdier har både paragraf og side`);
  console.log(`Pris: ${usd(cost)} i alt, ${usd(read ? cost / read : 0)} pr. plan (${tokensIn} + ${tokensOut} tokens)`);
  for (const r of rows.filter((x) => x.verdict !== "rigtig")) console.log(`  ${r.planId} ${r.field}: facit ${JSON.stringify(r.expected)}, læst ${JSON.stringify(r.got)} (${r.verdict})`);
}

main().catch((e) => { console.error(String((e as Error).message ?? e)); process.exit(1); });
