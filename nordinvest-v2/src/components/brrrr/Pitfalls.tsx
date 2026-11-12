"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Check, CircleAlert, CircleDashed, TriangleAlert } from "lucide-react";
import { clsx } from "@/lib/clsx";
import { pitfalls, pitfallScore, type Pitfall, type PitfallStep } from "@/lib/brrrr/pitfalls";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import { Panel } from "./parts";

const ICON = { fejl: CircleAlert, advarsel: TriangleAlert, mangler: CircleDashed, ok: Check } as const;
const TONE = { fejl: "text-rose-600", advarsel: "text-amber-600", mangler: "text-slate-400", ok: "text-emerald-600" } as const;

/** The classic first-purchase mistakes, checked against this project. Open ones first; the fine ones fold away. */
export function Pitfalls({ p, d, go }: { p: Project; d: Derived; go: (s: PitfallStep) => void }) {
  const list = useMemo(() => pitfalls(p, d), [p, d]);
  const sc = pitfallScore(list);
  const [all, setAll] = useState(false);
  const open = list.filter((x) => x.status !== "ok");
  const fine = list.filter((x) => x.status === "ok");
  const Row = ({ x }: { x: Pitfall }) => {
    const I = ICON[x.status];
    return (
      <li className="flex items-start gap-3 py-3">
        <I size={17} strokeWidth={1.9} className={clsx("mt-0.5 shrink-0", TONE[x.status])} />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-slate-900">{x.title}</p>
          {x.text && <p className="mt-0.5 text-[14px] leading-relaxed text-slate-600">{x.text}</p>}
        </div>
        {x.status !== "ok" && x.step !== "brrrr" && (
          <button type="button" onClick={() => go(x.step)} className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-blue-700 hover:underline">Ret <ArrowRight size={13} /></button>
        )}
      </li>
    );
  };
  return (
    <Panel title="Fejltjek" action={<span className="text-[13px] text-slate-500">{sc.ok} af {sc.total} i orden</span>}>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <span className="bg-emerald-600" style={{ width: `${(sc.ok / sc.total) * 100}%` }} />
        <span className="bg-amber-500" style={{ width: `${(sc.advarsel / sc.total) * 100}%` }} />
        <span className="bg-rose-600" style={{ width: `${(sc.fejl / sc.total) * 100}%` }} />
      </div>
      <p className="mt-3 text-[14px] text-slate-600">
        {sc.fejl ? `${sc.fejl} ${sc.fejl === 1 ? "fejl koster" : "fejl koster"} penge, som analysen står nu.` : open.length ? "Ingen fejl, men analysen har åbne punkter." : "Analysen undgår de fejl, nye investorer oftest begår."}
      </p>
      {open.length > 0 && <ul className="mt-1 divide-y divide-slate-100">{open.map((x) => <Row key={x.id} x={x} />)}</ul>}
      {fine.length > 0 && (
        <div className="mt-2">
          <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="text-[13px] font-medium text-slate-500 hover:text-slate-900">{all ? "Skjul det, der er i orden" : `Vis de ${fine.length}, der er i orden`}</button>
          {all && <ul className="mt-1 divide-y divide-slate-100">{fine.map((x) => <Row key={x.id} x={x} />)}</ul>}
        </div>
      )}
    </Panel>
  );
}
