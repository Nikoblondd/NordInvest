"use client";

/*
 * Vurdering: what this home is worth, built like an appraiser's sheet. One
 * number, the lines it is made of (each with its source), what has not been
 * looked at, and the price the member plans to pay, which the whole project
 * is then calculated at.
 */
import { useMemo } from "react";
import { clsx } from "@/lib/clsx";
import { Segmented } from "@/components/app/ui";
import { NumberInput } from "@/components/ui/NumberInput";
import { appraisalFor, negotiationFor } from "@/lib/brrrr/deal";
import { CONDITION_LABEL } from "@/lib/brrrr/renovation";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { kr, range } from "./fmt";

const CONF = { høj: "bg-emerald-50 text-emerald-800 ring-emerald-200", middel: "bg-amber-50 text-amber-900 ring-amber-200", lav: "bg-rose-50 text-rose-800 ring-rose-200" } as const;
const signedKr = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(Math.round(n)).toLocaleString("da-DK")} kr`;

export function AppraisalPanel({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const a = useMemo(() => appraisalFor(p, d), [p, d]);
  const n = useMemo(() => negotiationFor(p, d, a), [p, d, a]);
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
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-slate-900">Vurdering af boligen</h2>
          <p className="mt-0.5 text-[14px] text-slate-500">Sandsynligt mellem {range(a.value.low, a.value.high)}</p>
        </div>
        <span className={clsx("rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", CONF[a.confidence])}>Sikkerhed: {a.confidence}</span>
      </div>

      <div className="px-5 pb-4 pt-3 sm:px-6">
        <dl className="divide-y divide-slate-100 border-t border-slate-100">
          {p.valuation?.status === "ok" && p.valuation.nUsed === 0
            ? <Line label="Gennemsnitspris i området" amount={kr(Math.round(a.base.mid / 5000) * 5000)} note={`ingen lignende handler · sat efter standen: ${CONDITION_LABEL[p.condition].toLowerCase()}`} source={p.valuation.sources?.[0] ?? "Boligsiden"} />
            : <Line label="Lignende boliger solgt i området" amount={kr(Math.round(a.base.mid / 5000) * 5000)} note={`${p.valuation?.status === "ok" ? `${p.valuation.nUsed} handler · ` : ""}sat efter standen: ${CONDITION_LABEL[p.condition].toLowerCase()}`} source="Tinglyste handler" />}
          {a.lines.filter((l) => l.id !== "egen").map((l) => <Line key={l.id} label={l.label} amount={signedKr(l.amount)} note={l.note} source={l.source} tone={l.amount < 0 ? "neg" : "pos"} />)}
          <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[14px] text-slate-900">Jeres egen justering</dt>
              <dd className="flex items-center gap-2">
                <Segmented label="Retning" size="sm" value={sign === 1 ? "plus" : "minus"} onChange={(v) => setOwn(own ? Math.abs(own) : null, v === "plus" ? 1 : -1)} options={[{ id: "minus", label: "Trækker fra" }, { id: "plus", label: "Lægger til" }]} />
                <NumberInput aria-label="Egen justering i kroner" placeholder="0" className="h-9 w-32 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-[14px] text-slate-900" value={own ? Math.abs(own) : null} onValueChange={(v) => setOwn(v ?? null, sign)} />
              </dd>
            </div>
            <input aria-label="Begrundelse for justeringen" placeholder="Hvad har I set? Fx altan mod syd, støj fra vejen, nyt køkken" value={p.appraisal?.note ?? ""} maxLength={140}
              onChange={(e) => setOwn(own ? Math.abs(own) : null, sign, e.target.value)}
              className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-700 placeholder:text-slate-400" />
          </div>
          <div className="flex items-baseline justify-between gap-3 py-3">
            <dt className="text-[14px] font-semibold text-slate-900">Vurderet værdi</dt>
            <dd className="figure text-[18px] text-slate-900">{kr(a.value.mid)}</dd>
          </div>
        </dl>
        <details className="group mt-1">
          <summary className="cursor-pointer list-none text-[13px] font-medium text-slate-500 hover:text-slate-900 [&::-webkit-details-marker]:hidden">Det har vurderingen ikke set ({a.notSeen.length})</summary>
          <ul className="mt-2 space-y-1.5">{a.notSeen.map((x) => <li key={x} className="flex gap-2 text-[13px] leading-relaxed text-slate-600"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />{x}</li>)}</ul>
        </details>
      </div>

      <div className="rounded-b-2xl border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block">
            <span className="block text-[13px] font-semibold text-slate-700">Jeres købspris</span>
            <NumberInput aria-label="Jeres købspris" className="mt-1.5 h-11 w-44 rounded-lg border border-slate-300 bg-white px-3 text-[16px] font-medium text-slate-900" value={pay ?? null} onValueChange={(v) => setOffer(v ?? null)} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button key={q.l} type="button" aria-pressed={pay === q.v} onClick={() => setOffer(q.v)}
                className={clsx("h-9 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors", pay === q.v ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300")}>
                {q.l} <span className="font-normal opacity-70">{Math.round(q.v / 1000).toLocaleString("da-DK")} t.kr</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2.5 text-[13px] text-slate-600">
          Hele projektet regnes med denne pris.
          {diff != null && Math.abs(diff) >= a.value.mid * 0.01 && <> Den er <b className={clsx("font-semibold", diff > 0 ? "text-rose-700" : "text-emerald-700")}>{kr(Math.abs(diff))} {diff > 0 ? "over" : "under"}</b> den vurderede værdi.</>}
          {n?.walkAway != null && <> Jeres egne krav holder op til {kr(n.walkAway)}.</>}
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
        <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-500">{note} <span className="text-slate-400">· {source}</span></span>
      </dt>
      <dd className={clsx("shrink-0 text-[15px] font-medium", tone === "neg" ? "text-rose-700" : tone === "pos" ? "text-emerald-700" : "text-slate-900")}>{amount}</dd>
    </div>
  );
}
