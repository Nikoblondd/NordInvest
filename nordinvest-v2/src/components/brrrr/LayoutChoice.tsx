"use client";

import { clsx } from "@/lib/clsx";
import { simplePlan } from "@/lib/brrrr/floorplan";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";

/**
 * Keep the layout and only renovate (the usual case), or change it. A two-way switch above the
 * plan; keeping it needs no drawing, so a stand-in plan is made from the area.
 */
export function LayoutChoice({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const keep = p.plan.keep === true;
  const change = p.plan.keep === false;

  const chooseKeep = () => {
    if (keep) return;
    if (d.planChanged && !window.confirm("I har tegnet ændringer i planen. Skal de slettes, så rummene beholdes som i dag?")) return;
    update((x) => ({
      ...x,
      plan: { ...x.plan, keep: true, after: null, before: x.plan.before?.rooms.length ? x.plan.before : simplePlan(d.area ?? x.listing.area ?? 80, x.listing.rooms) },
      selection: { ...x.selection, bearingRemoved: [], movedBath: false, movedKitchen: false },
    }));
  };
  const chooseChange = () => { if (!change) update((x) => ({ ...x, plan: { ...x.plan, keep: false } })); };

  const opt = (on: boolean, label: string, onClick: () => void) => (
    <button type="button" role="radio" aria-checked={on} onClick={onClick}
      style={on ? { background: "var(--g-active)", boxShadow: "var(--g-active-shadow)", color: "var(--g-icon-on)" } : undefined}
      className={clsx("h-10 flex-1 whitespace-nowrap rounded-full px-5 text-[14px] font-semibold transition-colors sm:flex-none", on ? "" : "text-slate-500 hover:text-slate-900")}>
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="radiogroup" aria-label="Planløsning" className="ni-pane flex w-full rounded-full p-1 sm:w-auto">
        {opt(keep, "Behold planløsningen", chooseKeep)}
        {opt(change, "Ændr planløsningen", chooseChange)}
      </div>
      <p className="text-[14px] text-slate-500">
        {keep ? "Rummene bliver, som de er." : change ? "Tegn rummene, som de er i dag. Ændringerne kommer hos arkitekten." : "Vælg, om rummene skal blive, som de er."}
      </p>
    </div>
  );
}
