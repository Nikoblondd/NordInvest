"use client";

/*
 * One project, one page: five steps from the home as it stands to the
 * conclusion. Every edit is saved automatically; if the partner saved in
 * between, nothing is overwritten without asking.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, BookmarkPlus, Check, Cloud, ExternalLink, FileText, Loader2, Trash2, Users } from "lucide-react";
import { Toggle, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { derive } from "@/lib/brrrr/model";
import { priceList } from "@/lib/brrrr/renovation";
import type { Project } from "@/lib/brrrr/project";
import { range, kr, krMd, m2 } from "./fmt";
import { StepValue } from "./StepValue";
import { StepPlan } from "./StepPlan";
import { StepRenovation } from "./StepRenovation";
import { StepDesign } from "./StepDesign";
import { StepRent } from "./StepRent";
import { appraisalFor } from "@/lib/brrrr/deal";
import { StepPapers } from "./StepPapers";
import { StepBrrrr } from "./StepBrrrr";
import { Hero } from "./Ticker";
import { hydrate } from "@/lib/brrrr/design";
import { planArea } from "@/lib/brrrr/floorplan";

export type Update = (fn: (p: Project) => Project) => void;

const STEPS = [
  { id: "vaerdi", n: 1, label: "Bolig & værdi" },
  { id: "plan", n: 2, label: "Plantegning" },
  { id: "arkitekt", n: 3, label: "Arkitekt" },
  { id: "renovering", n: 4, label: "Renovering" },
  { id: "leje", n: 5, label: "Leje" },
  { id: "brrrr", n: 6, label: "Konklusion" },
] as const;
/** Papirer is not a step of the analysis: it belongs to the project, opened from its header. */
type StepId = (typeof STEPS)[number]["id"] | "papirer";
const isView = (s: string | null | undefined): s is StepId => !!s && (s === "papirer" || STEPS.some((x) => x.id === s));

export function ProjectApp({ initial, me, overrides, aiReady, initialStep }: { initial: Project; me: string; overrides: Record<string, number>; aiReady: boolean; initialStep?: string }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const version = useRef(initial.version);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [conflict, setConflict] = useState<Project | null>(null);
  const [step, setStep] = useState<StepId>(isView(initialStep) ? initialStep : "vaerdi");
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
    if (isView(s)) setStep(s);
  }, []);
  const go = (s: StepId) => {
    setStep(s);
    const u = new URL(window.location.href);
    u.searchParams.set("trin", s);
    window.history.replaceState(null, "", u);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const inflight = useRef<Promise<void> | null>(null);
  const deleted = useRef(false);
  const update: Update = useCallback((fn) => { setP((cur) => fn(cur)); setStatus("dirty"); }, []);

  const save = useCallback(async (proj: Project) => {
    // One save at a time: a second save waits for the first, so it carries the version the first one got back.
    const prev = inflight.current;
    let done!: () => void;
    inflight.current = new Promise<void>((res) => { done = res; });
    if (prev) await prev;
    if (deleted.current) { done(); return false; }
    try { return await saveNow(proj); } finally { done(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices]);

  /** What a save sends: the project plus the verdict and figures the project list shows. */
  const body = (proj: Project) => {
    const dd = derive(proj, prices);
    const vd = dd.verdict;
    const stats = { value: dd.value?.after.mid ?? null, renovation: dd.renovation, peakCash: dd.result?.peakCash ?? null, cashLeft: dd.result?.cashLeft ?? null, cashflow: dd.result?.monthly.cashflowExPrincipal ?? null, equityCreated: dd.result?.equityCreated ?? null };
    return JSON.stringify({ project: proj, baseVersion: version.current, verdict: vd ? `${vd.kind}:${vd.title}` : null, stats });
  };
  const saveNow = async (proj: Project): Promise<boolean> => {
    setStatus("saving");
    const r = await fetch(`/api/projekter/${proj.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: body(proj) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; project?: Project; current?: Project | null } | null;
    if (r?.status === 409 && j?.current) { setConflict(j.current); setStatus("error"); return false; }
    if (!j?.ok || !j.project) { setStatus("error"); return false; }
    version.current = j.project.version;
    setStatus((s) => (s === "saving" ? "saved" : s));
    return true;
  };

  // Save a moment after the last edit.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (status !== "dirty" || conflict || deleted.current) return;
    const t = setTimeout(() => void save(p), 900);
    return () => clearTimeout(t);
  }, [p, status, conflict, save]);

  // Leaving the project (in-app link or closing the tab) never drops the last edits: they are sent at once.
  const latest = useRef(p);
  latest.current = p;
  const statusRef = useRef(status);
  statusRef.current = status;
  /** Save now if anything is unsaved; true when the server has the latest edits. */
  const flush = useCallback(async () => (statusRef.current === "saved" ? true : save(latest.current)), [save]);
  useEffect(() => {
    const flush = () => {
      // Also while a save runs: closing or reloading the page cancels that request, so the edits go again (the server accepts a newer save by the same member).
      if (deleted.current || (statusRef.current !== "dirty" && statusRef.current !== "saving")) return;
      const proj = latest.current;
      void fetch(`/api/projekter/${proj.id}`, { method: "PUT", keepalive: true, headers: { "content-type": "application/json" }, body: body(proj) }).catch(() => null);
    };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); if (statusRef.current === "dirty" && !deleted.current) void save(latest.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (deleted.current) return; if (status === "dirty" || status === "saving") { e.preventDefault(); e.returnValue = ""; } };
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

  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    // Stop autosave first: a save landing after the delete would bring the project back.
    deleted.current = true;
    setRemoving(true);
    if (inflight.current) await inflight.current;
    const r = await fetch(`/api/projekter/${p.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { router.push("/app/projekter"); router.refresh(); return; }
    deleted.current = false;
    setRemoving(false);
  };

  const [justSaved, setJustSaved] = useState(false);
  const [keeping, setKeeping] = useState(false);
  // A new analysis is a draft until saved: then it joins "Mine projekter" (and the partner can see it if shared).
  // Saved right away (no autosave delay), and "Gemt" is only shown once the server has it.
  const keep = async () => {
    const next = { ...p, draft: false };
    setP(next);
    setKeeping(true);
    const ok = await save(next);
    setKeeping(false);
    if (ok) {
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 3500);
      router.refresh();
    }
  };
  const vd = d.verdict;
  // Re-checked from the stored operations, so a sharper check also counts for designs made earlier.
  const buildable = useMemo(() => (p.design && p.plan.before ? hydrate(p.design, p.plan.before).filter((x) => x.report.ok).length : null), [p.design, p.plan.before]);
  const drawn = planArea(p.plan.before ?? { rooms: [] } as never);
  const done: Record<(typeof STEPS)[number]["id"], boolean> = {
    vaerdi: !!d.value, plan: drawn > 0, arkitekt: !!p.design?.approved, renovering: d.renovation > 0 || !!p.plan.after, leje: !!d.result, brrrr: !!vd,
  };
  const created = d.value ? d.value.after.mid - d.value.asIs.mid * ((d.areaAfter ?? 1) / (d.area ?? 1)) - d.renovation * (1 + p.assumptions.contingencyPct / 100) : null;
  const ps = p.papers?.summary ?? null;
  const ap = appraisalFor(p, d);
  const wide = p.listing.type === "hus" || (p.valuation?.status === "ok" && p.valuation.confidence === "lav");
  const r5 = (n: number) => Math.round(n / 5000) * 5000;
  const rk = (n: number) => Math.round(n / 1000) * 1000;
  const hero =
    step === "vaerdi" ? (ap
      // The appraised value of this home. Where the measured error is large (houses, thin data) it is shown as the interval.
      ? <Hero label="Vurderet værdi" value={ap.value.mid} format={wide ? () => range(ap.value.low, ap.value.high) : undefined}
          sub={p.listing.price && ap.overAsking != null ? <>Udbudt til {kr(p.listing.price)} · <b className={clsx("font-semibold", ap.overAsking > 0 ? "text-rose-700" : "text-emerald-700")}>{kr(r5(Math.abs(ap.overAsking)))} {ap.overAsking > 0 ? "over" : "under"}</b> vurderingen</> : null} />
      : <Hero label="Vurderet værdi" value={null} sub="Kræver handler i området." />)
    : step === "plan" && p.plan.keep === true ? <Hero label="Planløsning" value={d.area ?? null} format={(n) => `${Math.round(n).toLocaleString("da-DK")} m²`} sub="Rummene beholdes, som de er." />
    : step === "plan" ? <Hero label="Plantegning" value={drawn ? Math.round(drawn * 10) / 10 : null} format={(n) => `${n.toLocaleString("da-DK", { maximumFractionDigits: 0 })} m²`} fallback="0 m²"
      progress={d.area ? drawn / (d.area * 0.92) : null} sub={d.area ? `Tegnet af ${m2(d.area)}. Ca. 8 % af arealet er vægge.` : "Tegnet"} />
    : step === "arkitekt" ? <Hero label="Arkitektforslag" value={buildable} format={(n) => `${Math.round(n)} af ${p.design?.directions.length ?? 0} kan bygges`} fallback="Ikke lavet endnu"
      sub={p.design?.approved ? `Godkendt: ${p.design.directions.find((x) => x.id === p.design?.approved?.id)?.title ?? "forslag"}` : "Bud på planløsning og indretning ud fra plantegningen og annoncens fotos."} />
    : step === "renovering" ? <Hero label="Gevinst ved renovering" value={created == null ? null : rk(created)} signed tone="auto"
      sub={d.value ? <>Værdi efter renovering {kr(rk(d.value.after.mid))}. Renoveringen koster {kr(rk(d.renovation * (1 + p.assumptions.contingencyPct / 100)))}.</> : "Kræver en markedsværdi i trin 1."} />
    : step === "leje" ? <Hero label="Cash flow pr. måned" value={d.result?.monthly.cashflowExPrincipal ?? null} format={(n) => krMd(n)} signed tone="auto"
      sub={d.result ? <>Før afdrag, ved en leje på {krMd(d.result.monthly.rent)}</> : "Kræver leje og finansiering."} />
    : step === "papirer" ? (ps?.shareTotals
      ? <Hero label="Jeres andel af foreningens regninger" value={Math.round(ps.shareTotals.total / 100) * 100} fallback="0 kr" tone={ps.shareTotals.total > 0 ? "neg" : "plain"} sub={`${ps.flags.length} forhold fundet i ${p.papers?.docs.length ?? 0} dokumenter`} />
      : <Hero label="Forhold i papirerne" value={ps ? ps.flags.length : null} format={(n) => String(Math.round(n))} fallback="Ingen papirer endnu" tone={ps && ps.flags.some((f) => f.level === "hoej") ? "neg" : "plain"}
          sub={ps ? `${ps.flags.filter((f) => f.level === "hoej").length} alvorlige · ${p.papers?.docs.length ?? 0} dokumenter læst` : "Læg referater, regnskab og rapporter ind herunder."} />)
    // The verdict itself is the card below; the number here is what the purchase leaves behind.
    : <Hero label="Friværdi efter renovering" value={d.result ? rk(d.result.equityCreated) : null} signed tone="auto" sub="Værdi efter renovering minus købspris og alle omkostninger." />;

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/app/projekter" className="inline-flex min-h-[40px] items-center gap-1.5 text-[14px] font-medium text-slate-500 hover:text-slate-900"><ArrowLeft size={16} /> Projekter</Link>
        {p.draft && status !== "error" ? <span className="text-[13px] text-slate-400">Kladde · ikke på listen</span> : <SaveState status={status} onRetry={() => void save(p)} />}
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

      <header className="mt-1 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[20px] font-semibold leading-tight tracking-[-0.02em] text-slate-900">{p.title}</h1>
          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-[13px] text-slate-500">
            <span className="truncate">{p.listing.address}</span>
            {p.listing.url && <a href={p.listing.url} target="_blank" rel="noreferrer" aria-label="Åbn annoncen" className="shrink-0 text-slate-400 hover:text-slate-700"><ExternalLink size={13} /></a>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {(!p.draft || (p.papers?.docs.length ?? 0) > 0) && (
            <button type="button" onClick={() => go(step === "papirer" ? "brrrr" : "papirer")} aria-pressed={step === "papirer"}
              className={clsx("inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition", step === "papirer" ? "ni-mint" : "border border-slate-200 bg-white text-slate-700 hover:text-slate-900")}>
              <FileText size={15} strokeWidth={1.8} /> Papirer{p.papers?.docs.length ? <span className="tabular-nums text-slate-500">· {p.papers.docs.length}</span> : null}
            </button>
          )}
          {p.draft && isOwner && (
            <button type="button" onClick={() => void keep()} disabled={keeping} className={clsx(btn.primary, "min-h-[40px] shadow-btn ring-1 ring-inset ring-white/10")}>{keeping ? <Loader2 size={16} className="animate-spin" /> : <BookmarkPlus size={16} />} {keeping ? "Gemmer…" : "Gem i mine projekter"}</button>
          )}
          {justSaved && <span className="ni-pop inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700"><Check size={15} /> Gemt i mine projekter</span>}
          {!p.draft && <label className="flex items-center gap-2 text-[13px] text-slate-600" title="Del projektet med din partner">
            <Users size={15} strokeWidth={1.8} className="text-slate-400" />
            <Toggle on={p.shared} onChange={(v) => update((x) => ({ ...x, shared: v }))} label="Fælles projekt" disabled={!isOwner} />
          </label>}
          {isOwner && (confirmDelete ? (
            <span className="flex items-center gap-1">
              <button type="button" className={btn.danger} onClick={remove} disabled={removing}>{removing ? "Sletter…" : "Slet"}</button>
              <button type="button" className={btn.ghost} onClick={() => setConfirmDelete(false)}>Fortryd</button>
            </span>
          ) : (
            <button type="button" aria-label="Slet projekt" onClick={() => setConfirmDelete(true)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
          ))}
        </div>
      </header>

      {/* The journey: five steps, one at a time. A step is ticked off when it has what the next one needs. */}
      <nav ref={navRef} aria-label="Trin" className="ni-pane sticky top-[128px] z-20 mt-4 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none] md:top-[84px] [&::-webkit-scrollbar]:hidden">
        <ol className="flex min-w-max items-center gap-1">
          {STEPS.map((s) => {
            const on = step === s.id, ok = done[s.id];
            return (
              <li key={s.id} className="flex items-center">
                <button type="button" onClick={() => go(s.id)} aria-current={on ? "step" : undefined} aria-label={s.label}
                  className={clsx("ni-step group relative flex h-10 items-center gap-2 rounded-full px-4 text-[14px]", on ? "font-semibold text-slate-900" : "font-medium text-slate-500 hover:text-slate-900")}>
                  <span className={clsx("flex h-6 w-6 items-center justify-center rounded-full text-[12px] tabular-nums", on ? "ni-step-num-on" : ok ? "bg-emerald-100 text-emerald-800" : "bg-slate-900/5 text-slate-500")}>{ok && !on ? <Check size={13} strokeWidth={2.6} /> : s.n}</span>
                  <span className={clsx(!on && "hidden sm:inline")}>{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-6">
        <div key={step} className="mb-8">{hero}</div>
        {step === "vaerdi" && <StepValue p={p} d={d} update={update} refresh={refresh} refreshing={refreshing} next={() => go("plan")} />}
        {step === "plan" && <StepPlan p={p} d={d} update={update} aiReady={aiReady} next={() => go("arkitekt")} />}
        {step === "arkitekt" && <StepDesign p={p} d={d} update={update} flush={flush} next={() => go("renovering")} />}
        {step === "renovering" && <StepRenovation p={p} d={d} update={update} prices={prices} next={() => go("leje")} />}
        {step === "leje" && <StepRent p={p} d={d} update={update} next={() => go("brrrr")} />}
        {step === "papirer" && <StepPapers p={p} update={update} next={() => go("brrrr")} />}
        {step === "brrrr" && <StepBrrrr p={p} d={d} update={update} go={go} />}
        {p.draft && isOwner && step === "brrrr" && (
          <section className="mt-8 flex flex-col items-start gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[17px] font-semibold text-slate-900">Vil I gå videre med boligen?</p>
              <p className="mt-0.5 text-[14px] text-slate-500">Gem den i mine projekter. Ellers slettes analysen af sig selv efter 14 dage.</p>
            </div>
            <button type="button" onClick={() => void keep()} disabled={keeping} className={clsx(btn.primary, "shrink-0 shadow-btn ring-1 ring-inset ring-white/10")}>{keeping ? <Loader2 size={16} className="animate-spin" /> : <BookmarkPlus size={16} />} {keeping ? "Gemmer…" : "Gem i mine projekter"}</button>
          </section>
        )}
      </div>
    </div>
  );
}

function SaveState({ status, onRetry }: { status: "saved" | "dirty" | "saving" | "error"; onRetry: () => void }) {
  if (status === "saving" || status === "dirty") return <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin" /> Gemmer</span>;
  if (status === "error") return <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-rose-700"><AlertTriangle size={14} /> Ikke gemt. Prøv igen</button>;
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500"><Cloud size={14} /><Check size={12} className="-ml-1.5" /> Gemt</span>;
}
