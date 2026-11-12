"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Segmented } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import { project } from "@/lib/brrrr/finance";
import { appraisalFor } from "@/lib/brrrr/deal";
import { Panel, Source } from "./parts";
import { kr, signed } from "./fmt";

/* Friværdi made visible: a house that fills with what you own as the loan is paid down and the value grows. */

// House geometry (viewBox 0 0 240 224). Roof from the apex (120,18) to the eaves at y=100, walls down to y=206.
const APEX = 18, EAVE = 100, FLOOR = 206, L = 36, R = 204, OL = 18, OR = 222;
const BODY = (R - L) * (FLOOR - EAVE);
const ROOF = ((OR - OL) * (EAVE - APEX)) / 2;
/** The fill line (y) at which the filled part of the house has `share` of its area, so the picture is honest. */
function fillY(share: number) {
  const s = Math.min(1, Math.max(0, share));
  const area = s * (BODY + ROOF);
  if (area <= BODY) return FLOOR - area / (R - L);
  const emptyRoof = ROOF - (area - BODY);
  return APEX + (EAVE - APEX) * Math.sqrt(Math.max(0, emptyRoof) / ROOF);
}
const HOUSE = `M${120} ${APEX} L${OR} ${EAVE} L${R} ${EAVE} L${R} ${FLOOR} L${L} ${FLOOR} L${L} ${EAVE} L${OL} ${EAVE} Z`;

type Stage = { id: string; label: string; value: number; loan: number; note: string };

export function EquityHouse({ p, d }: { p: Project; d: Derived }) {
  const r = d.result, i = d.input;
  const ap = useMemo(() => appraisalFor(p, d), [p, d]);
  const stages = useMemo<Stage[]>(() => {
    if (!r || !i || !d.value) return [];
    const now = ap?.value.mid ?? d.value.asIs.mid;
    const a = p.assumptions;
    const rows = project({
      value: i.arv, rent: i.rent, monthlyCosts: d.monthlyCosts, vacancyPct: a.vacancyPct, loan: r.refi.loan, ratePct: a.refiRatePct, bidragPct: a.bidragPct,
      loanYears: a.loanYears, interestOnlyYears: a.interestOnlyYears, cashLeft: r.cashLeft, inflationPct: a.inflationPct, appreciationPct: a.appreciationPct, rentGrowthPct: a.rentGrowthPct,
    }, [2, 3, 5, 10, 20]);
    return [
      { id: "koeb", label: "Ved køb", value: now, loan: r.buy.loan, note: "Boligens vurderede værdi, som den står, minus købslånet." },
      { id: "omlagt", label: "Renoveret", value: i.arv, loan: r.refi.loan, note: "Værdien efter renovering minus det nye lån ved omlægningen." },
      ...rows.map((x) => ({ id: String(x.year), label: `${x.year} år`, value: x.value, loan: x.loan, note: `${x.year} år efter omlægningen, med ${a.appreciationPct.toLocaleString("da-DK")} % prisstigning om året og afdrag på lånet.` })),
    ];
  }, [r, i, d, ap, p]);
  const [at, setAt] = useState("koeb");
  if (!r || !i || !stages.length) return null;

  const s = stages.find((x) => x.id === at) ?? stages[0];
  const equity = s.value - s.loan;
  const share = s.value > 0 ? Math.max(0, equity) / s.value : 0;
  const y = fillY(share);
  const pctTxt = `${Math.round(share * 100)} %`;
  const first = stages[0];
  const walkIn = first.value - i.price;
  const gained = equity - (first.value - first.loan);

  return (
    <Panel title="Friværdi" action={<span className="text-[12px] text-slate-500">Værdi − lån = det, I ejer</span>}>
      {/* Walk-in equity: what you own the day you get the keys, only because you paid less than the home is worth. */}
      <div className="grid gap-4 border-b border-slate-100 pb-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-slate-600">Friværdi fra dag ét</p>
          <p className="mt-0.5 text-[30px] font-semibold leading-none tracking-[-0.02em] text-slate-900 tabular-nums">{signed(walkIn)}</p>
          <p className="mt-2 text-[13px] text-slate-600">
            {walkIn >= 0 ? "I køber under det, boligen er værd. Den forskel ejer I, så snart I får nøglerne." : "I betaler mere, end boligen er værd. Den forskel skal indhentes, før I ejer noget af værdien selv."}
          </p>
        </div>
        <dl className="grid grid-cols-[1fr_auto] content-start gap-x-4 gap-y-1.5 text-[14px] tabular-nums">
          <dt className="text-slate-600">Vurderet værdi</dt><dd className="text-right text-slate-900">{kr(first.value)}</dd>
          <dt className="text-slate-600">Jeres købspris</dt><dd className="text-right text-slate-900">−{kr(i.price)}</dd>
          <dt className="border-t border-slate-200 pt-1.5 font-semibold text-slate-900">Friværdi fra dag ét</dt><dd className="border-t border-slate-200 pt-1.5 text-right font-semibold text-slate-900">{signed(walkIn)}</dd>
          <dt className="pt-2 text-slate-500">Med udbetalingen på {kr(r.buy.cashNeeded)} ejer I i alt</dt><dd className="pt-2 text-right text-slate-500">{kr(first.value - first.loan)}</dd>
        </dl>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] font-medium text-slate-900">Sådan vokser jeres del af huset</p>
        <Segmented label="Tidspunkt" size="sm" value={at} onChange={setAt} options={stages.map((x) => ({ id: x.id, label: x.label }))} />
      </div>

      <div className="mt-4 grid items-center gap-6 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <svg viewBox="0 0 240 224" className="mx-auto w-full max-w-[260px]" role="img" aria-label={`${s.label}: I ejer ${pctTxt} af boligen, ${kr(Math.max(0, equity))}. Lånet er ${kr(s.loan)}.`}>
          <defs>
            <clipPath id="eq-house"><path d={HOUSE} /></clipPath>
            <pattern id="eq-debt" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="rgb(var(--slate-100))" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgb(var(--slate-300))" strokeWidth="1.2" />
            </pattern>
          </defs>
          {/* Chimney, behind the roof. */}
          <path d="M160 32 H176 V66 H160 Z" fill="rgb(var(--slate-100))" stroke="rgb(var(--slate-800))" strokeWidth="1.5" strokeLinejoin="round" />
          <g clipPath="url(#eq-house)">
            <rect x="0" y="0" width="240" height="224" fill="url(#eq-debt)" />
            <rect x="0" y={APEX} width="240" height={FLOOR - APEX} fill="rgb(var(--emerald-600))"
              style={{ transformBox: "view-box", transformOrigin: `0px ${FLOOR}px`, transform: `scaleY(${(FLOOR - y) / (FLOOR - APEX)})`, transition: "transform 700ms cubic-bezier(0.16,1,0.3,1)" }} />
            <line x1="0" x2="240" y1={y} y2={y} stroke="white" strokeWidth="2" style={{ transition: "all 700ms cubic-bezier(0.16,1,0.3,1)" }} opacity={share > 0 && share < 1 ? 1 : 0} />
          </g>
          {/* Door and windows: thin lines over the fill, so it reads as a house, not a chart. */}
          <g fill="none" stroke="rgb(var(--slate-800))" strokeOpacity="0.35" strokeWidth="1.2">
            <rect x="106" y="152" width="28" height="54" />
            <rect x="56" y="124" width="30" height="30" /><line x1="71" x2="71" y1="124" y2="154" /><line x1="56" x2="86" y1="139" y2="139" />
            <rect x="154" y="124" width="30" height="30" /><line x1="169" x2="169" y1="124" y2="154" /><line x1="154" x2="184" y1="139" y2="139" />
          </g>
          <path d={HOUSE} fill="none" stroke="rgb(var(--slate-800))" strokeWidth="1.5" strokeLinejoin="round" />
          <line x1="8" x2="232" y1={FLOOR} y2={FLOOR} stroke="rgb(var(--slate-800))" strokeWidth="1.5" strokeLinecap="round" />
          <text x="120" y="220" textAnchor="middle" className="fill-slate-500 text-[11px]">{pctTxt} ejet af jer</text>
        </svg>

        <div className="min-w-0">
          <dl className="space-y-3 text-[14px] tabular-nums">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="flex items-center gap-2 text-slate-700"><span className="h-3 w-3 rounded-sm bg-emerald-600" />Jeres friværdi</dt>
              <dd className="text-[20px] font-semibold text-slate-900">{kr(equity)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="flex items-center gap-2 text-slate-700"><span className="h-3 w-3 rounded-sm border border-slate-300 bg-[repeating-linear-gradient(45deg,rgb(var(--slate-300))_0_1px,rgb(var(--slate-100))_1px_5px)]" />Lån</dt>
              <dd className="text-slate-900">{kr(s.loan)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3">
              <dt className="text-slate-600">Boligens værdi</dt>
              <dd className="text-slate-900">{kr(s.value)}</dd>
            </div>
          </dl>
          <p className={clsx("mt-4 text-[13px]", s.id === "koeb" ? "text-slate-500" : "text-slate-700")}>
            {s.id === "koeb" ? s.note : <>{signed(gained)} mere friværdi end ved køb. {s.note}</>}
          </p>
        </div>
      </div>
      <Source text="Værdi ved køb fra vurderingen i trin 1, værdi efter renovering fra trin 3, lån fra jeres antagelser. Prisstigningen er en antagelse, ikke en prognose." />
    </Panel>
  );
}

/** What the renovation costs and what it adds to the value, side by side. Shown wherever the work is discussed. */
export function RehabValue({ p, d }: { p: Project; d: Derived }) {
  if (!d.value) return null;
  if (d.renovation <= 0) return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-[14px] text-slate-600 sm:p-5">
      <p className="font-semibold text-slate-900">Renovering og værdi</p>
      <p className="mt-1">Der er ikke valgt noget arbejde endnu. Vælg det i trin 3, så står det her, hvad renoveringen koster, og hvad boligen er værd bagefter.</p>
    </section>
  );
  const cost = d.renovation * (1 + p.assumptions.contingencyPct / 100);
  const before = d.value.asIs.mid * ((d.areaAfter ?? 1) / (d.area ?? 1));
  const after = d.value.after.mid;
  const lift = after - before;
  const per = cost > 0 ? lift / cost : 0;
  const r5 = (n: number) => Math.round(n / 5000) * 5000;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <p className="text-[14px] font-semibold text-slate-900">Renovering og værdi</p>
      <div className="mt-3 grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
        <Cell k="Værdi i dag" v={kr(r5(before))} />
        <Arrow />
        <Cell k="Renovering inkl. uforudset" v={`+${kr(r5(cost))}`} />
        <Arrow />
        <Cell k="Værdi efter renovering" v={kr(r5(after))} strong />
      </div>
      <p className="mt-3 text-[14px] text-slate-700">
        Renoveringen løfter værdien med <b className="font-semibold text-slate-900 tabular-nums">{signed(r5(lift))}</b>.{" "}
        {per >= 1 ? <>Hver krone, I bruger, giver ca. {per.toLocaleString("da-DK", { maximumFractionDigits: 1 })} kr i værdi.</> : <span className="text-rose-700">Den koster mere, end den lægger til værdien: hver krone giver ca. {Math.max(0, per).toLocaleString("da-DK", { maximumFractionDigits: 1 })} kr.</span>}
      </p>
    </section>
  );
}

const Cell = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className={clsx("rounded-lg px-3 py-2.5", strong ? "border border-slate-200 border-l-[3px] border-l-emerald-600 bg-white" : "bg-slate-50")}>
    <p className="text-[12px] text-slate-500">{k}</p>
    <p className={clsx("mt-0.5 tabular-nums text-slate-900", strong ? "text-[20px] font-semibold" : "text-[16px] font-semibold")}>{v}</p>
  </div>
);
const Arrow = () => <span className="hidden items-center justify-center text-slate-400 sm:flex"><ArrowRight size={16} strokeWidth={1.8} /></span>;
