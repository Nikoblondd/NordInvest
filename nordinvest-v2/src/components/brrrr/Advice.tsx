"use client";

/*
 * "Hvad giver værdi?": ask the architect, on demand, what would make this home
 * worth more. The ideas and their numbers are computed (lib/brrrr/proposal); the
 * words come from an AI model, or from the computed text if no model answers.
 * Nothing is drawn for you: you draw what makes sense in the plan below.
 */
import { useMemo, useState } from "react";
import { ArrowDown, Loader2, MessageSquareText, RotateCcw } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { proposalHash } from "@/lib/brrrr/proposal";
import type { Advice, Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";

const kr = (n: number) => `${(Math.round(n / 1000) * 1000).toLocaleString("da-DK")} kr`;

export function AdviceCard({ p, update, onDraw }: { p: Project; update: Update; onDraw: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const hash = useMemo(() => proposalHash(p), [p]);
  const a = p.advice ?? null;
  const stale = !!a && a.hash !== hash;

  const ask = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projekter/${p.id}/raad`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ before: p.plan.before }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; advice?: Advice; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.advice) return setErr(j?.error ?? "Der kom ikke noget svar. Prøv igen om lidt.");
    update((x) => ({ ...x, advice: { ...j.advice!, hash } }));
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-xl">
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-slate-900">Hvad giver værdi i boligen?</h2>
          <p className="mt-1 text-[14px] text-slate-500">Arkitekten ser på jeres plantegning og peger på de ændringer, der betaler sig. I tegner dem selv i planen herunder.</p>
        </div>
        {(!a || stale) && (
          <button type="button" onClick={ask} disabled={busy} className={clsx(btn.primary, "shrink-0 shadow-btn ring-1 ring-inset ring-white/10")}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : a ? <RotateCcw size={16} /> : <MessageSquareText size={16} />}
            {busy ? "Arkitekten kigger…" : a ? "Spørg igen" : "Spørg arkitekten"}
          </button>
        )}
      </div>
      {stale && !busy && <p className="mt-2 text-[13px] text-amber-800">I har ændret plantegningen, siden I spurgte.</p>}
      {err && <p className="mt-3 text-[14px] text-rose-700">{err}</p>}

      {busy && !a && (
        <div className="mt-5 space-y-3" aria-hidden>
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}
        </div>
      )}

      {a && (
        <div className={clsx("mt-5", (stale || busy) && "opacity-60")}>
          <p className="text-[16px] leading-relaxed text-slate-800">{a.take}</p>
          {a.items.length > 0 && (
            <ol className="mt-4 divide-y divide-slate-100 border-y border-slate-100">
              {a.items.map((it, i) => (
                <li key={it.id} className="ni-rise flex gap-3 py-4 sm:gap-4" style={{ ["--i" as string]: i }}>
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[13px] font-semibold tabular-nums text-white">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="text-[15px] font-semibold text-slate-900">{it.title}</p>
                      <p className="figure text-[18px] text-emerald-600">+{kr(it.net)}</p>
                    </div>
                    <p className="mt-1 text-[14px] leading-relaxed text-slate-600">{it.how}</p>
                    <p className="mt-1.5 text-[13px] tabular-nums text-slate-500">Koster ca. {kr(it.cost)} · boligen bliver ca. {kr(it.value)} mere værd</p>
                    {it.note && <p className="mt-1 text-[13px] text-amber-800">{it.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {a.extra.length > 0 && <ul className="mt-4 space-y-1.5">{a.extra.map((x) => <li key={x} className="text-[14px] text-slate-600">{x}</li>)}</ul>}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] text-slate-400">Pris og værdi er regnet med jeres prisliste og handler i området. Beløbet til højre er det, der er tilbage, når ændringen er betalt.{a.source ? "" : " Teksten er lavet uden AI."}</p>
            {a.items.length > 0 && <button type="button" onClick={onDraw} className={btn.secondary}><ArrowDown size={15} /> Tegn det i planen</button>}
          </div>
        </div>
      )}
    </section>
  );
}
