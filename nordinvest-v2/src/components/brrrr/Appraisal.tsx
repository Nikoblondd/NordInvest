"use client";

/*
 * Vurdering: what this home is worth, built like an appraiser's sheet. One
 * number, the lines it is made of (each with its source), what has not been
 * looked at, and the price the member plans to pay, which the whole project
 * is then calculated at.
 */
import { useMemo, useState } from "react";
import { clsx } from "@/lib/clsx";
import { Segmented } from "@/components/app/ui";
import { NumberInput } from "@/components/ui/NumberInput";
import { appraisalFor, negotiationFor } from "@/lib/brrrr/deal";
import { CONDITION_LABEL } from "@/lib/brrrr/renovation";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { kr } from "./fmt";

const CONF = { høj: "text-emerald-700", middel: "text-slate-900", lav: "text-rose-700" } as const;
const signedKr = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(Math.round(n)).toLocaleString("da-DK")} kr`;

export function AppraisalPanel({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const a = useMemo(() => appraisalFor(p, d), [p, d]);
  const n = useMemo(() => negotiationFor(p, d, a), [p, d, a]);
  const [adjust, setAdjust] = useState(false);
  if (!a) return null;
  const asking = p.listing.price;
  const offer = p.assumptions.offerPrice && p.assumptions.offerPrice > 0 ? p.assumptions.offerPrice : null;
  const pay = offer ?? asking;
  const own = p.appraisal?.own ?? null;
  const setOwn = (amount: number | null, sign: 1 | -1, note?: string) => update((x) => ({ ...x, appraisal: { own: amount ? Math.abs(amount) * sign : null, note: note ?? x.appraisal?.note ?? "" } }));
  const setOffer = (v: number | null) => update((x) => ({ ...x, assumptions: { ...x.assumptions, offerPrice: v && v > 0 && v !== x.listing.price ? v : null } }));
  const sign: 1 | -1 = own != null && own > 0 ? 1 : -1;
  const quick: { l: string; v: number }[] = [
    ...(asking ? [{ l: "Udbudspris", v: asking }] : []),
    { l: "Vurderet værdi", v: a.value.mid },
    ...(n ? [{ l: "Anbefalet bud", v: n.bid }] : []),
  ];
  const diff = pay ? pay - a.value.mid : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="px-5 pt-5 sm:px-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[16px] font-semibold text-slate-900">Vurdering</h2>
          <p className="text-[13px] text-slate-500">Sikkerhed: <span className={clsx("font-medium", CONF[a.confidence])}>{a.confidence}</span></p>
        </div>
        <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {p.valuation?.status === "ok" && p.valuation.nUsed === 0
            ? <Line label="Gennemsnitspris i området" amount={kr(Math.round(a.base.mid / 5000) * 5000)} note={`Ingen lignende handler at sammenligne med. Justeret for stand: ${CONDITION_LABEL[p.condition].toLowerCase()}.`} source={p.valuation.sources?.[0] ?? "Boligsiden"} />
            : <Line label="Lignende boliger solgt i området" amount={kr(Math.round(a.base.mid / 5000) * 5000)} note={`${p.valuation?.status === "ok" ? `${p.valuation.nUsed} handler. ` : ""}Justeret for stand: ${CONDITION_LABEL[p.condition].toLowerCase()}.`} source="Tinglyste handler" />}
          {a.lines.filter((l) => l.id !== "egen").map((l) => <Line key={l.id} label={l.label} amount={signedKr(l.amount)} note={l.note} source={l.source} tone={l.amount < 0 ? "neg" : "pos"} />)}
          {(adjust || own != null) && (
            <div className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[14px] text-slate-900">Egen justering</dt>
                <dd className="flex items-center gap-2">
                  <Segmented label="Retning" size="sm" value={sign === 1 ? "plus" : "minus"} onChange={(v) => setOwn(own ? Math.abs(own) : null, v === "plus" ? 1 : -1)} options={[{ id: "minus", label: "Fradrag" }, { id: "plus", label: "Tillæg" }]} />
                  <NumberInput aria-label="Egen justering i kroner" placeholder="0" className="h-9 w-32 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-[14px] text-slate-900" value={own ? Math.abs(own) : null} onValueChange={(v) => setOwn(v ?? null, sign)} />
                </dd>
              </div>
              <input aria-label="Begrundelse for justeringen" placeholder="Begrundelse, fx altan mod syd eller støj fra vejen" value={p.appraisal?.note ?? ""} maxLength={140}
                onChange={(e) => setOwn(own ? Math.abs(own) : null, sign, e.target.value)}
                className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-700 placeholder:text-slate-400" />
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 py-3.5">
            <dt className="text-[15px] font-semibold text-slate-900">Vurderet værdi</dt>
            <dd className="figure text-[20px] text-slate-900">{kr(a.value.mid)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-4 text-[13px]">
          {!adjust && own == null && <button type="button" onClick={() => setAdjust(true)} className="font-medium text-blue-700 hover:underline">Tilføj egen justering</button>}
          {a.notSeen.length > 0 && (
            <details className="group min-w-0">
              <summary className="cursor-pointer list-none font-medium text-slate-500 hover:text-slate-900 [&::-webkit-details-marker]:hidden">Ikke med i vurderingen ({a.notSeen.length})</summary>
              <ul className="mt-2 space-y-1 text-slate-600">{a.notSeen.map((x) => <li key={x}>{x}</li>)}</ul>
            </details>
          )}
        </div>
      </div>

      <div className="rounded-b-2xl border-t border-slate-200 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <label className="block">
            <span className="block text-[14px] font-semibold text-slate-900">Jeres købspris</span>
            <span className="mt-1.5 flex h-11 w-48 items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100">
              <NumberInput aria-label="Jeres købspris" className="h-full min-w-0 flex-1 rounded-lg bg-transparent px-3 text-[16px] font-medium tabular-nums text-slate-900 outline-none" value={pay ?? null} onValueChange={(v) => setOffer(v ?? null)} />
              <span className="pr-3 text-[14px] text-slate-500">kr</span>
            </span>
          </label>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            {quick.map((q) => (
              <button key={q.l} type="button" aria-pressed={pay === q.v} onClick={() => setOffer(q.v)}
                className={clsx("flex min-h-[44px] flex-col items-start justify-center text-left transition-colors", pay === q.v ? "text-slate-900" : "text-slate-500 hover:text-slate-900")}>
                <span className={clsx("border-b pb-px", pay === q.v ? "border-slate-900 font-semibold" : "border-transparent")}>{q.l}</span>
                <span className="tabular-nums">{kr(q.v)}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-[13px] text-slate-600">
          Resten af beregningen bruger denne pris.
          {diff != null && Math.abs(diff) >= a.value.mid * 0.01 && <> Den ligger {kr(Math.abs(diff))} {diff > 0 ? "over" : "under"} den vurderede værdi.</>}
          {n?.walkAway != null && <> Jeres afkastkrav er opfyldt op til {kr(n.walkAway)}.</>}
        </p>
      </div>
    </section>
  );
}

function Line({ label, amount, note, source, tone }: { label: string; amount: string; note: string; source: string; tone?: "neg" | "pos" }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="min-w-0">
        <span className="block text-[14px] text-slate-900">{label}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-500">{note} Kilde: {source}.</span>
      </dt>
      <dd className={clsx("shrink-0 text-[15px] font-medium", tone === "neg" ? "text-rose-700" : tone === "pos" ? "text-emerald-700" : "text-slate-900")}>{amount}</dd>
    </div>
  );
}
