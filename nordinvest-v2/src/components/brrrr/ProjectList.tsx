"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FolderOpen, Plus, Trash2, Users, Wallet } from "lucide-react";
import { Empty, Segmented, btn } from "@/components/app/ui";
import { NumberInput } from "@/components/ui/NumberInput";
import { clsx } from "@/lib/clsx";
import type { ProjectSummary } from "@/lib/brrrr/project";
import { Ticker, fmtKr } from "./Ticker";
import { AnalysisSheet } from "./AnalysisSheet";

const tkr = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")} t.kr.`;
const mio = (n: number) => `${(n / 1e6).toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mio. kr`;
const when = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });
const EQ_KEY = "ni_equity";

const VERDICT_TONE: Record<string, string> = {
  koeb: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  forhandl: "bg-amber-50 text-amber-900 ring-amber-200",
  drop: "bg-rose-50 text-rose-800 ring-rose-200",
};
const SEG = ["#2F5D50", "#4F7F6F", "#7AA394", "#A6C4B8", "#C9DCD4"];

const kind = (p: ProjectSummary) => p.verdict?.split(":")[0] ?? null;
/** Own money needed: the saved figure, or 20 % down + about 3 % costs when the project is not calculated yet. */
const cashNeed = (p: ProjectSummary) => p.stats?.peakCash ?? (p.price ? Math.round(p.price * 0.23) : null);
/** What stays in the home after the refinance (BRRRR); without a calculation, the whole down payment stays. */
const cashStays = (p: ProjectSummary) => p.stats?.cashLeft ?? cashNeed(p);

/**
 * Buy one after the other, best verdicts first: each purchase needs its peak
 * cash, and only the money left in after the refinance stays tied up.
 */
function chain(list: ProjectSummary[], equity: number) {
  const order = list.filter((p) => kind(p) !== "drop" && cashNeed(p) != null)
    .sort((a, b) => (kind(a) === "koeb" ? 0 : kind(a) === "forhandl" ? 1 : 2) - (kind(b) === "koeb" ? 0 : kind(b) === "forhandl" ? 1 : 2) || (cashStays(a)! - cashStays(b)!));
  let free = equity;
  const bought: { p: ProjectSummary; tied: number }[] = [];
  for (const p of order) {
    if (cashNeed(p)! > free) continue;
    const tied = Math.max(0, cashStays(p)!);
    free -= tied;
    bought.push({ p, tied });
  }
  return {
    bought, free,
    value: bought.reduce((a, b) => a + (b.p.stats?.value ?? b.p.price ?? 0), 0),
    cashflow: bought.reduce((a, b) => a + (b.p.stats?.cashflow ?? 0), 0),
    created: bought.reduce((a, b) => a + Math.max(0, b.p.stats?.equityCreated ?? 0), 0),
  };
}

export function ProjectList({ me, firstName, projects, drafts = [] }: { me: string; firstName: string; projects: ProjectSummary[]; drafts?: ProjectSummary[] }) {
  const [items, setItems] = useState(projects);
  const [tab, setTab] = useState<"alle" | "mine" | "faelles" | "raad">("alle");
  const [equity, setEquity] = useState(350_000);
  const [ask, setAsk] = useState<string | null>(null);
  const [view, setView] = useState<"kort" | "ark">("kort");
  const [draftItems, setDraftItems] = useState(drafts);
  const [failed, setFailed] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const router = useRouter();

  // The equity is a planning number per person: kept on this device, not on the server.
  useEffect(() => { try { const v = Number(localStorage.getItem(EQ_KEY)); if (v > 0) setEquity(v); } catch { /* private mode */ } }, []);
  const setEq = (v: number) => { setEquity(v); try { localStorage.setItem(EQ_KEY, String(v)); } catch { /* private mode */ } };

  const affordable = (p: ProjectSummary) => { const c = cashNeed(p); return c != null && c <= equity; };
  const list = useMemo(() => items.filter((p) => (tab === "mine" ? p.owner === me && !p.shared : tab === "faelles" ? p.shared : tab === "raad" ? affordable(p) && kind(p) !== "drop" : true)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, tab, me, equity]);
  const sim = useMemo(() => chain(items, equity), [items, equity]);
  const qualified = items.filter((p) => kind(p) === "koeb" || kind(p) === "forhandl").length;
  const pipeline = items.filter((p) => kind(p) !== "drop").reduce((a, p) => a + (p.price ?? 0), 0);
  const created = items.filter((p) => kind(p) !== "drop").reduce((a, p) => a + Math.max(0, p.stats?.equityCreated ?? 0), 0);

  // Gone from the screen at once; the server deletes one at a time in the background, so quick deletes never undo each other.
  const remove = (id: string) => {
    const gone = items.find((x) => x.id === id) ?? null, goneDraft = draftItems.find((x) => x.id === id) ?? null;
    setAsk(null); setFailed(null);
    setItems((xs) => xs.filter((x) => x.id !== id));
    setDraftItems((xs) => xs.filter((x) => x.id !== id));
    queue.current = queue.current.then(async () => {
      const r = await fetch(`/api/projekter/${id}`, { method: "DELETE" }).catch(() => null);
      if (r?.ok) { router.refresh(); return; }
      if (gone) setItems((xs) => [gone, ...xs]);
      if (goneDraft) setDraftItems((xs) => [goneDraft, ...xs]);
      setFailed((gone ?? goneDraft)?.title ?? "Projektet");
    });
  };

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.028em] text-slate-900 sm:text-[30px]">Projekter</h1>
          <p className="mt-1 max-w-2xl text-[15px] text-slate-500">
            {firstName ? `${firstName}, et` : "Et"} projekt er én bolig: fra linket til konklusionen. Fælles projekter kan I begge se og rette.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Visning" size="sm" value={view} onChange={setView} options={[{ id: "kort", label: "Kort" }, { id: "ark", label: "Regneark" }]} />
          <Link href="/app/projekter/ny" className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}><Plus size={16} /> Nyt projekt</Link>
        </div>
      </div>

      {view === "ark" && <AnalysisSheet projects={items} drafts={draftItems} />}
      {view === "kort" && <>

      {items.length > 0 && (
        <>
          <section aria-label="Nøgletal" className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-4">
            {[
              { l: "Projekter", v: <Ticker value={items.length} format={(n) => String(Math.round(n))} />, s: `${items.filter((p) => !p.verdict).length} ikke regnet færdig` },
              { l: "Kvalificerede", v: <Ticker value={qualified} format={(n) => String(Math.round(n))} />, s: "Køb eller forhandl" },
              { l: "I pipelinen", v: <Ticker value={pipeline} format={mio} />, s: "Udbudspris, uden droppede" },
              { l: "Værdi skabt på papiret", v: <Ticker value={created} format={mio} />, s: "Værdi efter minus alt, I lægger i" },
            ].map((k, i) => (
              <div key={k.l} className="ni-rise border-b border-r border-slate-100 px-4 py-4 lg:border-b-0" style={{ ["--i" as string]: i }}>
                <p className="text-[12px] font-medium text-slate-500">{k.l}</p>
                <p className="figure mt-1 text-[24px] leading-tight text-slate-900">{k.v}</p>
                <p className="mt-0.5 truncate text-[12px] text-slate-400">{k.s}</p>
              </div>
            ))}
          </section>

          <section aria-label="Kapital" className="ni-rise mt-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" style={{ ["--i" as string]: 4 }}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[15px] font-semibold text-slate-900"><Wallet size={16} className="text-slate-400" /> Hvad rækker jeres egenkapital til?</p>
                <p className="mt-0.5 max-w-xl text-[13px] text-slate-500">Boligerne købes én ad gangen, bedste konklusion først. Hver kræver sin egenkapital på toppen; efter refinansieringen er kun det, der bliver stående i boligen, bundet.</p>
              </div>
              <label className="text-[13px] font-medium text-slate-600">Egenkapital
                <span className="mt-1 flex h-11 w-48 items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100">
                  <NumberInput aria-label="Egenkapital" value={equity} onValueChange={(v) => setEq(Math.max(0, v ?? 0))} className="h-full min-w-0 flex-1 bg-transparent px-3 text-right text-[15px] font-semibold tabular-nums text-slate-900 outline-none" />
                  <span className="pr-3 text-[13px] text-slate-500">kr</span>
                </span>
              </label>
            </div>

            {/* Where the money goes: one segment per home it buys, the rest free. */}
            <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${sim.bought.length} boliger binder ${fmtKr(equity - sim.free)}, ${fmtKr(Math.max(0, sim.free))} fri`}>
              {sim.bought.map((b, i) => (
                <span key={b.p.id} title={`${b.p.title}: ${fmtKr(b.tied)}`} className="h-full transition-[width] duration-700 ease-out" style={{ width: `${equity ? (b.tied / equity) * 100 : 0}%`, background: SEG[i % SEG.length] }} />
              ))}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div><dt className="text-[12px] text-slate-500">Boliger I kan købe</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={sim.bought.length} format={(n) => String(Math.round(n))} /> <span className="text-[13px] font-normal text-slate-400">af {items.filter((p) => kind(p) !== "drop").length}</span></dd></div>
              <div><dt className="text-[12px] text-slate-500">Samlet ejendomsværdi</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={sim.value} format={mio} /></dd></div>
              <div><dt className="text-[12px] text-slate-500">Cash flow i alt</dt><dd className={clsx("figure text-[20px]", sim.cashflow >= 0 ? "text-emerald-700" : "text-rose-700")}><Ticker value={sim.cashflow} format={(n) => `${Math.round(n).toLocaleString("da-DK")} kr/md.`} /></dd></div>
              <div><dt className="text-[12px] text-slate-500">Egenkapital tilbage</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={Math.max(0, sim.free)} format={tkr} /></dd></div>
            </dl>
            {sim.bought.length > 0 && <p className="mt-3 text-[12px] text-slate-500">Rækkefølge: {sim.bought.map((b) => b.p.title).join(" → ")}. Projekter uden færdig beregning regnes med 20 % udbetaling og omkostninger.</p>}
          </section>

          <div className="mt-6">
            <Segmented label="Vis projekter" value={tab} onChange={setTab} size="sm"
              options={[{ id: "alle", label: `Alle (${items.length})` }, { id: "raad", label: `Råd til (${items.filter((p) => affordable(p) && kind(p) !== "drop").length})` }, { id: "mine", label: "Kun mine" }, { id: "faelles", label: "Fælles" }]} />
          </div>
        </>
      )}

      {list.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white">
          <Empty icon={<FolderOpen size={22} strokeWidth={1.8} />} title={items.length ? "Ingen projekter her" : "Ingen projekter endnu"}
            text={tab === "raad" ? "Ingen af projekterne passer til egenkapitalen. Hæv beløbet eller find billigere boliger." : "Indsæt et link til en bolig fra Boligsiden eller mæglerens side. Værdi, BBR og handler i området hentes med det samme."}
            action={<Link href="/app/projekter/ny" className={btn.primary}><Plus size={16} /> Nyt projekt</Link>} />
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p, i) => {
            const need = cashNeed(p);
            const ok = need != null && need <= equity;
            const mine = p.owner === me;
            return (
              <li key={p.id} className="ni-rise relative" style={{ ["--i" as string]: Math.min(i, 8) }}>
                <Link href={`/app/projekter/${p.id}`} aria-label={`Åbn ${p.address}`}
                  className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white card-highlight transition-transform hover:-translate-y-[1px] hover:shadow-card-lift">
                  <div className="relative aspect-[16/9] bg-slate-100">
                    {p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
                    {p.shared && <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-0.5 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200"><Users size={12} strokeWidth={1.8} /> Fælles</span>}
                    {need != null && kind(p) !== "drop" && (
                      <span className={clsx("absolute bottom-3 left-3 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1", ok ? "bg-emerald-600 text-white ring-emerald-700" : "bg-white/95 text-slate-700 ring-slate-200")}>
                        {ok ? "Råd til" : `Mangler ${tkr(need - equity)}`}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="truncate text-[15px] font-semibold text-slate-900">{p.title}</p>
                    <p className="truncate text-[13px] text-slate-500">{p.address}</p>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                      <div className="min-w-0"><dt className="text-slate-400">Pris</dt><dd className="truncate font-semibold tabular-nums text-slate-900">{p.price ? tkr(p.price) : "–"}</dd></div>
                      <div className="min-w-0"><dt className="text-slate-400">Værdi efter</dt><dd className="truncate font-semibold tabular-nums text-slate-900">{p.stats?.value ? tkr(p.stats.value) : "–"}</dd></div>
                      <div className="min-w-0"><dt className="text-slate-400">Cash flow</dt><dd className={clsx("truncate font-semibold tabular-nums", p.stats?.cashflow == null ? "text-slate-900" : p.stats.cashflow >= 0 ? "text-emerald-700" : "text-rose-700")}>{p.stats?.cashflow != null ? `${Math.round(p.stats.cashflow).toLocaleString("da-DK")} kr` : "–"}</dd></div>
                    </dl>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                      {p.verdict ? (
                        <span className={clsx("truncate rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", VERDICT_TONE[kind(p) ?? ""] ?? "bg-slate-50 text-slate-700 ring-slate-200")}>{p.verdict.split(":").slice(1).join(":") || p.verdict}</span>
                      ) : <span className="text-[12px] text-slate-400">Ikke regnet færdig</span>}
                      <span className="shrink-0 text-[12px] text-slate-400">{p.updatedBy.split(" ")[0]} · {when(p.updatedAt)}</span>
                    </div>
                  </div>
                  <span aria-hidden className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[13px] font-semibold text-blue-700">Åbn projektet <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></span>
                </Link>

                {mine && (ask === p.id ? (
                  <div role="alertdialog" aria-label={`Slet ${p.title}?`} className="ni-pop absolute inset-x-3 top-3 z-10 rounded-xl border border-rose-200 bg-white p-3 shadow-card-lift">
                    <p className="text-[13px] font-semibold text-slate-900">Slet projektet?</p>
                    <p className="text-[12px] text-slate-500">Plantegning, renovering og beregninger forsvinder. Det kan ikke fortrydes.</p>
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => remove(p.id)} className={btn.danger}>Slet</button>
                      <button type="button" onClick={() => setAsk(null)} className={btn.ghost}>Fortryd</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" aria-label={`Slet ${p.title}`} onClick={() => setAsk(p.id)}
                    className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-lg bg-white/95 text-slate-500 ring-1 ring-slate-200 transition-colors hover:bg-rose-50 hover:text-rose-600 active:scale-95">
                    <Trash2 size={15} />
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      )}

      {/* Analyses not saved to the list: out of the way, gone by themselves after 14 days. */}
      </>}

      {failed && <p role="alert" className="mt-4 text-[14px] text-rose-700">{failed} kunne ikke slettes. Prøv igen.</p>}

      {draftItems.length > 0 && (
        <details className="group mt-8 border-t border-slate-200 pt-4">
          <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 text-[14px] text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
            Ikke gemte analyser ({draftItems.length}) <span className="text-[12px] text-slate-400">· slettes efter 14 dage uden ændringer</span>
          </summary>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {draftItems.map((p) => (
              <li key={p.id} className="flex items-center">
                <Link href={`/app/projekter/${p.id}`} className="flex min-h-[48px] min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50">
                  <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-slate-900">{p.title}</span><span className="block truncate text-[12px] text-slate-500">{p.address}</span></span>
                  <span className="shrink-0 text-[12px] text-slate-400">{when(p.updatedAt)}</span>
                </Link>
                <button type="button" aria-label={`Slet ${p.title}`} onClick={() => remove(p.id)} className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
