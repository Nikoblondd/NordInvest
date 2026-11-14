"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { negotiationFor } from "@/lib/brrrr/deal";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Panel, Source } from "./parts";
import { kr } from "./fmt";

/** First bid, target and walk-away price, with the arguments for a lower price. Computed, no AI. */
export function Negotiation({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const n = useMemo(() => negotiationFor(p, d), [p, d]);
  const [copied, setCopied] = useState(false);
  const used = p.assumptions.offerPrice && p.assumptions.offerPrice > 0 ? p.assumptions.offerPrice : p.listing.price ?? 0;
  if (!n) return null;
  const copy = async () => {
    const txt = [`Bud: ${kr(n.bid)}`, ...n.args.map((a) => `- ${a.text}`)].join("\n");
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* clipboard blocked */ }
  };
  return (
    <Panel fold title="Forhandling" action={n.args.length > 0 ? <button type="button" onClick={copy} className={btn.ghost}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Kopieret" : "Kopiér til mægleren"}</button> : undefined}>
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-slate-900/5">
        <div className="bg-white p-3 sm:p-4"><dt className="text-[13px] text-slate-500">Første bud</dt><dd className="figure mt-1 text-[20px] text-slate-900 sm:text-[24px]">{kr(n.bid)}</dd><dd className="text-[12px] text-slate-500">{Math.round(n.bidPct).toLocaleString("da-DK")} % under udbudsprisen</dd></div>
        <div className="bg-white p-3 sm:p-4"><dt className="text-[13px] text-slate-500">Mål</dt><dd className="figure mt-1 text-[20px] text-slate-900 sm:text-[24px]">{kr(n.target)}</dd><dd className="text-[12px] text-slate-500">Vurderet værdi og jeres afkastkrav</dd></div>
        <div className="bg-white p-3 sm:p-4"><dt className="text-[13px] text-slate-500">Smertegrænse</dt><dd className="figure mt-1 text-[20px] text-slate-900 sm:text-[24px]">{n.walkAway != null ? kr(n.walkAway) : "Ingen pris"}</dd><dd className="text-[12px] text-slate-500">{n.walkAway != null ? "Over denne pris er kravene ikke opfyldt" : "Jeres krav holder ikke ved en realistisk pris"}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {([["Brug første bud", n.bid], ["Brug målet", n.target]] as const).map(([l, v]) => (
          <button key={l} type="button" aria-pressed={used === v} onClick={() => update((x) => ({ ...x, assumptions: { ...x.assumptions, offerPrice: v } }))}
            className={clsx(btn.secondary, "min-h-[36px] px-3 text-[13px]", used === v && "ring-2 ring-blue-600")}>{l}</button>
        ))}
        <span className="text-[13px] text-slate-500">Beregningen bruger nu {kr(used)}.</span>
      </div>
      {n.bidPct > 15 && <p className="mt-3 text-[13px] text-amber-800">Et bud så langt under udbudsprisen bliver ofte afvist i første omgang. Send begrundelsen med.</p>}
      {n.args.length > 0 ? (
        <ol className="mt-4 space-y-3">
          {n.args.map((a, i) => (
            <li key={a.id} className="flex gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[12px] font-semibold text-white">{i + 1}</span>
              <div className="min-w-0"><p className="text-[14px] font-semibold text-slate-900">{a.title}</p><p className="text-[14px] leading-relaxed text-slate-600">{a.text}</p></div>
            </li>
          ))}
        </ol>
      ) : <p className="mt-4 text-[14px] text-slate-600">Vi fandt ingen konkrete argumenter for en lavere pris. Uploader I tilstandsrapporten, kommer skaderne med her.</p>}
      <Source text="Handler i området, tilstandsrapporten, foreningens papirer og Boligsiden." />
    </Panel>
  );
}
