"use client";

import { AppraisalPanel } from "./Appraisal";
import { PropertyProfile } from "./PropertyProfile";
import { useState } from "react";
import { ArrowRight, ChevronDown, ExternalLink, Info, Loader2, RefreshCw } from "lucide-react";
import { Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { CONDITION_LABEL, type Condition } from "@/lib/brrrr/renovation";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { date, kr, m2, pct, range } from "./fmt";
import { Panel, Source, Missing, Group } from "./parts";

const TYPE_LABEL: Record<string, string> = { lejlighed: "Ejerlejlighed", hus: "Villa/hus", raekkehus: "Rækkehus", fritidshus: "Fritidshus", andet: "Anden type" };

/** Measured, not promised: the model valued 984 sold homes it had never seen (docs/valuation-backtest.md, Nov 2026). */
const ACCURACY: Record<string, string> = {
  lejlighed: "Testet mod faktiske salg: for ejerlejligheder ligger værdien typisk 10 % fra den pris, boligen blev solgt for (377 testede salg).",
  raekkehus: "Testet mod faktiske salg: for rækkehuse ligger værdien typisk 8 % fra salgsprisen (52 testede salg, så tallet er usikkert).",
  hus: "Testet mod faktiske salg: for huse ligger værdien typisk 24 % fra salgsprisen (510 testede salg). Grund, stand og tilbygninger kendes ikke, så brug intervallet og ikke midten.",
  andet: "Modellen er testet mod 984 faktiske salg. I 8 ud af 10 tilfælde lå salgsprisen inden for intervallet.",
};

export function StepValue({ p, d, update, refresh, refreshing, next }: { p: Project; d: Derived; update: Update; refresh: () => void; refreshing: boolean; next: () => void }) {
  const L = p.listing;
  const b = p.bbr;
  const v = p.valuation;
  const [showComps, setShowComps] = useState(false);
  const [showMethod, setShowMethod] = useState(false);

  const facts: { k: string; v: string; s: string }[] = [
    { k: "Udbudspris", v: kr(L.price), s: "Salgsopstillingen" },
    { k: "Boligareal", v: m2(d.area), s: d.areaSource },
    { k: "Boligtype", v: TYPE_LABEL[L.type] ?? L.type, s: "Boligsiden" },
    { k: "Værelser", v: L.rooms ? String(L.rooms) : "Mangler", s: "Salgsopstillingen" },
    { k: "Byggeår", v: String(b?.yearBuilt ?? L.yearBuilt ?? "Mangler"), s: b?.yearBuilt ? "BBR" : L.yearBuilt ? "Salgsopstillingen" : "–" },
    { k: "Boliger i ejendommen", v: b?.unitsInProperty != null ? String(b.unitsInProperty) : "Mangler", s: b?.unitsInProperty != null ? "BBR" : "–" },
    { k: "Ejerudgift", v: L.monthlyExpense ? `${kr(L.monthlyExpense)}/md.` : "Mangler", s: "Salgsopstillingen" },
    { k: "Energimærke", v: L.energyLabel?.toUpperCase() ?? "Mangler", s: "Salgsopstillingen" },
    { k: "Offentlig ejendomsværdi", v: b?.publicValue ? kr(b.publicValue) : "Mangler", s: b?.publicValue ? "Vurderingsstyrelsen" : "–" },
    { k: "Opvarmning", v: b?.heating ?? "Mangler", s: b?.heating ? "BBR" : "–" },
    { k: "Dage til salg", v: L.daysOnMarket != null ? String(L.daysOnMarket) : "Mangler", s: "Boligsiden" },
    { k: "Tidligere handler", v: L.priorSales.length ? L.priorSales.map((s) => `${s.date.slice(0, 4)}: ${kr(s.price)}`).join(" · ") : "Ingen fundet", s: "Tinglyste handler via Boligsiden" },
  ];

  const ok = v?.status === "ok" ? v : null;
  const pricePos = ok && L.price ? Math.max(0, Math.min(100, ((L.price - ok.value.low) / (ok.value.high - ok.value.low)) * 100)) : null;
  const vsMid = ok && L.price ? ((L.price - ok.value.mid) / ok.value.mid) * 100 : null;

  return (
    <div className="max-w-[880px] space-y-7">
        {L.images.length > 0 && (
          <div className="grid grid-cols-3 gap-2 overflow-hidden rounded-2xl sm:grid-cols-4">
            {L.images.slice(0, 4).map((src, i) => (
              <img key={src} src={src} alt={i === 0 ? `Foto af ${L.address}` : ""} className={clsx("aspect-[4/3] w-full rounded-xl object-cover", i === 3 && "hidden sm:block")} loading="lazy" />
            ))}
          </div>
        )}

    <AppraisalPanel p={p} d={d} update={update} />

      <Group title="Bag vurderingen">
        <Panel fold title="Stand lige nu" meta={CONDITION_LABEL[p.condition]}>
          <p className="text-[14px] text-slate-600">Standen afgør, hvor i områdets priser boligen ligger i dag, og hvor meget en renovering kan hæve værdien.</p>
          <div className="mt-3 overflow-x-auto">
            <Segmented label="Stand" value={p.condition} onChange={(c: Condition) => update((x) => ({ ...x, condition: c }))}
              options={(Object.keys(CONDITION_LABEL) as Condition[]).map((c) => ({ id: c, label: CONDITION_LABEL[c] }))} />
          </div>
          {d.value && (
            <p className="mt-3 text-[14px] text-slate-700">Som den står: <b className="tabular-nums">{range(d.value.asIs.low, d.value.asIs.high)}</b>. Fuldt renoveret i området: <b className="tabular-nums">{range(d.value.full.low, d.value.full.high)}</b>.</p>
          )}
        </Panel>
        <Panel fold title="Sådan er værdien beregnet" meta={ok ? (ok.nUsed > 0 ? `${ok.nUsed} handler` : "Gennemsnit i området") : "Mangler"} action={
          <button type="button" onClick={refresh} disabled={refreshing} className={btn.ghost}>{refreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Hent igen</button>
        }>
          {!v && <Missing text="Markedsværdien er ikke hentet. Tryk &apos;Hent igen&apos;." />}
          {v?.status === "insufficient" && (
            <div>
              <p className="text-[16px] font-semibold text-slate-900">Ingen ærlig markedsværdi</p>
              <p className="mt-1 text-[14px] text-slate-600">Der er for få sammenlignelige handler ({v.nFound} inden for {v.radiusKm} km og {v.yearsBack} år) til at sætte en pålidelig værdi.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-slate-600">{v.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
          {ok && (
            <div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-slate-500">Markedsværdi (80 % sandsynlighed)</p>
                  <p className="text-[26px] font-semibold tabular-nums tracking-[-0.02em] text-slate-900">{range(ok.value.low, ok.value.high)}</p>
                  <p className="text-[14px] text-slate-600">Midten: <b className="tabular-nums">{kr(ok.value.mid)}</b> · {Math.round(ok.ppm.low).toLocaleString("da-DK")}–{Math.round(ok.ppm.high).toLocaleString("da-DK")} kr/m²</p>
                </div>
                <Confidence c={ok.confidence} />
              </div>

              <div className="relative mt-5 h-2.5 rounded-full bg-gradient-to-r from-slate-200 via-blue-200 to-slate-200">
                <span className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-blue-700" style={{ left: "50%" }} aria-hidden />
                {pricePos != null && (
                  <span className="absolute -top-1 flex -translate-x-1/2 flex-col items-center" style={{ left: `${pricePos}%` }}>
                    <span className="h-4.5 h-[18px] w-[18px] rounded-full border-2 border-white bg-slate-900 shadow" aria-hidden />
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-slate-500"><span>{kr(ok.value.low)}</span><span>{kr(ok.value.high)}</span></div>
              {vsMid != null && (
                <p className="mt-3 text-[14px] text-slate-700">
                  <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-slate-900 align-middle" aria-hidden />
                  Udbudsprisen er <b>{pct(Math.abs(vsMid), 0)} {vsMid >= 0 ? "over" : "under"}</b> midten af markedsværdien.
                  {pricePos != null && (pricePos >= 100 ? " Den ligger over hele intervallet." : pricePos <= 0 ? " Den ligger under hele intervallet. Find ud af hvorfor." : "")}
                </p>
              )}

              <ul className="mt-4 space-y-1.5 text-[14px] text-slate-600">
                {ok.nUsed > 0 && <li className="flex gap-2"><Info size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-slate-400" />{ACCURACY[p.listing.type] ?? ACCURACY.andet}</li>}
                {ok.reasons.map((r) => <li key={r} className="flex gap-2"><Info size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-slate-400" />{r}</li>)}
                {ok.anchor && <li className="flex gap-2"><Info size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-slate-400" />Boligens eget salg {date(ok.anchor.date)} for {kr(ok.anchor.price)} er fremskrevet med prisindekset til {kr(ok.anchor.estimate)} og vejer som {ok.anchor.weightAsSales.toFixed(1).replace(".", ",")} handler.</li>}
              </ul>

              <div className="mt-4 flex flex-wrap gap-2">
                {ok.nUsed > 0 && <button type="button" onClick={() => setShowComps((x) => !x)} className={btn.secondary} aria-expanded={showComps}>
                  {ok.nUsed} sammenlignelige handler <ChevronDown size={15} className={clsx("transition-transform", showComps && "rotate-180")} />
                </button>}
                <button type="button" onClick={() => setShowMethod((x) => !x)} className={btn.ghost} aria-expanded={showMethod}>Sådan er det regnet</button>
              </div>

              {showMethod && (
                <ol className="mt-3 list-decimal space-y-1 rounded-xl bg-slate-50 p-4 pl-8 text-[13px] leading-relaxed text-slate-700">
                  {ok.method.map((m) => <li key={m}>{m}</li>)}
                  {ok.excludedOutliers > 0 && <li>{ok.excludedOutliers} handler afveg så meget fra resten, at de er sorteret fra.</li>}
                </ol>
              )}
              {showComps && (
                <div className="-mx-4 mt-3 overflow-x-auto sm:mx-0">
                  <table className="w-full min-w-[640px] text-left text-[13px]">
                    <thead className="text-[12px] text-slate-500">
                      <tr className="border-b border-slate-200"><th className="py-2 pl-4 pr-2 font-medium sm:pl-0">Adresse</th><th className="px-2 font-medium">Handel</th><th className="px-2 text-right font-medium">Pris</th><th className="px-2 text-right font-medium">m²</th><th className="px-2 text-right font-medium">kr/m² justeret</th><th className="px-2 text-right font-medium">Afstand</th><th className="pr-4 text-right font-medium sm:pr-0">Vægt</th></tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {ok.comps.slice().sort((a, b) => b.weight - a.weight).map((c) => (
                        <tr key={c.id} className="border-b border-slate-100">
                          <td className="max-w-[220px] truncate py-2 pl-4 pr-2 sm:pl-0">{c.url ? <a href={c.url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{c.address}</a> : c.address}</td>
                          <td className="px-2 text-slate-600">{date(c.date)}</td>
                          <td className="px-2 text-right">{kr(c.price)}</td>
                          <td className="px-2 text-right">{c.area}{c.areaSource === "bolig" && <span title="Arealet er boligens nuværende, ikke fra handlen" className="text-slate-400">*</span>}</td>
                          <td className="px-2 text-right" title={`Rå: ${Math.round(c.rawPpm).toLocaleString("da-DK")} kr/m²`}>{Math.round(c.adjPpm).toLocaleString("da-DK")}</td>
                          <td className="px-2 text-right text-slate-600">{c.distanceKm != null ? `${c.distanceKm.toFixed(1).replace(".", ",")} km` : "–"}</td>
                          <td className="pr-4 text-right text-slate-600 sm:pr-0">{Math.round(c.weight * 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 px-4 text-[12px] text-slate-500 sm:px-0">Prisen pr. m² er justeret til i dag med {ok.indexLabel ?? "intet prisindeks (mangler)"} og for forskel i størrelse. * = arealet er boligens nuværende, ikke fra handlen.</p>
                </div>
              )}
            </div>
          )}
          {v && <Source text={`${v.sources.join(" og ")} · postnumre ${v.zips.join(", ")} · hentet ${date(v.fetchedAt)}`} />}
        </Panel>

        <PropertyProfile p={p} d={d} update={update} />
        <Panel fold title="Fakta om boligen" meta={[d.area ? m2(d.area) : null, b?.yearBuilt ?? L.yearBuilt].filter(Boolean).join(" · ")}>
          <dl className="divide-y divide-slate-100 text-[14px]">
            {facts.map((f) => (
              <div key={f.k} className="flex items-start justify-between gap-3 py-2">
                <dt className="text-slate-500">{f.k}</dt>
                <dd className="min-w-0 text-right"><span className={clsx("font-medium", f.v === "Mangler" ? "text-amber-700" : "text-slate-900")}>{f.v}</span><span className="block text-[11px] text-slate-400">{f.s}</span></dd>
              </div>
            ))}
          </dl>
          {b?.unitsInProperty != null && b.unitsInProperty > 1 && !b.area && <p className="mt-2 text-[12px] text-slate-500">BBR&apos;s bygningsareal gælder hele ejendommen, så lejlighedens eget areal er taget fra salgsopstillingen.</p>}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {L.url && <a href={L.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-700 hover:underline">Se annoncen <ExternalLink size={12} /></a>}
          </div>
        </Panel>
        {d.missing.length > 0 && (
          <Panel fold title="Mangler" meta={String(d.missing.length)}>
            <ul className="space-y-2">{d.missing.map((m) => <li key={m}><Missing text={m} /></li>)}</ul>
          </Panel>
        )}
      </Group>
      <div className="flex justify-end"><button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til plantegning <ArrowRight size={16} /></button></div>
    </div>
  );
}

function Confidence({ c }: { c: "høj" | "middel" | "lav" }) {
  const t = c === "høj" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : c === "middel" ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-rose-50 text-rose-800 ring-rose-200";
  return <span className={clsx("rounded-lg px-2.5 py-1 text-[13px] font-semibold ring-1 ring-inset", t)}>Sikkerhed: {c}</span>;
}
