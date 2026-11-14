"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2, Wand2 } from "lucide-react";
import { btn } from "@/components/app/ui";
import { NumberInput } from "@/components/ui/NumberInput";
import type { Derived } from "@/lib/brrrr/model";
import type { Project, ProjectProfile, Unit } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Panel } from "./parts";
import { kr, krMd, m2, pct } from "./fmt";

const EMPTY: ProjectProfile = { text: "", units: [], extraWork: [], extraCosts: [], notes: [], at: null, source: null };
const cell = "h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 text-[14px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100";
const numCell = `${cell} text-right tabular-nums`;
const id = (pre: string) => `${pre}${Math.random().toString(36).slice(2, 7)}`;

/** The broker's figures, the leases, and the member's own description of what makes this property different. */
export function PropertyProfile({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const F = p.listing.facts;
  const pr = p.profile ?? EMPTY;
  const [text, setText] = useState(pr.text);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (fn: (x: ProjectProfile) => ProjectProfile) => update((x) => ({ ...x, profile: fn(x.profile ?? EMPTY) }));
  // A rent typed on a lease replaces the broker's total, which was only a stand-in.
  const setUnit = (uid: string, patch: Partial<Unit>) => update((x) => ({
    ...x,
    profile: { ...(x.profile ?? EMPTY), units: (x.profile ?? EMPTY).units.map((u) => (u.id === uid ? { ...u, ...patch } : u)) },
    assumptions: ("rentNow" in patch || "rentAfter" in patch) && x.assumptions.rentOverrideSource ? { ...x.assumptions, rentOverride: null, rentOverrideSource: null } : x.assumptions,
  }));

  const read = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projekter/${p.id}/profil`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; profile?: ProjectProfile; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.profile) return setErr(j?.error ?? "Der kom ikke noget svar. Prøv igen om lidt.");
    // The leases now carry the rent, so a rent copied from the broker's total is no longer needed.
    update((x) => ({ ...x, profile: j.profile!, assumptions: x.assumptions.rentOverrideSource && j.profile!.units.some((u) => u.rentNow || u.rentAfter) ? { ...x.assumptions, rentOverride: null, rentOverrideSource: null } : x.assumptions }));
  };

  const rentSum = pr.units.reduce((s, u) => s + (u.rentAfter ?? u.rentNow ?? 0), 0);
  const brokerFacts: [string, string][] = F ? ([
    ["Lejeindtægt", F.annualRent ? `${kr(F.annualRent)} om året` : null],
    ["Driftsudgifter", F.operatingYear ? `${kr(F.operatingYear)} om året` : null],
    ["Afkast", F.yieldPct ? pct(F.yieldPct, 2) : null],
    ["Boligareal", F.housingArea ? m2(F.housingArea) : null],
    ["Erhvervsareal", F.commercialArea ? m2(F.commercialArea) : null],
    ["Grundareal", F.lotArea ? m2(F.lotArea) : null],
    ["Lejemål", F.unitCount ? String(F.unitCount) : F.units.length ? String(F.units.length) : null],
  ].filter((x): x is [string, string] => !!x[1])) : [];

  return (
    <Panel fold title="Lejemål og jeres egen plan" meta={pr.units.length ? `${pr.units.length} lejemål` : "Valgfrit"}>
      {F && brokerFacts.length > 0 && (
        <div className="mb-5">
          <h3 className="text-[14px] font-semibold text-slate-900">Mæglerens nøgletal</h3>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px] sm:grid-cols-4">
            {brokerFacts.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="tabular-nums text-slate-900">{v}</dd></div>)}
          </dl>
          {F.highlights.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-slate-700">{F.highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
          <p className="mt-2 text-[12px] text-slate-500">Kilde: {F.source}. Lejeindtægt og driftsudgifter er lagt ind i beregningen, indtil I retter dem.</p>
        </div>
      )}

      <label htmlFor="profile-text" className="text-[14px] font-semibold text-slate-900">Beskriv ejendommen og jeres plan</label>
      <textarea id="profile-text" value={text} onChange={(e) => setText(e.target.value)} rows={4}
        placeholder="Fx: Fire lejligheder på 34, 54, 59 og 79 m². Den store lejlighed deles i to. Værkstedet udlejes som i dag for 2.500 kr./md. Nyt tag om 3 år."
        className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={read} disabled={busy || text.trim().length < 10} className={btn.primary}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}{busy ? "Læser beskrivelsen…" : "Regn det ind i projektet"}
        </button>
        {err && <span className="text-[13px] text-rose-700">{err}</span>}
      </div>
      {pr.notes.length > 0 && <ul className="mt-3 space-y-1 text-[13px] text-slate-700">{pr.notes.map((n) => <li key={n} className="rounded-md bg-slate-50 px-3 py-1.5">{n}</li>)}</ul>}

      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[14px] font-semibold text-slate-900">Lejemål</h3>
          <button type="button" onClick={() => set((x) => ({ ...x, units: [...x.units, { id: id("u"), name: `Lejemål ${x.units.length + 1}`, kind: "bolig", area: null, rentNow: null, rentAfter: null }] }))} className={btn.ghost}><Plus size={14} />Tilføj</button>
        </div>
        {pr.units.length === 0 ? <p className="mt-1 text-[13px] text-slate-500">Ingen lejemål lagt ind. Har ejendommen flere lejemål, så beskriv dem ovenfor eller tilføj dem her. Så regnes lejen som summen af dem.</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-[14px]">
              <thead><tr className="text-left text-[12px] text-slate-500"><th className="pb-1.5 pr-2 font-medium">Navn</th><th className="pb-1.5 pr-2 font-medium">Type</th><th className="pb-1.5 pr-2 text-right font-medium">m²</th><th className="pb-1.5 pr-2 text-right font-medium">Leje nu/md.</th><th className="pb-1.5 pr-2 text-right font-medium">Leje efter/md.</th><th /></tr></thead>
              <tbody>
                {pr.units.map((u) => (
                  <tr key={u.id} className="border-t border-slate-100">
                    <td className="py-1.5 pr-2"><input aria-label="Navn" value={u.name} onChange={(e) => setUnit(u.id, { name: e.target.value })} className={cell} /></td>
                    <td className="w-28 py-1.5 pr-2"><select aria-label="Type" value={u.kind} onChange={(e) => setUnit(u.id, { kind: e.target.value === "erhverv" ? "erhverv" : "bolig" })} className={cell}><option value="bolig">Bolig</option><option value="erhverv">Erhverv</option></select></td>
                    <td className="w-20 py-1.5 pr-2"><NumberInput aria-label="Areal" value={u.area ?? undefined} onValueChange={(v) => setUnit(u.id, { area: v || null })} className={numCell} /></td>
                    <td className="w-32 py-1.5 pr-2"><NumberInput aria-label="Leje nu" value={u.rentNow ?? undefined} onValueChange={(v) => setUnit(u.id, { rentNow: v || null })} className={numCell} /></td>
                    <td className="w-32 py-1.5 pr-2"><NumberInput aria-label="Leje efter" value={u.rentAfter ?? undefined} onValueChange={(v) => setUnit(u.id, { rentAfter: v || null })} className={numCell} /></td>
                    <td className="w-10 py-1.5"><button type="button" aria-label="Fjern lejemål" onClick={() => set((x) => ({ ...x, units: x.units.filter((y) => y.id !== u.id) }))} className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rentSum > 0 && <p className="mt-2 text-[13px] text-slate-700">Leje i alt: <span className="tabular-nums font-medium">{krMd(rentSum)}</span>{p.assumptions.rentOverride ? ". Bemærk: der er sat en fast leje under Leje, som bruges i stedet." : ". Den bruges i beregningen."}</p>}
          </div>
        )}
      </div>

      <Rows title="Ekstra arbejde, der ikke er i prislisten" unit="kr." items={pr.extraWork.map((w) => ({ id: w.id, text: w.text, n: w.cost }))}
        onChange={(rows) => set((x) => ({ ...x, extraWork: rows.map((r) => ({ id: r.id, text: r.text, cost: r.n })) }))} empty="Fx opdeling af en lejlighed, ny trappe eller tag." />
      <Rows title="Ekstra driftsudgifter pr. måned" unit="kr./md." items={pr.extraCosts.map((c) => ({ id: c.id, text: c.text, n: c.amount }))}
        onChange={(rows) => set((x) => ({ ...x, extraCosts: rows.map((r) => ({ id: r.id, text: r.text, amount: r.n })) }))} empty="Fx fællesarealer, vicevært eller ekstra forsikring." />
      {d.renovation > 0 && pr.extraWork.length > 0 && <p className="mt-3 text-[13px] text-slate-500">Det ekstra arbejde er lagt til renoveringen ({kr(pr.extraWork.reduce((s, w) => s + w.cost, 0))}).</p>}
    </Panel>
  );
}

function Rows({ title, unit, items, onChange, empty }: { title: string; unit: string; items: { id: string; text: string; n: number }[]; onChange: (rows: { id: string; text: string; n: number }[]) => void; empty: string }) {
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[14px] font-semibold text-slate-900">{title}</h3>
        <button type="button" onClick={() => onChange([...items, { id: id("r"), text: "", n: 0 }])} className={btn.ghost}><Plus size={14} />Tilføj</button>
      </div>
      {items.length === 0 ? <p className="mt-1 text-[13px] text-slate-500">{empty}</p> : (
        <ul className="mt-2 space-y-1.5">
          {items.map((r) => (
            <li key={r.id} className="flex items-center gap-2">
              <input aria-label="Beskrivelse" value={r.text} onChange={(e) => onChange(items.map((x) => (x.id === r.id ? { ...x, text: e.target.value } : x)))} className={cell} />
              <NumberInput aria-label={`Beløb i ${unit}`} value={r.n || undefined} onValueChange={(v) => onChange(items.map((x) => (x.id === r.id ? { ...x, n: v ?? 0 } : x)))} className={`${numCell} w-32 shrink-0`} />
              <span className="w-12 shrink-0 text-[13px] text-slate-500">{unit}</span>
              <button type="button" aria-label="Fjern" onClick={() => onChange(items.filter((x) => x.id !== r.id))} className="shrink-0 rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
