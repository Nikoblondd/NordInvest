"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, Loader2, Search } from "lucide-react";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { UnderHit } from "@/lib/brrrr/under-value";
import { kr, range } from "./fmt";
import { Panel, Source } from "./parts";

type Result = { ok: boolean; error?: string; scanned: number; total: number; sources: string[]; hits: UnderHit[]; uncertain: number; noValue: number };

const TYPES = [["lejlighed", "Ejerlejlighed"], ["hus", "Villa"], ["raekkehus", "Rækkehus"], ["fritidshus", "Fritidshus"]] as const;
const LABEL: Record<string, string> = Object.fromEntries(TYPES);

/* Homes for sale now, each valued from real sales, ranked by how far the price is under the value. */
export function UnderValue() {
  const [zip, setZip] = useState("");
  const [types, setTypes] = useState<string[]>(["lejlighed"]);
  const [max, setMax] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!types.length) { setErr("Vælg mindst én boligtype."); return; }
    setBusy(true); setErr(null); setRes(null);
    const q = new URLSearchParams({ zip: zip.trim(), type: types.join(","), ...(max ? { max: String(Number(max.replace(/\D/g, ""))) } : {}) });
    const r = await fetch(`/api/find/under?${q}`).catch(() => null);
    const j = (await r?.json().catch(() => null)) as Result | null;
    setBusy(false);
    if (!j?.ok) { setErr(j?.error ?? "Søgningen fejlede. Prøv igen om lidt."); return; }
    setRes(j);
  };

  return (
    <div className="space-y-5">
      <Panel title="Boliger til salg under markedsværdi">
        <p className="text-[14px] text-slate-600">Hver bolig til salg i postnummeret får en markedsværdi ud fra tinglyste handler i området, på samme måde som i et projekt. Listen viser kun boliger, hvor værdien er rimelig sikker. Vælg flere typer og op til 3 postnumre på én gang. Det tager typisk 20–60 sekunder første gang.</p>
        <form onSubmit={run} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-[13px] font-medium text-slate-600">Postnumre
            <input value={zip} onChange={(e) => setZip(e.target.value)} inputMode="numeric" maxLength={16} placeholder="8000, 8200" className={clsx(input, "mt-1 block w-40")} required />
          </label>
          <fieldset className="text-[13px] font-medium text-slate-600">
            <legend>Typer</legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {TYPES.map(([v, l]) => {
                const on = types.includes(v);
                return (
                  <label key={v} className={clsx("flex h-10 cursor-pointer select-none items-center rounded-lg border px-3 text-[13px] font-medium transition-colors active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-200", on ? "border-slate-800 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setTypes((t) => (on ? t.filter((x) => x !== v) : [...t, v]))} />{l}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="text-[13px] font-medium text-slate-600">Maks. pris (valgfri)
            <input value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, "."))} inputMode="numeric" placeholder="3.000.000" className={clsx(input, "mt-1 block w-36")} />
          </label>
          <button type="submit" disabled={busy} className={clsx(btn.primary, "whitespace-nowrap")}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} {busy ? "Regner…" : "Find"}</button>
        </form>
        {err && <p className="mt-3 text-[14px] text-rose-700">{err}</p>}
      </Panel>

      {res && (
        <div>
          <p className="text-[14px] text-slate-600">
            {res.total > res.scanned ? `De ${res.scanned} billigste pr. m² af ${res.total} boliger til salg er værdisat.` : `${res.scanned} boliger til salg værdisat.`} <b className="text-slate-900">{res.hits.length} ligger under midten af deres værdispænd.</b>
            {res.uncertain + res.noValue > 0 && ` ${res.uncertain + res.noValue} er udeladt, fordi der er for få eller for spredte handler til en sikker værdi.`}
          </p>
          {res.hits.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-[14px] text-slate-600">Ingen boliger med sikker værdi ligger under markedsværdien lige nu. Prøv flere postnumre eller typer.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {res.hits.map((h) => (
                <li key={h.url} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white card-highlight">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {h.image ? <img src={h.image} alt={`Boligen ${h.address}`} className="aspect-[16/9] w-full object-cover" loading="lazy" /> : <div className="aspect-[16/9] w-full bg-slate-100" />}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-slate-900">{h.address}</p>
                      <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold", h.belowLow ? "bg-emerald-50 text-emerald-800" : "bg-blue-50 text-blue-800")}>{Math.round(h.gapPct)} % under</span>
                    </div>
                    <p className="mt-0.5 text-[13px] text-slate-500">{h.type && types.length > 1 ? `${LABEL[h.type]} · ` : ""}{h.area} m²{h.rooms ? ` · ${h.rooms} vær.` : ""}{h.yearBuilt ? ` · ${h.yearBuilt}` : ""}{h.daysOnMarket != null ? ` · ${h.daysOnMarket} dage til salg` : ""}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
                      <div><dt className="text-slate-500">Udbudspris</dt><dd className="font-semibold tabular-nums text-slate-900">{kr(h.price)}</dd></div>
                      <div><dt className="text-slate-500">Markedsværdi</dt><dd className="font-semibold tabular-nums text-slate-900">{range(h.value.low, h.value.high)}</dd></div>
                    </dl>
                    <p className="mt-2 text-[12px] text-slate-500">{h.belowLow ? "Under hele intervallet." : "Under midten, men inden for intervallet."} Sikkerhed: {h.confidence} · {h.nUsed} handler.</p>
                    <div className="mt-auto flex flex-wrap gap-2 pt-3">
                      <Link href={`/app/projekter/ny?url=${encodeURIComponent(h.url)}`} className={btn.primary}>Regn BRRRR <ArrowRight size={15} /></Link>
                      <a href={h.url} target="_blank" rel="noreferrer" className={btn.secondary}>Annoncen <ExternalLink size={14} /></a>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Source text={`${res.sources.join(", ") || "Boligsiden"}. En lav pris kan også skyldes stand, beliggenhed eller noget, handlerne ikke viser. Tjek altid boligen i et projekt.`} />
        </div>
      )}
    </div>
  );
}
