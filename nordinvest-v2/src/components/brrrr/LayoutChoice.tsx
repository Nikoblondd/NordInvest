"use client";

import { Check } from "lucide-react";
import { clsx } from "@/lib/clsx";
import { simplePlan } from "@/lib/brrrr/floorplan";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";

/**
 * The main choice under the floor plan: keep the layout and only renovate (the usual case, and the cheap one),
 * or change the layout. Keeping it needs no drawing; without a drawn plan a stand-in plan is made from the area.
 */
export function LayoutChoice({ p, d, update, next }: { p: Project; d: Derived; update: Update; next?: () => void }) {
  const keep = p.plan.keep === true;
  const drawn = (p.plan.before?.rooms.length ?? 0) > 0;

  const chooseKeep = () => {
    if (d.planChanged && !window.confirm("I har tegnet ændringer i planen. Skal de slettes, så rummene beholdes som i dag?")) return;
    update((x) => ({
      ...x,
      plan: { ...x.plan, keep: true, after: null, before: x.plan.before?.rooms.length ? x.plan.before : simplePlan(d.area ?? x.listing.area ?? 80, x.listing.rooms) },
      selection: { ...x.selection, bearingRemoved: [], movedBath: false, movedKitchen: false },
    }));
    next?.();
  };
  const chooseChange = () => {
    update((x) => ({ ...x, plan: { ...x.plan, keep: false } }));
    // Changing the layout starts from today's drawing: go on only when it exists.
    if (drawn) next?.();
  };

  return (
    <section aria-label="Planløsning" className="grid gap-3 md:grid-cols-2">
      <button type="button" onClick={chooseKeep} aria-pressed={keep}
        className={clsx("group relative flex min-h-[112px] flex-col items-start gap-2 rounded-2xl border-2 p-5 text-left transition-colors active:translate-y-px",
          keep ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:border-slate-300")}>
        <span className="flex items-center gap-2.5 text-[17px] font-semibold text-slate-900">
          <span className={clsx("flex h-6 w-6 items-center justify-center rounded-full border", keep ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white")}>{keep && <Check size={14} />}</span>
          Behold planløsningen
        </span>
        <span className="max-w-xl text-[15px] leading-snug text-slate-700">Rummene bliver, som de er. I vælger kun, hvad der skal renoveres.</span>

      </button>
      <button type="button" onClick={chooseChange} aria-pressed={!keep && p.plan.keep === false}
        className={clsx("flex min-h-[112px] flex-col items-start gap-2 rounded-2xl border p-5 text-left transition-colors active:translate-y-px",
          p.plan.keep === false ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white hover:border-slate-300")}>
        <span className="flex items-center gap-2.5 text-[17px] font-semibold text-slate-900">
          <span className={clsx("flex h-6 w-6 items-center justify-center rounded-full border", p.plan.keep === false ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white")}>{p.plan.keep === false && <Check size={14} />}</span>
          Ændr planløsningen
        </span>
        <span className="text-[14px] leading-snug text-slate-600">Flyt vægge, del rum eller byg til. Planen tegnes ind, så ændringerne kan prissættes.</span>
        {!drawn && p.plan.keep === false && <span className="text-[13px] text-slate-500">Tegn først rummene, som de er i dag.</span>}
      </button>
    </section>
  );
}
