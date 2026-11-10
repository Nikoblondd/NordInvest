"use client";

/*
 * One project, one page: five steps from the home as it stands to the
 * conclusion. Every edit is saved automatically; if the partner saved in
 * between, nothing is overwritten without asking.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check, Cloud, ExternalLink, Loader2, Trash2, Users } from "lucide-react";
import { Toggle, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { derive } from "@/lib/brrrr/model";
import { priceList } from "@/lib/brrrr/renovation";
import type { Project } from "@/lib/brrrr/project";
import { kr, krMd, range } from "./fmt";
import { StepValue } from "./StepValue";
import { StepPlan } from "./StepPlan";
import { StepRenovation } from "./StepRenovation";
import { StepRent } from "./StepRent";
import { StepBrrrr } from "./StepBrrrr";
import { Ticker, ValueMeter } from "./Ticker";

export type Update = (fn: (p: Project) => Project) => void;

const STEPS = [
  { id: "vaerdi", n: 1, label: "Bolig & værdi" },
  { id: "plan", n: 2, label: "Plantegning" },
  { id: "renovering", n: 3, label: "Renovering" },
  { id: "leje", n: 4, label: "Leje" },
  { id: "brrrr", n: 5, label: "BRRRR & konklusion" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

export function ProjectApp({ initial, me, overrides, aiReady, initialStep }: { initial: Project; me: string; overrides: Record<string, number>; aiReady: boolean; initialStep?: string }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const version = useRef(initial.version);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [conflict, setConflict] = useState<Project | null>(null);
  const [step, setStep] = useState<StepId>(STEPS.some((x) => x.id === initialStep) ? (initialStep as StepId) : "vaerdi");
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const first = useRef(true);
  const navRef = useRef<HTMLElement>(null);
  // On a phone the step bar scrolls sideways: keep the active step in view (horizontal only).
  useEffect(() => {
    const nav = navRef.current, el = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (nav && el) nav.scrollTo({ left: Math.max(0, el.offsetLeft - 16), behavior: "smooth" });
  }, [step]);

  const prices = useMemo(() => priceList(overrides), [overrides]);
  const d = useMemo(() => derive(p, prices), [p, prices]);
  const isOwner = p.owner === me;

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("trin");
    if (s && STEPS.some((x) => x.id === s)) setStep(s as StepId);
  }, []);
  const go = (s: StepId) => {
    setStep(s);
    const u = new URL(window.location.href);
    u.searchParams.set("trin", s);
    window.history.replaceState(null, "", u);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const inflight = useRef<Promise<void> | null>(null);
  const update: Update = useCallback((fn) => { setP((cur) => fn(cur)); setStatus("dirty"); }, []);

  const save = useCallback(async (proj: Project) => {
    // One save at a time: a second save waits for the first, so it carries the version the first one got back.
    const prev = inflight.current;
    let done!: () => void;
    inflight.current = new Promise<void>((res) => { done = res; });
    if (prev) await prev;
    try { await saveNow(proj); } finally { done(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices]);

  const saveNow = async (proj: Project) => {
    const base = version.current;
    setStatus("saving");
    const dd = derive(proj, prices);
    const vd = dd.verdict;
    const stats = { value: dd.value?.after.mid ?? null, renovation: dd.renovation, peakCash: dd.result?.peakCash ?? null, cashLeft: dd.result?.cashLeft ?? null, cashflow: dd.result?.monthly.cashflowExPrincipal ?? null, equityCreated: dd.result?.equityCreated ?? null };
    const r = await fetch(`/api/projekter/${proj.id}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ project: proj, baseVersion: base, verdict: vd ? `${vd.kind}:${vd.title}` : null, stats }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; project?: Project; current?: Project | null } | null;
    if (r?.status === 409 && j?.current) { setConflict(j.current); setStatus("error"); return; }
    if (!j?.ok || !j.project) { setStatus("error"); return; }
    version.current = j.project.version;
    setStatus((s) => (s === "saving" ? "saved" : s));
  };

  // Save a moment after the last edit.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (status !== "dirty" || conflict) return;
    const t = setTimeout(() => void save(p), 900);
    return () => clearTimeout(t);
  }, [p, status, conflict, save]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (status === "dirty" || status === "saving") { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [status]);

  const refresh = async () => {
    setRefreshing(true);
    if (status === "dirty") await save(p);
    const r = await fetch(`/api/projekter/${p.id}`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; project?: Project } | null;
    if (j?.ok && j.project) { setP(j.project); version.current = j.project.version; setStatus("saved"); }
    setRefreshing(false);
  };

  const remove = async () => {
    const r = await fetch(`/api/projekter/${p.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) router.push("/app/projekter");
  };

  const vd = d.verdict;
  const tone = vd?.kind === "koeb" ? "emerald" : vd?.kind === "forhandl" ? "amber" : vd?.kind === "drop" ? "rose" : "slate";

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/app/projekter" className="inline-flex min-h-[40px] items-center gap-1.5 text-[14px] font-medium text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Projekter</Link>
        <SaveState status={status} onRetry={() => void save(p)} />
      </div>

      {conflict && (
        <div role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-950">
          <p className="font-semibold">{conflict.updatedBy} har ændret projektet, mens du arbejdede.</p>
          <p className="mt-0.5">Dine sidste ændringer er ikke gemt. Vælg, hvilken version der skal gælde.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btn.secondary} onClick={() => { setP(conflict); version.current = conflict.version; setConflict(null); setStatus("saved"); }}>Hent {conflict.updatedBy.split(" ")[0]}s version</button>
            <button type="button" className={btn.ghost} onClick={() => { version.current = conflict.version; setConflict(null); void save(p); }}>Behold min og overskriv</button>
          </div>
        </div>
      )}

      <header className="mt-2 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-[26px] font-semibold leading-tight tracking-[-0.028em] text-slate-900 sm:text-[30px]">{p.title}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-slate-500">
            <span className="min-w-0 truncate">{p.listing.address}</span>
            {p.listing.url && <a href={p.listing.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline">Annoncen <ExternalLink size={13} /></a>}
            <span>Oprettet af {p.ownerName.split(" ")[0]}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[14px] text-slate-700">
            <Users size={15} strokeWidth={1.8} className="text-slate-400" /> Fælles
            <Toggle on={p.shared} onChange={(v) => update((x) => ({ ...x, shared: v }))} label="Fælles projekt" disabled={!isOwner} />
          </label>
          {isOwner && (confirmDelete ? (
            <span className="flex items-center gap-1.5 text-[14px]">
              <button type="button" className={btn.danger} onClick={remove}>Slet projektet</button>
              <button type="button" className={btn.ghost} onClick={() => setConfirmDelete(false)}>Fortryd</button>
            </span>
          ) : (
            <button type="button" aria-label="Slet projekt" onClick={() => setConfirmDelete(true)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
          ))}
        </div>
      </header>

      {/* The running total: what it costs, what it is worth, what it pays. */}
      <section aria-label="Overblik" className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Udbudspris" value={kr(p.listing.price)} />
        <Stat label="Værdi som den står" value={d.value ? range(d.value.asIs.low, d.value.asIs.high) : "Mangler"} />
        <Stat label="Renovering" value={<Ticker value={d.renovation} />} sub={d.lines.length ? `+ ${p.assumptions.contingencyPct} % uforudset` : "Intet valgt endnu"} />
        <Stat label="Værdi efter" value={d.value ? range(d.value.after.low, d.value.after.high) : "Mangler"} />
        <Stat label="Cash flow" value={d.result ? <Ticker value={d.result.monthly.cashflowExPrincipal} format={krMd} /> : "–"} sub="Før afdrag" tone={d.result ? (d.result.monthly.cashflowExPrincipal >= 0 ? "pos" : "neg") : undefined} />
        <button type="button" onClick={() => go("brrrr")} className={clsx("flex flex-col justify-center border-b border-slate-100 px-4 py-3 text-left lg:border-b-0 lg:border-l lg:border-slate-200",
          tone === "emerald" ? "bg-emerald-50" : tone === "amber" ? "bg-amber-50" : tone === "rose" ? "bg-rose-50" : "bg-slate-50")}>
          <span className="text-[12px] font-medium text-slate-500">Konklusion</span>
          <span className={clsx("figure mt-0.5 text-[17px] leading-snug", tone === "emerald" ? "text-emerald-800" : tone === "amber" ? "text-amber-900" : tone === "rose" ? "text-rose-800" : "text-slate-500")}>{vd ? vd.title : "Mangler data"}</span>
        </button>
      </section>

      <nav ref={navRef} aria-label="Trin" className="sticky top-16 z-20 -mx-4 mt-4 overflow-x-auto border-b border-slate-200 bg-page/95 px-4 backdrop-blur sm:mx-0 sm:px-0">
        <ol className="flex min-w-max gap-1">
          {STEPS.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => go(s.id)} aria-current={step === s.id ? "step" : undefined}
                className={clsx("flex h-12 items-center gap-2 border-b-2 px-3 text-[14px] font-semibold transition-colors", step === s.id ? "border-blue-600 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800")}>
                <span className={clsx("figure text-[12px]", step === s.id ? "text-blue-600" : "text-slate-400")}>{String(s.n).padStart(2, "0")}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-5">
        {(step === "plan" || step === "renovering") && d.value && (
          <div className="mb-4 lg:fixed lg:bottom-6 lg:right-6 lg:z-30 lg:mb-0 lg:w-[300px]">
            <ValueMeter label={step === "plan" ? "Boligens værdi med denne plantegning" : "Værdi efter jeres plan"} value={d.value.after.mid} base={d.value.asIs.mid} baseLabel="som den står"
              note={step === "renovering" && d.renovation ? `renovering ${Math.round(d.renovation / 1000).toLocaleString("da-DK")} t.kr.` : undefined} />
          </div>
        )}
        {step === "vaerdi" && <StepValue p={p} d={d} update={update} refresh={refresh} refreshing={refreshing} next={() => go("plan")} />}
        {step === "plan" && <StepPlan p={p} d={d} update={update} aiReady={aiReady} next={() => go("renovering")} />}
        {step === "renovering" && <StepRenovation p={p} d={d} update={update} prices={prices} next={() => go("leje")} />}
        {step === "leje" && <StepRent p={p} d={d} update={update} next={() => go("brrrr")} />}
        {step === "brrrr" && <StepBrrrr p={p} d={d} update={update} />}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: "pos" | "neg" }) {
  return (
    <div className="min-w-0 border-b border-r border-slate-100 px-4 py-3 lg:border-b-0">
      <p className="text-[12px] font-medium text-slate-500">{label}</p>
      <p className={clsx("figure mt-0.5 text-[17px] leading-snug", tone === "pos" ? "text-emerald-700" : tone === "neg" ? "text-rose-700" : "text-slate-900")}>{value}</p>
      {sub && <p className="truncate text-[12px] text-slate-400">{sub}</p>}
    </div>
  );
}

function SaveState({ status, onRetry }: { status: "saved" | "dirty" | "saving" | "error"; onRetry: () => void }) {
  if (status === "saving" || status === "dirty") return <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" /> Gemmer</span>;
  if (status === "error") return <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-rose-700"><AlertTriangle size={14} /> Ikke gemt. Prøv igen</button>;
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500"><Cloud size={14} /><Check size={12} className="-ml-1.5" /> Gemt</span>;
}
