"use client";

/*
 * Papirer: drop the papers of the purchase (referater, regnskab, vedtægter,
 * tilstandsrapport…). Each PDF is read in the browser, reviewed once, and the
 * whole case is then seen together: red flags with amount, year, document and
 * page, contradictions between the papers, and the investor's own share by
 * fordelingstal with the sum shown.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, FileText, FileUp, Loader2, RotateCcw, Scale, Trash2, X } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { DocReview } from "@/lib/mappe/checklist";
import type { CaseSummary, Flag, Source as Src } from "@/lib/mappe/summary";
import type { Papers, Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { NumberInput } from "@/components/ui/NumberInput";
import { Section, Source } from "./parts";
import { kr } from "./fmt";

type Job = { name: string; state: "laeser" | "vurderer" | "fejl"; msg?: string };
const TYPE: Record<string, string> = { salgsopstilling: "Salgsopstilling", tilstandsrapport: "Tilstandsrapport", elinstallationsrapport: "Elrapport", vedtaegter: "Vedtægter", regnskab: "Regnskab", budget: "Budget", referat: "Referat", vedligeholdelsesplan: "Vedligeholdelsesplan", ejerlejlighedsskema: "Ejerlejlighedsskema", energimaerke: "Energimærke", lejekontrakt: "Lejekontrakt", andet: "Dokument" };
const LEVEL = { hoej: { l: "Alvorligt", c: "bg-rose-50 text-rose-800 ring-rose-200", bar: "bg-rose-500" }, middel: { l: "Vigtigt", c: "bg-amber-50 text-amber-900 ring-amber-200", bar: "bg-amber-500" }, lav: { l: "Mindre", c: "bg-slate-100 text-slate-700 ring-slate-200", bar: "bg-slate-300" } } as const;
const STATUS: Record<string, string> = { vedtaget: "Vedtaget", planlagt: "Planlagt", udfoert: "Udført", usikkert: "Ikke afklaret" };
const EMPTY: Papers = { docs: [], fordelingstal: null, summary: null, summaryAt: null };
/** The library writes to one reader; the project speaks to the two of you. */
const we = (t: string) => t.replace(/\bDin\b/g, "Jeres").replace(/\bdin\b/g, "jeres").replace(/\bDu\b/g, "I").replace(/\bdu\b/g, "I");
/** Shares are estimates: shown to the nearest 100 kr, like the sum in the calculation. */
const r100 = (n: number) => Math.round(n / 100) * 100;
const where = (s: Src) => `${s.docTitle}${s.page ? `, side ${s.page}` : ""}`;

export function StepPapers({ p, update, next }: { p: Project; update: Update; next: () => void }) {
  const papers = p.papers ?? EMPTY;
  const file = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [over, setOver] = useState(false);
  const [sumBusy, setSumBusy] = useState(false);
  const [sumErr, setSumErr] = useState<string | null>(null);
  const isFlat = p.listing.type === "lejlighed";
  const set = useCallback((fn: (x: Papers) => Papers) => update((x) => ({ ...x, papers: fn(x.papers ?? EMPTY) })), [update]);

  const summarize = useCallback(async (docs: DocReview[], ft: Papers["fordelingstal"]) => {
    if (!docs.length) { set((x) => ({ ...x, summary: null, summaryAt: null })); return; }
    setSumBusy(true); setSumErr(null);
    const r = await fetch("/api/mappe/samlet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ docs, fordelingstal: ft ?? undefined, kind: isFlat ? "lejlighed" : "hus" }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; summary?: CaseSummary } | null;
    setSumBusy(false);
    if (!j?.ok || !j.summary) return setSumErr("Det samlede overblik kunne ikke laves. Prøv igen.");
    set((x) => ({ ...x, summary: j.summary!, summaryAt: new Date().toISOString() }));
  }, [isFlat, set]);

  // Papers without an overview (read before, or the overview failed): make it once when the step opens.
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || !papers.docs.length || papers.summary) return;
    tried.current = true;
    void summarize(papers.docs, papers.fordelingstal ?? null);
  }, [papers.docs, papers.summary, papers.fordelingstal, summarize]);

  const add = async (files: File[]) => {
    const pdfs = files.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)).slice(0, 12);
    if (!pdfs.length) return;
    setJobs((js) => [...js.filter((j) => j.state !== "fejl"), ...pdfs.map((f) => ({ name: f.name, state: "laeser" as const }))]);
    const mark = (name: string, patch: Partial<Job> | null) => setJobs((js) => (patch ? js.map((j) => (j.name === name ? { ...j, ...patch } : j)) : js.filter((j) => j.name !== name)));
    const { pdfPages } = await import("@/lib/mappe/pdf");
    let docs = papers.docs;
    // One at a time: a review is a long model call, and the order of the list stays the order of the files.
    for (const f of pdfs) {
      try {
        const pages = await pdfPages(f);
        mark(f.name, { state: "vurderer" });
        const r = await fetch("/api/mappe/dokument", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pages, name: f.name, address: p.listing.address, price: p.listing.price }) }).catch(() => null);
        const j = (await r?.json().catch(() => null)) as { ok?: boolean; reason?: string; review?: Omit<DocReview, "id" | "name" | "pages" | "at"> } | null;
        if (!j?.ok || !j.review) { mark(f.name, { state: "fejl", msg: j?.reason === "no_text" ? "Scannet PDF uden tekst. Brug en PDF, hvor teksten kan markeres." : j?.reason === "model_error" ? "Gennemlæsningen svarer ikke lige nu. Prøv igen senere." : "Kunne ikke læses. Prøv igen." }); continue; }
        const doc: DocReview = { ...j.review, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: f.name, pages: pages.length, at: new Date().toISOString() };
        docs = [...docs.filter((d) => d.name !== f.name), doc];
        const snapshot = docs;
        set((x) => ({ ...x, docs: snapshot }));
        mark(f.name, null);
      } catch { mark(f.name, { state: "fejl", msg: "PDF'en kunne ikke åbnes." }); }
    }
    if (docs !== papers.docs) void summarize(docs, papers.fordelingstal ?? null);
  };
  const remove = (id: string) => { const docs = papers.docs.filter((d) => d.id !== id); set((x) => ({ ...x, docs })); void summarize(docs, papers.fordelingstal ?? null); };
  const setFt = (k: "taeller" | "naevner", v: number | null) => set((x) => ({ ...x, fordelingstal: { taeller: x.fordelingstal?.taeller ?? null, naevner: x.fordelingstal?.naevner ?? null, [k]: v && v > 0 ? v : null } }));

  const s = papers.summary ?? null;
  const reading = jobs.some((j) => j.state !== "fejl");
  const typed = papers.fordelingstal?.taeller && papers.fordelingstal?.naevner;

  return (
    <div className="space-y-4">
      <input ref={file} type="file" accept="application/pdf" multiple className="hidden" onChange={(e) => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <section
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(Array.from(e.dataTransfer.files)); }}
        className={clsx("rounded-2xl border-2 border-dashed p-5 transition-colors sm:p-6", over ? "border-blue-500 bg-blue-50/60" : "border-slate-300 bg-white")}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-slate-900">{papers.docs.length ? "Tilføj flere papirer" : "Træk handlens papirer herind"}</h2>
            <p className="mt-1 text-[14px] text-slate-500">{isFlat ? "Referater, regnskab, budget, vedtægter, vedligeholdelsesplan og tilstandsrapport." : "Tilstandsrapport, elrapport, salgsopstilling og energimærke."} Vi finder det, der kan koste jer penge, med beløb, år og side.</p>
          </div>
          <button type="button" onClick={() => file.current?.click()} disabled={reading} className={clsx(btn.primary, "shrink-0 shadow-btn ring-1 ring-inset ring-white/10")}><FileUp size={16} /> Vælg PDF&apos;er</button>
        </div>
        {(papers.docs.length > 0 || jobs.length > 0) && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {papers.docs.map((d) => (
              <li key={d.id} className="ni-pop inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-50 py-1 pl-2 pr-1 text-[13px] text-slate-700 ring-1 ring-inset ring-slate-200">
                <FileText size={14} className="shrink-0 text-slate-400" />
                <span className="truncate"><b className="font-semibold text-slate-900">{TYPE[d.type] ?? "Dokument"}</b> · {d.title}</span>
                <button type="button" aria-label={`Fjern ${d.title}`} onClick={() => remove(d.id)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-700"><X size={13} /></button>
              </li>
            ))}
            {jobs.map((j) => (
              <li key={j.name} className={clsx("inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] ring-1 ring-inset", j.state === "fejl" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-blue-50 text-blue-900 ring-blue-200")}>
                {j.state === "fejl" ? <AlertTriangle size={14} className="shrink-0" /> : <Loader2 size={14} className="shrink-0 animate-spin" />}
                <span className="truncate">{j.name} · {j.state === "laeser" ? "åbner" : j.state === "vurderer" ? "læses igennem" : j.msg}</span>
                {j.state === "fejl" && <button type="button" aria-label="Luk" onClick={() => setJobs((js) => js.filter((x) => x.name !== j.name))} className="flex h-6 w-6 items-center justify-center rounded hover:bg-rose-100"><X size={13} /></button>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-slate-400">PDF&apos;en åbnes i jeres browser. Kun teksten sendes til gennemlæsning, og kun resultatet gemmes i projektet.</p>
      </section>

      {sumBusy && !s && <div className="space-y-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</div>}
      {sumErr && <p className="text-[14px] text-rose-700">{sumErr} <button type="button" className="font-semibold underline" onClick={() => void summarize(papers.docs, papers.fordelingstal ?? null)}>Prøv igen</button></p>}

      {s && (
        <div className={clsx("space-y-4", sumBusy && "opacity-60")}>
          {isFlat && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-xl">
                  <h2 className="flex items-center gap-2 text-[16px] font-semibold text-slate-900"><Scale size={17} strokeWidth={1.8} className="text-slate-400" /> Jeres andel af foreningens regninger</h2>
                  <p className="mt-1 text-[14px] text-slate-600">{s.fordelingstal ? <>Fordelingstal <b className="tabular-nums text-slate-900">{s.fordelingstal.taeller.toLocaleString("da-DK")} / {s.fordelingstal.naevner.toLocaleString("da-DK")}</b>. {we(s.fordelingstalNote)}</> : we(s.fordelingstalNote) || "Fordelingstallet står ikke i papirerne. Skriv det her, så regner vi jeres andel."}</p>
                </div>
                <div className="flex items-end gap-2">
                  <label className="block"><span className="block text-[12px] text-slate-500">Lejlighedens tal</span><NumberInput aria-label="Fordelingstal, lejligheden" className="mt-1 h-10 w-24 rounded-lg border border-slate-300 bg-white px-2 text-[14px] tabular-nums" value={papers.fordelingstal?.taeller ?? null} onValueChange={(v) => setFt("taeller", v ?? null)} /></label>
                  <span className="pb-2.5 text-slate-400">/</span>
                  <label className="block"><span className="block text-[12px] text-slate-500">Hele foreningen</span><NumberInput aria-label="Fordelingstal, foreningen" className="mt-1 h-10 w-24 rounded-lg border border-slate-300 bg-white px-2 text-[14px] tabular-nums" value={papers.fordelingstal?.naevner ?? null} onValueChange={(v) => setFt("naevner", v ?? null)} /></label>
                  <button type="button" disabled={!typed || sumBusy} onClick={() => void summarize(papers.docs, papers.fordelingstal ?? null)} className={clsx(btn.secondary, "h-10")}>{sumBusy ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Regn</button>
                </div>
              </div>
              {s.shareTotals && (
                <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-slate-900/5">
                  {([["Vedtaget", s.shareTotals.vedtaget], ["Planlagt", s.shareTotals.planlagt], ["Andel af gælden", s.shareTotals.gaeld]] as const).map(([l, v]) => (
                    <div key={l} className="bg-white p-3 sm:p-4"><dt className="text-[13px] text-slate-500">{l}</dt><dd className={clsx("figure mt-1 text-[20px] sm:text-[24px]", v > 0 ? "text-slate-900" : "text-slate-300")}>{kr(r100(v))}</dd></div>
                  ))}
                </dl>
              )}
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 px-5 pt-5 sm:px-6">
              <h2 className="text-[16px] font-semibold text-slate-900">Det skal I kende, før I byder</h2>
              <span className="text-[13px] tabular-nums text-slate-500">{s.flags.length} {s.flags.length === 1 ? "forhold" : "forhold"}</span>
            </div>
            {s.flags.length === 0
              ? <p className="px-5 pb-5 pt-2 text-[14px] text-slate-600 sm:px-6">Vi fandt ingen forhold, der koster penge eller begrænser udlejning, i de papirer, I har lagt ind.</p>
              : <ol className="mt-3 divide-y divide-slate-100">{s.flags.map((f, i) => <FlagRow key={`${f.title}${i}`} f={f} i={i} hasFt={!!s.fordelingstal} />)}</ol>}
          </section>

          {s.contradictions.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-[16px] font-semibold text-amber-950"><AlertTriangle size={17} /> Papirerne siger ikke det samme</h2>
              <ul className="mt-3 space-y-3">
                {s.contradictions.map((c, i) => (
                  <li key={i} className="text-[14px] leading-relaxed text-amber-950">
                    <b className="font-semibold">{c.title}</b>{c.difference ? <span className="tabular-nums"> · forskel {kr(c.difference)}</span> : null}
                    <p className="text-amber-900">{c.detail}</p>
                    <p className="mt-0.5 text-[12px] text-amber-800">{c.sources.map(where).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {s.rental.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-[15px] font-semibold text-slate-900">Må boligen lejes ud?</h2>
                <ul className="mt-2 space-y-2">
                  {s.rental.map((r, i) => (
                    <li key={i} className="text-[14px] text-slate-700">
                      <span className={clsx("mr-2 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", r.allowed === "ja" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : r.allowed === "nej" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200")}>{r.allowed === "ja" ? "Ja" : r.allowed === "nej" ? "Nej" : r.allowed === "betinget" ? "På betingelser" : "Står ikke"}</span>
                      {r.note} <span className="text-[12px] text-slate-500">({where(r.source)})</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {s.missing.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-[15px] font-semibold text-slate-900">Bed mægleren om disse</h2>
                <ul className="mt-2 space-y-1.5">{s.missing.map((m) => <li key={m} className="flex gap-2 text-[14px] text-slate-700"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />{m}</li>)}</ul>
              </section>
            )}
          </div>

          <DocList docs={papers.docs} remove={remove} />
          <Source text="Hvert beløb står i det nævnte dokument på den nævnte side. Andele er beløbet ganget med fordelingstallet. Det er en gennemlæsning, ikke juridisk rådgivning: få en købers rådgiver til at se handlen igennem." />
        </div>
      )}

      <div className="flex justify-end"><button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til konklusion <ArrowRight size={16} /></button></div>
    </div>
  );
}

function FlagRow({ f, i, hasFt }: { f: Flag; i: number; hasFt: boolean }) {
  const lv = LEVEL[f.level];
  const src = f.amountSource ?? f.sources[0] ?? null;
  return (
    <li className="ni-rise relative flex gap-3 px-5 py-4 sm:gap-4 sm:px-6" style={{ ["--i" as string]: i }}>
      <span className={clsx("absolute inset-y-4 left-0 w-1 rounded-r", lv.bar)} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={clsx("rounded-md px-1.5 py-px text-[11px] font-bold ring-1 ring-inset", lv.c)}>{lv.l}</span>
          <span className="text-[12px] text-slate-500">{STATUS[f.status] ?? f.status}{f.year ? ` · ${f.year}` : ""}</span>
          {f.contradicted && <span className="rounded-md bg-amber-50 px-1.5 py-px text-[11px] font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">Uenige papirer</span>}
        </div>
        <p className="mt-1 text-[15px] font-semibold text-slate-900">{f.title}</p>
        <p className="mt-0.5 text-[14px] leading-relaxed text-slate-600">{f.detail}</p>
        {src?.quote && <p className="mt-1.5 border-l-2 border-slate-200 pl-3 text-[13px] italic leading-relaxed text-slate-500">{src.quote}</p>}
        <p className="mt-1.5 text-[12px] text-slate-500">{f.sources.map(where).join(" · ")}{f.certainty !== "hoej" ? ` · ${f.certaintyWhy}` : ""}</p>
      </div>
      {(f.amount != null || f.share) && (
        <div className="shrink-0 text-right">
          {f.share ? (
            <>
              <p className="figure text-[20px] text-slate-900">{kr(r100(f.share.amount))}</p>
              <p className="text-[12px] text-slate-500">jeres andel</p>
              <p className="mt-0.5 max-w-[190px] text-[11px] tabular-nums leading-snug text-slate-400">{f.share.calc}</p>
            </>
          ) : (
            <>
              <p className="figure text-[20px] text-slate-900">{kr(f.amount!)}</p>
              <p className="max-w-[170px] text-[12px] leading-snug text-slate-500">{hasFt && f.shareNote ? we(f.shareNote) : "for hele foreningen"}</p>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function DocList({ docs, remove }: { docs: DocReview[]; remove: (id: string) => void }) {
  return (
    <Section title="Hvert dokument for sig" meta={`${docs.length} læst`}>
      <ul className="space-y-5">
        {docs.map((d) => (
          <li key={d.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[15px] font-semibold text-slate-900">{d.title}</p><p className="text-[12px] text-slate-500">{TYPE[d.type] ?? "Dokument"} · {d.pages} sider · {d.name}</p></div>
              <button type="button" aria-label={`Fjern ${d.title}`} onClick={() => remove(d.id)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button>
            </div>
            <p className="mt-1.5 text-[14px] leading-relaxed text-slate-700">{d.summary}</p>
            {d.facts.length > 0 && <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">{d.facts.map((f, k) => <div key={k} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1 text-[13px]"><dt className="text-slate-500">{f.label}{f.page ? <span className="text-slate-400"> · s. {f.page}</span> : null}</dt><dd className="text-right font-medium tabular-nums text-slate-900">{f.value}</dd></div>)}</dl>}
            {d.questions.length > 0 && <div className="mt-2"><p className="text-[12px] font-semibold text-slate-700">Spørg om</p><ul className="mt-1 space-y-1">{d.questions.map((q) => <li key={q} className="flex gap-1.5 text-[13px] text-slate-600"><Check size={13} className="mt-0.5 shrink-0 text-slate-300" />{q}</li>)}</ul></div>}
          </li>
        ))}
      </ul>
    </Section>
  );
}
