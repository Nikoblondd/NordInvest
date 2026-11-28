"use client";

import { useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Missing, Panel, Source, Group } from "./parts";
import { kr, krMd } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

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
              {r.before && r.ruling.marketAllowed ? (
                <div data-testid="rent-compare" className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-slate-50 px-4 py-3">
                    <p className="text-[12px] text-slate-500">Før renovering</p>
                    <p className="figure text-[22px] text-slate-700">{krMd(r.before.mid)}</p>
                    <p className="text-[12px] tabular-nums text-slate-500">{r.before.low.toLocaleString("da-DK")}–{r.before.high.toLocaleString("da-DK")} kr/md.</p>
                  </div>
                  <div className="ni-mint rounded-2xl px-4 py-3">
                    <p className="text-[12px]">Efter renovering</p>
                    <p className="figure text-[22px]">{krMd(r.after.mid)}</p>
                    <p className="text-[12px] tabular-nums">{r.after.low.toLocaleString("da-DK")}–{r.after.high.toLocaleString("da-DK")} kr/md.</p>
                  </div>
                  <p className="col-span-2 text-[13px] text-slate-600">
                    {r.after.mid > r.before.mid ? <>Renoveringen løfter lejen med ca. <b className="tabular-nums">{krMd(r.after.mid - r.before.mid)}</b> ({Math.round(r.workPct * 100)} % for arbejdet{d.areaAfter && d.area && d.areaAfter !== d.area ? ", og arealet ændres" : ""}).</> : "Det valgte arbejde løfter ikke lejen mærkbart. Køkken, bad og et ekstra værelse gør."}
                  </p>
                </div>
              ) : (
                <p className="figure text-[26px] text-slate-900">{r.after.low.toLocaleString("da-DK")}–{r.after.high.toLocaleString("da-DK")} kr/md.</p>
              )}
              <p className="mt-2 text-[13px] text-slate-500">{r.ruling.marketAllowed ? r.baseSource : `Omkostningsbestemt leje: ${r.ruling.plannedPpmYear?.low}–${r.ruling.plannedPpmYear?.high} kr/m² om året (anslået; afhænger af ejendommens budget)${r.ruling.improvementSurcharge ? " plus forbedringstillæg" : ""}.`}</p>
            </div>
          )}
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-[13px] text-slate-500">Leje i beregningen</p>
            <p className="figure text-[20px] text-slate-900">{r.used ? krMd(r.used) : "Mangler"}</p>
            <p className="text-[12px] text-slate-500">{r.usedSource}</p>
            <label htmlFor="ro" className="mt-3 block text-[13px] font-medium text-slate-700">Ret lejen</label>
            <div className="mt-1 flex gap-2">
              <NumberInput id="ro" value={p.assumptions.rentOverride ?? ""} placeholder="kr/md." onValueChange={(v) => update((x) => ({ ...x, assumptions: { ...x.assumptions, rentOverride: v != null ? Math.max(0, v) : null, rentOverrideSource: null } }))} className={input} />
              {p.assumptions.rentOverride != null && <button type="button" className={btn.ghost} onClick={() => update((x) => ({ ...x, assumptions: { ...x.assumptions, rentOverride: null, rentOverrideSource: null } }))}>Nulstil</button>}
            </div>
            {p.assumptions.rentOverride != null && !r.ruling.marketAllowed && r.after && p.assumptions.rentOverride > r.after.high && (
              <div className="mt-2"><Missing text="Lejen er højere, end reglerne for boligen tillader. Lejeren kan få den sat ned i huslejenævnet." /></div>
            )}
          </div>
        </Panel>
      <Group title="Grundlag">
        <Panel fold title="Lejeregler for boligen" meta={r.ruling.title}>
          <p className="max-w-[62ch] text-[15px] leading-relaxed text-slate-900">{r.ruling.basis.join(" ")}</p>
          {r.ruling.confirm.length > 0 && (
            <dl className="mt-4 grid gap-x-6 gap-y-1 border-t border-slate-100 pt-4 sm:grid-cols-[160px_1fr]">
              <dt className="text-[13px] text-slate-500">Bekræft før køb</dt>
              <dd className="space-y-1 text-[14px] text-slate-700">{r.ruling.confirm.map((c) => <p key={c}>{c}</p>)}</dd>
            </dl>
          )}
          {r.ruling.regime === "omkostningsbestemt" && (r.ruling.improvementSurcharge ?? 0) > 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[14px] text-slate-700">Forbedringer for {kr(d.lines.filter((l) => !l.key.startsWith("tilstand:") && l.key !== "affald").reduce((s, l) => s + l.amount, 0))} kan give et forbedringstillæg på ca. <b>{krMd(r.ruling.improvementSurcharge ?? 0)}</b> (anslået til 7 % af beløbet om året). Vedligehold og K-skader tæller ikke.</p>
          )}
          <Source text="Lejeloven og BBR's oplysninger om byggeår og antal boliger. Vejledende, ikke juridisk rådgivning." />
        </Panel>

        <Panel fold title="Lejeannoncer for lignende boliger" meta={p.rentObservations.length ? `${p.rentObservations.length} tilføjet` : "Ingen endnu"}>
          <p className="text-[14px] text-slate-600">Læg 3–5 lejeannoncer for lignende boliger i området ind, fx fra BoligPortal. {r.ruling.marketAllowed ? "Lejen regnes derefter ud fra dem." : "Lejen er reguleret her, så annoncerne indgår ikke i beregningen. De viser markedsniveauet."}</p>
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
      <div className="flex justify-end"><button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til konklusion <ArrowRight size={16} /></button></div>
    </div>
  );
}
