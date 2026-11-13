"use client";

import { useMemo, useState } from "react";
import { Loader2, MessageSquareText, RotateCcw } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Advice, Project } from "@/lib/brrrr/project";
import type { PriceList } from "@/lib/brrrr/renovation";
import { adviceHash, renoAdvice, type ItemEcon } from "@/lib/brrrr/reno-advice";
import type { Update } from "./ProjectApp";
import { kr, signed } from "./fmt";

const r1 = (n: number) => Math.round(n / 1000) * 1000;
const VERDICT: Record<ItemEcon["verdict"], { text: (i: ItemEcon) => string; dot: string }> = {
  salg: { text: () => "Betaler sig", dot: "bg-emerald-600" },
  leje: { text: (i) => `Via lejen, ca. ${Math.round(i.payback ?? 0)} år`, dot: "bg-amber-500" },
  nej: { text: () => "Betaler sig ikke", dot: "bg-rose-500" },
};

/** What each piece of work costs and gives, the plan that pays, and (on request) a written assessment. */
export function RenoAdvisor({ p, d, update, prices }: { p: Project; d: Derived; update: Update; prices: PriceList }) {
  const a = useMemo(() => renoAdvice(p, prices), [p, prices]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  if (!a || !d.value) return null;
  const hash = adviceHash(a);
  const w = p.advice && "why" in p.advice ? p.advice : null;
  const stale = !!w && w.hash !== hash;
  const chosen = a.items.filter((i) => i.chosen);
  const offer = a.items.filter((i) => !i.chosen && i.verdict !== "nej");
  const rest = a.items.filter((i) => !i.chosen && i.verdict === "nej");
  const bestDiffers = !!a.best && (a.best.keys.length !== chosen.length || a.best.keys.some((k) => !chosen.find((c) => c.key === k)));

  const ask = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projekter/${p.id}/raad`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ selection: d.selection }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; advice?: Advice; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.advice) return setErr(j?.error ?? "Der kom ikke noget svar. Prøv igen om lidt.");
    update((x) => ({ ...x, advice: j.advice! }));
  };

  const row = (i: ItemEcon) => (
    <tr key={i.key} className="border-t border-slate-100 align-top">
      <td className="py-2.5 pr-3">
        <div className="font-medium text-slate-900">{i.label}</div>
        {w?.why[i.key] && <div className="mt-0.5 max-w-md text-[13px] leading-snug text-slate-600">{w.why[i.key]}</div>}
      </td>
      <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{kr(r1(i.cost))}</td>
      <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{signed(r1(i.value))}</td>
      <td className="hidden py-2.5 pr-3 text-right tabular-nums text-slate-700 sm:table-cell">{i.rent ? `+${i.rent.toLocaleString("da-DK")} kr` : "–"}</td>
      <td className="py-2.5 text-[13px] text-slate-700"><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className={clsx("h-2 w-2 shrink-0 rounded-full", VERDICT[i.verdict].dot)} />{VERDICT[i.verdict].text(i)}</span></td>
    </tr>
  );
  const head = (t: string) => (
    <thead><tr className="text-left text-[12px] text-slate-500">
      <th className="pb-1.5 pr-3 font-medium">{t}</th><th className="pb-1.5 pr-3 text-right font-medium">Koster</th><th className="pb-1.5 pr-3 text-right font-medium">Salgspris</th>
      <th className="hidden pb-1.5 pr-3 text-right font-medium sm:table-cell">Leje/md.</th><th className="pb-1.5 font-medium">Vurdering</th>
    </tr></thead>
  );

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h2 className="text-[16px] font-semibold text-slate-900">Renoveringsrådgiver</h2>
          <p className="mt-1 text-[15px] leading-snug text-slate-800">{w && !stale ? w.take : a.headline}</p>
        </div>
        {(!w || stale) && (
          <button type="button" onClick={ask} disabled={busy} className={clsx(btn.secondary, "shrink-0")}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : w ? <RotateCcw size={15} /> : <MessageSquareText size={15} />}
            {busy ? "Vurderer…" : w ? "Opdatér vurderingen" : "Få en skriftlig vurdering"}
          </button>
        )}
      </div>
      {err && <p className="mt-2 text-[13px] text-rose-700">{err}</p>}
      {w?.warning && !stale && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950">{w.warning}</p>}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[460px] text-[14px]">
          {head(chosen.length ? "Jeres plan" : "Arbejde")}
          <tbody>
            {chosen.map(row)}
            {!chosen.length && <tr><td colSpan={5} className="border-t border-slate-100 py-2.5 text-slate-500">Intet arbejde valgt endnu. Beskriv det ovenfor, eller vælg det på tegningen.</td></tr>}
          </tbody>
          {offer.length > 0 && <>{head("Kan med fordel lægges til")}<tbody>{offer.map(row)}</tbody></>}
          {more && rest.length > 0 && <>{head("Andet arbejde")}<tbody>{rest.map(row)}</tbody></>}
        </table>
      </div>
      {rest.length > 0 && <button type="button" onClick={() => setMore((x) => !x)} className="mt-1 text-[13px] font-medium text-blue-700 hover:underline">{more ? "Skjul andet arbejde" : `Vis ${rest.length} andre arbejder, der ikke betaler sig`}</button>}

      <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-3 text-[14px] sm:grid-cols-2">
        <div><dt className="text-slate-500">Jeres plan</dt><dd className="mt-0.5 tabular-nums text-slate-900">Koster {kr(r1(a.plan.cost))}, salgsprisen {signed(r1(a.plan.value))}</dd></div>
        {a.best && bestDiffers && <div><dt className="text-slate-500">Kun det, der betaler sig</dt><dd className="mt-0.5 tabular-nums text-slate-900">Koster {kr(r1(a.best.cost))}, salgsprisen {signed(r1(a.best.value))}</dd>
          <button type="button" onClick={() => update((x) => ({ ...x, selection: a.best!.selection }))} className="mt-1 text-[13px] font-medium text-blue-700 hover:underline">Brug kun det, der betaler sig</button></div>}
      </dl>

      {a.layout.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-[14px] font-semibold text-slate-900">Ombygninger, der betaler sig</h3>
          <ul className="mt-1.5 space-y-1.5 text-[14px] text-slate-700">
            {a.layout.map((l) => <li key={l.id}><span className="font-medium text-slate-900">{l.title}</span>: koster {kr(r1(l.cost))}, salgsprisen {signed(r1(l.value))}. Tegn den i tegningen herunder.</li>)}
          </ul>
        </div>
      )}

      {w && !stale && w.ideas.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-[14px] font-semibold text-slate-900">Andre måder at skabe værdi</h3>
          <ul className="mt-1.5 space-y-1.5 text-[14px] text-slate-700">
            {w.ideas.map((x) => <li key={x.title}><span className="font-medium text-slate-900">{x.title}.</span> {x.why}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
