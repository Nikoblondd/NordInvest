"use client";

import { useState } from "react";
import { ArrowRight, Check, Plus, Scale, Trash2 } from "lucide-react";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Missing, Panel, Source, Group } from "./parts";
import { kr, krMd } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

const REGIME_TONE: Record<string, string> = {
  fri: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  lejedes_vaerdi: "bg-blue-50 text-blue-900 ring-blue-200",
  omkostningsbestemt: "bg-amber-50 text-amber-950 ring-amber-200",
  ukendt: "bg-rose-50 text-rose-900 ring-rose-200",
};

export function StepRent({ p, d, update, next }: { p: Project; d: Derived; update: Update; next: () => void }) {
  const r = d.rent;
  const [o, setO] = useState({ label: "", area: "", rent: "", url: "" });
  const addObs = () => {
    const area = Number(o.area), rent = Number(o.rent);
    if (!(area > 10 && rent > 1000)) return;
    update((x) => ({ ...x, rentObservations: [...x.rentObservations, { id: `o${Date.now().toString(36)}`, label: o.label || "Lejeannonce", area, rent, url: o.url || undefined }] }));
    setO({ label: "", area: "", rent: "", url: "" });
  };

  return (
    <div className="max-w-[880px] space-y-7">
        <Panel title="Leje efter renovering">
          {!r.after ? <Missing text="Lejen kan ikke regnes: arealet eller lejeniveauet mangler." /> : (
            <div>
              <p className="text-[13px] text-slate-500">Interval</p>
              <p className="text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-slate-900">{r.after.low.toLocaleString("da-DK")}–{r.after.high.toLocaleString("da-DK")} kr/md.</p>
              {r.base != null && r.ruling.marketAllowed && <p className="mt-1 text-[13px] text-slate-600">Før renovering ca. {krMd(r.base)} Renoveringen hæver lejen ca. {Math.round(r.workPct * 100)} %.</p>}
              <p className="mt-2 text-[13px] text-slate-500">{r.ruling.marketAllowed ? r.baseSource : `Omkostningsbestemt leje: ${r.ruling.plannedPpmYear?.low}–${r.ruling.plannedPpmYear?.high} kr/m² om året (anslået; afhænger af ejendommens budget)${r.ruling.improvementSurcharge ? " plus forbedringstillæg" : ""}.`}</p>
            </div>
          )}
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-[13px] font-medium text-slate-700">Leje i beregningen</p>
            <p className="text-[18px] font-semibold tabular-nums text-slate-900">{r.used ? krMd(r.used) : "Mangler"}</p>
            <p className="text-[12px] text-slate-500">{r.usedSource}</p>
            <label htmlFor="ro" className="mt-3 block text-[13px] font-medium text-slate-700">Egen leje (valgfrit)</label>
            <div className="mt-1 flex gap-2">
              <NumberInput id="ro" value={p.assumptions.rentOverride ?? ""} placeholder="kr/md." onValueChange={(v) => update((x) => ({ ...x, assumptions: { ...x.assumptions, rentOverride: v != null ? Math.max(0, v) : null, rentOverrideSource: null } }))} className={input} />
              {p.assumptions.rentOverride != null && <button type="button" className={btn.ghost} onClick={() => update((x) => ({ ...x, assumptions: { ...x.assumptions, rentOverride: null, rentOverrideSource: null } }))}>Nulstil</button>}
            </div>
            {p.assumptions.rentOverride != null && !r.ruling.marketAllowed && r.after && p.assumptions.rentOverride > r.after.high && (
              <div className="mt-2"><Missing text="Jeres leje er over det, reglerne for boligen giver plads til. Lejeren kan få den sat ned i huslejenævnet." /></div>
            )}
          </div>
        </Panel>
      <Group title="Grundlaget">
        <Panel fold title="Lejeregler for boligen" meta={r.ruling.marketAllowed ? "Fri leje" : "Reguleret leje"}>
          <div className="flex flex-wrap items-center gap-2">
            <Scale size={18} strokeWidth={1.8} className="text-slate-400" />
            <span className={clsx("rounded-lg px-2.5 py-1 text-[15px] font-semibold ring-1 ring-inset", REGIME_TONE[r.ruling.regime])}>{r.ruling.title}</span>
            <span className="text-[13px] text-slate-500">{r.ruling.marketAllowed ? "Lejen må følge markedet" : "Lejen må ikke sættes efter markedet"}</span>
          </div>
          <p className="mt-3 text-[13px] font-semibold text-slate-700">Hvorfor</p>
          <ul className="mt-1 space-y-1.5 text-[14px] text-slate-700">{r.ruling.basis.map((b) => <li key={b} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-slate-400" />{b}</li>)}</ul>
          <p className="mt-3 text-[13px] font-semibold text-slate-700">Bekræft før køb</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] text-slate-600">{r.ruling.confirm.map((c) => <li key={c}>{c}</li>)}</ul>
          {r.ruling.regime === "omkostningsbestemt" && (r.ruling.improvementSurcharge ?? 0) > 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[14px] text-slate-700">Forbedringer for {kr(d.lines.filter((l) => !l.key.startsWith("tilstand:") && l.key !== "affald").reduce((s, l) => s + l.amount, 0))} kan give et forbedringstillæg på ca. <b>{krMd(r.ruling.improvementSurcharge ?? 0)}</b> (anslået til 7 % af beløbet om året). Vedligehold og K-skader tæller ikke.</p>
          )}
          <Source text="Hovedreglerne i lejeloven (LBK 2022 med senere ændringer) og BBR's byggeår og antal boliger. Vejledning, ikke juridisk rådgivning." />
        </Panel>

        <Panel fold title="Lejeannoncer for lignende boliger" meta={p.rentObservations.length ? `${p.rentObservations.length} tilføjet` : "Ingen endnu"}>
          <p className="text-[14px] text-slate-600">Den stærkeste dokumentation for lejen er rigtige lejemål. Tilføj 3–5 annoncer for lignende boliger i området (fx fra BoligPortal). {r.ruling.marketAllowed ? "Medianen bruges, når I har mindst én." : "Her er lejen reguleret, så annoncerne bruges ikke i beregningen. De viser, hvad markedet ville give, hvis reglerne ændrer sig."}</p>
          {p.rentObservations.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100 text-[14px]">
              {p.rentObservations.map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate">{x.url ? <a href={x.url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">{x.label}</a> : x.label}</span>
                  <span className="tabular-nums text-slate-600">{x.area} m²</span>
                  <span className="tabular-nums font-medium text-slate-900">{krMd(x.rent)}</span>
                  <span className="w-28 text-right tabular-nums text-slate-500">{Math.round((x.rent * 12) / x.area).toLocaleString("da-DK")} kr/m²/år</span>
                  <button type="button" aria-label="Fjern" onClick={() => update((y) => ({ ...y, rentObservations: y.rentObservations.filter((z) => z.id !== x.id) }))} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-[1.4fr_0.6fr_0.8fr_1.2fr_auto]">
            <input aria-label="Beskrivelse" placeholder="Fx 2 vær., Nørrebrogade" value={o.label} onChange={(e) => setO({ ...o, label: e.target.value })} className={input} />
            <NumberInput aria-label="Areal" placeholder="m²" value={o.area} onValueChange={(v) => setO({ ...o, area: v == null ? "" : String(v) })} className={input} />
            <NumberInput aria-label="Husleje pr. måned" placeholder="kr/md." value={o.rent} onValueChange={(v) => setO({ ...o, rent: v == null ? "" : String(v) })} className={input} />
            <input aria-label="Link" placeholder="Link (valgfrit)" value={o.url} onChange={(e) => setO({ ...o, url: e.target.value })} className={input} />
            <button type="button" onClick={addObs} className={btn.secondary}><Plus size={15} /> Tilføj</button>
          </div>
        </Panel>
      </Group>
      <div className="flex justify-end"><button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til papirer <ArrowRight size={16} /></button></div>
    </div>
  );
}
