"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { checkPlan, type ArchFix } from "@/lib/brrrr/architect";
import type { Derived } from "@/lib/brrrr/model";
import type { MarketComp, MarketSnapshot } from "@/lib/brrrr/market";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Section, Source } from "./parts";
import { kr, m2 } from "./fmt";

const grouped = (s: string) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

const WEEK = 7 * 24 * 3600 * 1000;

/** Live checks of the plan after (free, in the browser) with a one-click fix each. */
export function ArchitectCheck({ p, d, onFix }: { p: Project; d: Derived; onFix: (f: ArchFix) => void }) {
  const isFlat = p.listing.type === "lejlighed";
  const issues = useMemo(() => checkPlan(d.before, d.after, { isFlat, movedBath: p.selection.movedBath, movedKitchen: p.selection.movedKitchen, work: d.selection.rooms }), [d.before, d.after, isFlat, p.selection.movedBath, p.selection.movedKitchen, d.selection.rooms]);
  const errors = issues.filter((i) => i.level === "fejl").length;
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] font-semibold text-slate-900">Kan planen bygges?</p>
        <span className={clsx("rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", errors ? "bg-rose-50 text-rose-800 ring-rose-200" : issues.length ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200")}>
          {errors ? `${errors} fejl` : issues.length ? `${issues.length} at se på` : "Ja, som den er tegnet"}
        </span>
      </div>
      {issues.length > 0 && (
        <ul className="mt-3 space-y-2">
          {issues.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start gap-2 rounded-lg bg-white p-3 ring-1 ring-inset ring-slate-200">
              <AlertTriangle size={15} className={clsx("mt-0.5 shrink-0", i.level === "fejl" ? "text-rose-600" : "text-amber-600")} />
              <p className="min-w-0 flex-1 text-[13px] text-slate-700">{i.text}</p>
              {i.fix && <button type="button" onClick={() => onFix(i.fix!)} className={clsx(btn.secondary, "min-h-[34px] px-2.5 text-[13px]")}>{i.fix.label}</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Renovated / ordinary / run-down homes for sale nearby, fetched once a week per project (free). */
export function useMarket(p: Project, update: Update) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const stale = !p.market || Date.now() - new Date(p.market.fetchedAt).getTime() > WEEK;
  useEffect(() => {
    if (!stale || state !== "idle") return;
    setState("loading");
    fetch(`/api/projekter/${p.id}/marked`).then((r) => r.json()).then((j: { ok?: boolean; market?: MarketSnapshot; error?: string }) => {
      if (j.ok && j.market) { update((x) => ({ ...x, market: j.market })); setState("idle"); }
      else { setErr(j.error ?? "Boligerne kunne ikke hentes."); setState("error"); }
    }).catch(() => { setErr("Boligerne kunne ikke hentes."); setState("error"); });
  }, [stale, state, p.id, update]);
  return { loading: state === "loading", err };
}

const GROUPS = [
  { key: "renovated", label: "Renoverede", tone: "text-emerald-800" },
  { key: "standard", label: "Middel", tone: "text-slate-700" },
  { key: "needsWork", label: "Trænger til renovering", tone: "text-amber-900" },
] as const;

export function MarketPanel({ p, d, update }: { p: Project; d: Derived; update: Update }) {
  const { loading, err } = useMarket(p, update);
  const m = p.market;
  const own = p.assumptions.renovatedPpm ?? null;
  const [draft, setDraft] = useState<string>(own ? grouped(String(own)) : "");
  useEffect(() => { setDraft(own ? grouped(String(own)) : ""); }, [own]);
  const fromListings = d.ppmAt && m?.premium ? Math.round(d.ppmAt(0.5) * m.premium) : null;
  const commit = () => {
    const n = Math.round(Number(draft.replace(/\./g, "").replace(",", ".")));
    // Only a plausible Danish kr/m²; anything else is ignored so one typo cannot break the numbers.
    const ok = Number.isFinite(n) && n >= 5_000 && n <= 150_000;
    update((x) => ({ ...x, assumptions: { ...x.assumptions, renovatedPpm: draft.trim() === "" ? null : ok ? n : x.assumptions.renovatedPpm ?? null } }));
    if (draft.trim() !== "" && !ok) setDraft(own ? grouped(String(own)) : "");
  };

  return (
    <Section title="Boliger til salg i området" meta={m ? `${m.sample} i ${m.zip}` : undefined}>
      {loading && !m && <p className="flex items-center gap-2 text-[14px] text-slate-500"><Loader2 size={14} className="animate-spin" /> Henter renoverede og urenoverede boliger…</p>}
      {err && !m && <p className="text-[14px] text-slate-500">{err}</p>}
      {m && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {GROUPS.map((g) => {
              const grp = m[g.key];
              return (
                <div key={g.key} className="min-w-0">
                  <p className={clsx("text-[13px] font-semibold", g.tone)}>{g.label} <span className="font-normal text-slate-500">· {grp.n} stk.{grp.median ? ` · median ${Math.round(grp.median).toLocaleString("da-DK")} kr/m²` : ""}</span></p>
                  {grp.examples.length === 0 ? <p className="mt-2 text-[13px] text-slate-500">Ingen til salg lige nu.</p> : (
                    <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {grp.examples.map((c) => <CompRow key={c.url} c={c} />)}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="renppm" className="text-[13px] font-semibold text-slate-900">Fuldt renoveret, kr/m² (salgspris)</label>
              <p className="mt-0.5 text-[12px] text-slate-600">
                {own ? "I bruger jeres eget tal." : fromListings ? `Forslag: ${fromListings.toLocaleString("da-DK")} kr/m² = handlernes median × de renoverede boligers præmie på ${Math.round((m.premium! - 1) * 100)} %. Udbudspriser ligger over salgspriser, derfor bruges kun forskellen.` : m.renovated.n >= 3 && m.renovated.median && m.medianAll ? `De renoverede boliger til salg i ${m.zip} er ikke dyrere pr. m² end resten (${Math.round(m.renovated.median).toLocaleString("da-DK")} mod ${Math.round(m.medianAll).toLocaleString("da-DK")} kr/m²): her betyder beliggenhed og etage mere end stand. Derfor bruges handlerne, til I skriver jeres eget tal, fx fra en mægler.` : "For få renoverede boliger til salg til et sikkert tal. Skriv jeres eget, fx fra en mægler."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex h-11 items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100">
                <input id="renppm" inputMode="numeric" value={draft} placeholder={fromListings ? fromListings.toLocaleString("da-DK") : "fx 32000"} onChange={(e) => setDraft(grouped(e.target.value))} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
                  className="h-full w-28 rounded-lg bg-transparent px-3 text-right text-[15px] tabular-nums text-slate-900 outline-none" />
                <span className="pr-3 text-[13px] text-slate-500">kr/m²</span>
              </div>
              {own != null && <button type="button" onClick={() => { setDraft(""); update((x) => ({ ...x, assumptions: { ...x.assumptions, renovatedPpm: null } })); }} className={btn.ghost}>Nulstil</button>}
            </div>
          </div>
          <Source text={`Aktive annoncer på Boligsiden i ${m.zip} af samme type og ca. samme størrelse, hentet ${new Date(m.fetchedAt).toLocaleDateString("da-DK")}. Hver bolig er sorteret efter, hvad dens egen annonce skriver (fx "nyrenoveret" eller "trænger til en kærlig hånd").`} />
        </>
      )}
    </Section>
  );
}

function CompRow({ c }: { c: MarketComp }) {
  return (
    <li>
      <a href={c.url} target="_blank" rel="noopener noreferrer" className="group flex items-start justify-between gap-2 px-3 py-2 hover:bg-slate-50">
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-slate-900 group-hover:underline">{c.address}{c.city ? `, ${c.city}` : ""}</span>
          <span className="block text-[12px] text-slate-500">{kr(c.price)} · {m2(c.area)}{c.yearBuilt ? ` · ${c.yearBuilt}` : ""}{c.evidence ? ` · "${c.evidence}"` : ""}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold tabular-nums text-slate-900">{c.perM2.toLocaleString("da-DK")}<ExternalLink size={12} className="text-slate-400" /></span>
      </a>
    </li>
  );
}
