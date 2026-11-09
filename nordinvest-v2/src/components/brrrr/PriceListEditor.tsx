"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { clsx } from "@/lib/clsx";
import { DEFAULT_PRICES, UNIT_LABEL, type PriceItem } from "@/lib/brrrr/renovation";
import { date } from "./fmt";

const GROUP: Record<PriceItem["group"], string> = { rum: "Pr. rum", bolig: "Hele boligen", planløsning: "Vægge og planløsning", tillæg: "Tillæg" };

export function PriceListEditor({ initial, updatedBy, updatedAt }: { initial: Record<string, number>; updatedBy: string | null; updatedAt: string | null }) {
  const [o, setO] = useState<Record<string, number>>(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setState("saving");
    const t = setTimeout(async () => {
      const r = await fetch("/api/prisliste", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ overrides: o }) }).catch(() => null);
      setState(r?.ok ? "saved" : "error");
    }, 700);
    return () => clearTimeout(t);
  }, [o]);

  const groups = (Object.keys(GROUP) as PriceItem["group"][]).map((g) => ({ g, items: DEFAULT_PRICES.filter((p) => p.group === g) }));

  return (
    <div className="mx-auto max-w-[880px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <PageHeader title="Prisliste" sub="Jeres priser inkl. moms og arbejdsløn. De bruges i alle projekter. Erstat standardpriserne med jeres tømrers, så budgettet passer." actions={
        <span className="text-[13px] text-slate-500">{state === "saving" ? <span className="inline-flex items-center gap-1"><Loader2 size={13} className="animate-spin" /> Gemmer</span> : state === "saved" ? <span className="inline-flex items-center gap-1 text-emerald-700"><Check size={13} /> Gemt</span> : state === "error" ? <span className="text-rose-700">Ikke gemt</span> : updatedBy && updatedAt ? `Sidst rettet af ${updatedBy.split(" ")[0]}, ${date(updatedAt)}` : "Standardpriser"}</span>
      } />
      <div className="mt-6 space-y-4">
        {groups.map(({ g, items }) => (
          <section key={g} className="rounded-2xl border border-slate-200 bg-white card-highlight">
            <h2 className="border-b border-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-900 sm:px-5">{GROUP[g]}</h2>
            <ul className="divide-y divide-slate-100">
              {items.map((it) => {
                const own = o[it.key] != null;
                return (
                  <li key={it.key} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900">{it.label}</p>
                      <p className="text-[12px] text-slate-500">{own ? `Jeres pris · standard ${it.price.toLocaleString("da-DK")} ${UNIT_LABEL[it.unit]}` : "NordInvest-skøn 2026"}{it.note ? ` · ${it.note}` : ""}</p>
                    </div>
                    <div className={clsx("flex h-10 items-center rounded-lg border bg-white focus-within:ring-2 focus-within:ring-blue-100", own ? "border-blue-400" : "border-slate-300")}>
                      <input aria-label={`Pris for ${it.label}`} type="number" min={0} step={it.unit === "fast" || it.unit === "stk" ? 500 : 10} value={o[it.key] ?? it.price}
                        onChange={(e) => { const n = Number(e.target.value); setO((x) => (Number.isFinite(n) && n !== it.price ? { ...x, [it.key]: n } : Object.fromEntries(Object.entries(x).filter(([k]) => k !== it.key)))); }}
                        className="h-full w-28 rounded-lg bg-transparent px-3 text-right text-[15px] tabular-nums outline-none" />
                      <span className="pr-3 text-[12px] text-slate-500">{UNIT_LABEL[it.unit]}</span>
                    </div>
                    <button type="button" aria-label="Tilbage til standard" disabled={!own} onClick={() => setO((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== it.key)))} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:invisible"><RotateCcw size={15} /></button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
