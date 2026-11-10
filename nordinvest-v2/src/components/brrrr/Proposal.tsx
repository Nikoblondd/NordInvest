"use client";

/*
 * The architect's proposal, as the first thing on the renovation step: today's
 * plan next to the proposed one, the value it creates in one big number, and
 * the steps one by one, each with what it costs and what it adds. Built in the
 * browser from the plan on the Plantegning step (see lib/brrrr/proposal), so it
 * answers at once; the AI review on top only explains and can rule out steps.
 */
import { useMemo, useState } from "react";
import { Check, Loader2, RotateCcw, Sparkles, X } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, diffPlans } from "@/lib/brrrr/floorplan";
import { buildProposal, proposalHash } from "@/lib/brrrr/proposal";
import type { PriceList } from "@/lib/brrrr/renovation";
import type { Project, ProposalReview } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas } from "./PlanCanvas";
import { Ticker } from "./Ticker";

const tk = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")} t.kr.`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ArchitectProposal({ p, update, prices, aiReady = true }: { p: Project; update: Update; prices: PriceList; aiReady?: boolean }) {
  const [off, setOff] = useState<{ id: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const hash = useMemo(() => proposalHash(p), [p]);
  const review: ProposalReview | null = p.proposal?.hash === hash ? p.proposal : null;
  const skip = useMemo(() => [...off.map((o) => o.id), ...(review?.drop ?? [])], [off, review]);
  // Only what the proposal depends on: not the after-plan or the choices the member makes.
  const key = JSON.stringify([p.plan.before, p.condition, p.valuation?.fetchedAt, p.assumptions, p.market?.fetchedAt, p.conditionReport, skip]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pr = useMemo(() => buildProposal(p, prices, skip), [key, prices]);

  const before = p.plan.before ?? EMPTY_PLAN;
  const after = pr?.project.plan.after ?? before;
  const diff = useMemo(() => diffPlans(before, after), [before, after]);
  const changed = useMemo(() => new Set([...diff.changedRooms, ...diff.newRooms]), [diff]);
  const inUse = !!pr && same(p.plan.after, pr.project.plan.after) && same(p.selection, pr.project.selection);
  const ownPlan = !!p.plan.after && !same(p.plan.after, before) && !inUse;

  if (!pr) return null;

  const use = () => {
    update((x) => ({ ...x, plan: { ...x.plan, after: pr.project.plan.after }, selection: pr.project.selection }));
    setConfirm(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const ask = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projekter/${p.id}/forslag`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; review?: ProposalReview; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.review) return setErr(j?.error ?? "Arkitekten svarede ikke. Prøv igen om lidt.");
    update((x) => ({ ...x, proposal: j.review! }));
  };

  if (!pr.steps.length) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-slate-500">Arkitektens forslag</p>
        <p className="mt-2 text-[17px] font-semibold text-slate-900">Ingen ændring betaler sig i denne plan.</p>
        <p className="mt-1 text-[14px] text-slate-500">Ingen ombygning inden for boligens vægge løfter værdien mere, end den koster. Tilpas selv herunder, hvis I ser noget andet.</p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/70 p-3 sm:gap-3 sm:p-4 lg:border-b-0 lg:border-r">
          <figure className="min-w-0">
            <figcaption className="px-1 pb-1.5 text-[12px] font-semibold text-slate-500">I dag</figcaption>
            <PlanCanvas label="Plan i dag" plan={before} mode="view" highlight={{ removedWalls: diff.removedWalls, changed, dimUntouched: true }} bearing={before.bearing} className="block h-auto max-h-[46vh] w-full" />
          </figure>
          <figure className="min-w-0">
            <figcaption className="px-1 pb-1.5 text-[12px] font-semibold text-blue-700">Forslaget</figcaption>
            <PlanCanvas label="Arkitektens forslag" plan={after} mode="view" highlight={{ changed, newWalls: diff.newWalls, dimUntouched: true }} bearing={before.bearing} className="block h-auto max-h-[46vh] w-full" />
          </figure>
        </div>

        <div className="flex flex-col p-5 sm:p-6">
          <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-slate-500">Arkitektens forslag</p>
          <p className="mt-2 text-[16px] font-medium leading-snug text-slate-900">{review?.headline ?? `${pr.steps.length} ${pr.steps.length === 1 ? "ændring" : "ændringer"} inden for boligens egne vægge.`}</p>
          <p className="figure mt-4 text-[44px] leading-none tracking-[-0.035em] text-emerald-600"><Ticker value={pr.total.net} format={(n) => `+${tk(n)}`} /></p>
          <p className="mt-1.5 text-[14px] text-slate-500">efter udgifter · værdi +{tk(pr.total.value)} · koster {tk(pr.total.cost)}</p>

          <div className="mt-auto pt-5">
            {inUse ? (
              <p className="flex min-h-[44px] items-center gap-2 text-[15px] font-semibold text-emerald-700"><Check size={18} /> I bruger forslaget</p>
            ) : confirm ? (
              <div className="rounded-xl bg-amber-50 p-3 text-[13px] text-amber-950">
                <p>Forslaget erstatter jeres egen plan og de valgte arbejder.</p>
                <div className="mt-2 flex gap-2"><button type="button" onClick={use} className={btn.primary}>Erstat</button><button type="button" onClick={() => setConfirm(false)} className={btn.ghost}>Behold min</button></div>
              </div>
            ) : (
              <button type="button" onClick={() => (ownPlan ? setConfirm(true) : use())} className={clsx(btn.primary, "w-full shadow-btn ring-1 ring-inset ring-white/10")}>Brug forslaget</button>
            )}
            {aiReady && !review && (
              <button type="button" onClick={ask} disabled={busy} className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-slate-900">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Arkitekten læser planen…" : "Få arkitektens vurdering af hvert trin"}
              </button>
            )}
            {err && <p className="mt-2 text-[13px] text-rose-700">{err}</p>}
          </div>
        </div>
      </div>

      <ol className="divide-y divide-slate-100 border-t border-slate-100">
        {pr.steps.map((s, i) => (
          <li key={s.id} className="ni-rise flex items-start gap-3 px-4 py-3.5 sm:gap-4 sm:px-6" style={{ ["--i" as string]: i }}>
            <span className={clsx("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums", s.layout ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600")}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-snug text-slate-900">{s.title}</p>
              <p className="mt-0.5 text-[13px] text-slate-500">{review?.notes[s.id] ?? s.why}</p>
              {s.flags[0] && <p className="mt-1 text-[12px] text-amber-800">{s.flags[0]}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="figure text-[17px] text-emerald-600">+{tk(s.net)}</p>
              <p className="text-[12px] tabular-nums text-slate-500">koster {tk(s.cost)}</p>
            </div>
            <button type="button" aria-label={`Fravælg: ${s.title}`} onClick={() => setOff((o) => [...o, { id: s.id, title: s.title }])} className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-100 hover:text-slate-600"><X size={16} /></button>
          </li>
        ))}
      </ol>
      {(off.length > 0 || (review?.drop.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3 text-[13px] text-slate-500 sm:px-6">
          {off.map((o) => (
            <button key={o.id} type="button" onClick={() => setOff((x) => x.filter((y) => y.id !== o.id))} className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-slate-200 px-3 hover:border-slate-300 hover:text-slate-800">
              <RotateCcw size={12} /> {o.title}
            </button>
          ))}
          {(review?.drop.length ?? 0) > 0 && <span>{review!.drop.length} trin fjernet af arkitekten som urealistiske i denne plan.</span>}
        </div>
      )}
    </section>
  );
}
