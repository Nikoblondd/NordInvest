"use client";

import { useState } from "react";
import { Check, PenLine } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import { applyParsed, parseWork, type Parsed } from "@/lib/brrrr/describe";
import { normalizeSelection } from "@/lib/brrrr/renovation";
import { EMPTY_PLAN } from "@/lib/brrrr/floorplan";
import type { Update } from "./ProjectApp";
import { kr } from "./fmt";

/** Write the plan in plain Danish; it is ticked on the drawing below. No AI: keyword rules, shown back. */
export function DescribeWork({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const [text, setText] = useState(p.renoText ?? "");
  const [res, setRes] = useState<(Parsed & { before: number | null }) | null>(null);
  const after = p.plan.after ?? p.plan.before ?? EMPTY_PLAN;

  const run = () => {
    const parsed = parseWork(text, after);
    setRes({ ...parsed, before: d.value?.after.mid ?? null });
    update((x) => ({ ...x, renoText: text, selection: applyParsed(normalizeSelection(x.selection, x.plan.before ?? EMPTY_PLAN, x.plan.after ?? x.plan.before ?? EMPTY_PLAN), parsed) }));
  };
  const lift = res && res.before != null && d.value ? d.value.after.mid - res.before : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <label htmlFor="reno-text" className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><PenLine size={15} strokeWidth={1.8} className="text-slate-500" />Beskriv jeres renovering</label>
      <textarea id="reno-text" value={text} onChange={(e) => setText(e.target.value)} rows={3}
        placeholder="Fx: Nyt køkken, nyt bad, male alle vægge og slibe gulvene."
        className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={run} disabled={!text.trim() || !after.rooms.length} className={btn.primary}>Læg ind i budgettet</button>
        {!after.rooms.length && <span className="text-[13px] text-slate-500">Tegn plantegningen først, så arbejdet kan lægges på rummene.</span>}
      </div>
      {res && (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-[14px]">
          {res.understood.length ? (
            <div className="flex flex-wrap gap-1.5">
              {res.understood.map((u) => <span key={u} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[13px] text-slate-800"><Check size={13} className="text-emerald-600" />{u}</span>)}
            </div>
          ) : <p className="text-slate-600">Vi fandt ikke noget arbejde i teksten. Skriv fx &quot;nyt køkken&quot;, &quot;male&quot;, &quot;nye gulve&quot; eller &quot;nyt bad&quot;.</p>}
          {lift != null && res.understood.length > 0 && <p className={clsx("text-slate-700")}>Værdien efter renovering er nu {kr(Math.round((d.value?.after.mid ?? 0) / 5000) * 5000)}{lift !== 0 && <> ({lift > 0 ? "+" : "−"}{kr(Math.abs(Math.round(lift / 5000) * 5000))})</>}. Det er sat ind på tegningen herunder, hvor I kan rette det rum for rum.</p>}
          {res.notes.map((n) => <p key={n} className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950">{n}</p>)}
        </div>
      )}
    </section>
  );
}
