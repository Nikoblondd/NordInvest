"use client";

/*
 * Mit område: learn one postcode inside out. What homes actually sold for and
 * which way it is going, what is for sale and how long it has been there, the
 * rent level, the latest sales, and local news about building and planning.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, Search } from "lucide-react";
import { Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import type { AreaStats, NewsItem } from "@/lib/brrrr/area";
import type { HomeType } from "@/lib/brrrr/valuation";

type Area = { zip: string; type: HomeType; kommune: string | null; stats: AreaStats; news: NewsItem[]; sources: string[]; at: string };
const KEY = "ni_omraade";
const n0 = (n: number | null) => (n == null ? "–" : Math.round(n).toLocaleString("da-DK"));
const day = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
const TYPE_WORD: Record<string, string> = { lejlighed: "ejerlejligheder", hus: "huse", raekkehus: "rækkehuse" };

export function AreaPage({ initialZip }: { initialZip: string | null }) {
  const [zip, setZip] = useState(initialZip ?? "");
  const [type, setType] = useState<"lejlighed" | "hus" | "raekkehus">("lejlighed");
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (z: string, t: string) => {
    if (!/^\d{4}$/.test(z)) return setErr("Skriv et postnummer med 4 cifre.");
    setBusy(true); setErr(null);
    const r = await fetch(`/api/omraade?zip=${z}&type=${t}`).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; area?: Area; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.area) { setArea(null); return setErr(j?.error ?? "Området kunne ikke hentes. Prøv igen."); }
    setArea(j.area);
    try { localStorage.setItem(KEY, JSON.stringify({ zip: z, type: t })); } catch { /* private mode */ }
  }, []);

  // Your area is remembered on this device, so the page opens on it.
  useEffect(() => {
    if (initialZip) { void load(initialZip, "lejlighed"); return; }
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as { zip?: string; type?: "lejlighed" | "hus" | "raekkehus" } | null;
      if (s?.zip && /^\d{4}$/.test(s.zip)) { setZip(s.zip); if (s.type) setType(s.type); void load(s.zip, s.type ?? "lejlighed"); }
    } catch { /* private mode */ }
  }, [initialZip, load]);

  const s = area?.stats ?? null;
  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.028em] text-slate-900 sm:text-[30px]">Mit område</h1>
      <p className="mt-1 max-w-2xl text-[15px] text-slate-500">Vælg ét postnummer og lær det at kende. De bedste køb finder man, hvor man kender priserne bedre end sælgeren.</p>

      <form onSubmit={(e) => { e.preventDefault(); void load(zip, type); }} className="mt-5 flex flex-wrap items-center gap-2">
        <input inputMode="numeric" maxLength={4} aria-label="Postnummer" placeholder="Postnummer" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
          className="h-10 w-32 rounded-lg border border-slate-300 bg-white px-3 text-[15px] text-slate-900 placeholder:text-slate-400" />
        <Segmented label="Boligtype" size="sm" value={type} onChange={(t) => { setType(t); if (/^\d{4}$/.test(zip)) void load(zip, t); }} options={[{ id: "lejlighed", label: "Lejligheder" }, { id: "hus", label: "Huse" }, { id: "raekkehus", label: "Rækkehuse" }]} />
        <button type="submit" disabled={busy} className={clsx(btn.primary, "h-10")}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Vis området</button>
      </form>
      {err && <p className="mt-3 text-[14px] text-rose-700">{err}</p>}
      {busy && !area && <div className="mt-6 space-y-3" aria-hidden>{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />)}</div>}

      {area && s && (
        <div className={clsx("mt-6 space-y-4", busy && "opacity-60")}>
          <section className="ni-rise">
            <p className="text-[15px] text-slate-500">{area.zip}{area.kommune ? ` · ${area.kommune}` : ""} · {TYPE_WORD[area.type]} solgt de sidste 24 måneder</p>
            <p className="figure mt-1.5 text-[40px] leading-[1.02] tracking-[-0.03em] text-slate-900 sm:text-[56px]">{s.sold.ppm ? `${n0(s.sold.ppm)} kr/m²` : "For få handler"}</p>
            <p className="mt-2 text-[15px] text-slate-500">
              {s.sold.n} handler{s.sold.scope === "naboer" ? " i postnummeret og nabopostnumre inden for 6 km" : ""}
              {s.trendPct != null && <> · <b className={clsx("font-semibold", s.trendPct >= 0 ? "text-emerald-700" : "text-rose-700")}>{s.trendPct >= 0 ? "+" : "−"}{Math.abs(s.trendPct).toLocaleString("da-DK", { maximumFractionDigits: 1 })} %</b> på et år</>}
            </p>
          </section>

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 lg:grid-cols-4">
            <Cell l="De fleste handler" v={s.sold.ppmLow && s.sold.ppmHigh ? `${n0(s.sold.ppmLow / 1000)}–${n0(s.sold.ppmHigh / 1000)} t.kr/m²` : "–"} s="Den midterste halvdel af salgene" />
            <Cell l="Til salg nu" v={`${s.forSale.n}`} s={s.forSale.days != null ? `Typisk ${n0(s.forSale.days)} dage på markedet` : "Ingen liggetid oplyst"} />
            <Cell l="Udbud over salg" v={s.askGapPct == null ? "–" : `${s.askGapPct >= 0 ? "+" : "−"}${Math.abs(s.askGapPct).toLocaleString("da-DK", { maximumFractionDigits: 0 })} %`} s="Udbud pr. m² mod det seneste års salg" />
            <Cell l="Leje" v={`${n0(s.rentPpmMonth)} kr/m²/md.`} s={s.grossYieldPct ? `Ca. ${s.grossYieldPct.toLocaleString("da-DK", { maximumFractionDigits: 1 })} % om året før udgifter` : "Gennemsnit for postnummeret"} />
          </dl>

          {(s.askGapPct != null || s.forSale.over90Pct != null) && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-[16px] font-semibold text-slate-900">Sådan læser I tallene</h2>
              <ul className="mt-2 space-y-1.5 text-[14px] leading-relaxed text-slate-700">
                {s.askGapPct != null && s.askGapPct > 3 && <li>Boligerne til salg er sat ca. {Math.round(s.askGapPct)} % højere pr. m² end det seneste års salg. Noget af det er, at dyre boliger ligger længst. Regn jeres bud ud fra salgene, ikke annoncerne.</li>}
                {s.askGapPct != null && s.askGapPct <= 3 && <li>Udbudspriserne ligger tæt på de faktiske salg. Her er der mindre at hente i forhandlingen, så fejlen skal findes i den enkelte bolig.</li>}
                {s.forSale.over90Pct != null && s.forSale.over90Pct >= 30 && <li>{Math.round(s.forSale.over90Pct)} % af boligerne har ligget over 90 dage. Dér sidder de sælgere, der er mest villige til at tale om prisen.</li>}
                {s.trendPct != null && s.trendPct < -2 && <li>Priserne er faldet det seneste år. Brug de nyeste salg, og regn værdien efter renovering forsigtigt.</li>}
                {s.sold.scope === "naboer" && <li>Postnummeret har få handler, så tallene dækker også nabopostnumrene. Tjek altid de konkrete salg i samme gade.</li>}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/app/find" className={btn.secondary}>Find boliger under markedsværdi <ArrowRight size={14} /></Link>
                <Link href="/app/kort" className={btn.secondary}>Kommende byggeri på kortet <ArrowRight size={14} /></Link>
              </div>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white">
              <h2 className="px-5 pt-5 text-[16px] font-semibold text-slate-900">Seneste handler</h2>
              {s.latest.length ? (
                <ul className="mt-2 divide-y divide-slate-100">
                  {s.latest.map((x) => (
                    <li key={`${x.address}${x.date}`} className="flex items-baseline justify-between gap-3 px-5 py-2.5">
                      <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-slate-900">{x.address}</span><span className="text-[12px] text-slate-500">{day(x.date)} · {n0(x.area)} m²</span></span>
                      <span className="shrink-0 text-right"><span className="block text-[14px] font-medium text-slate-900">{n0(x.price)} kr</span><span className="text-[12px] text-slate-500">{n0(x.ppm)} kr/m²</span></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 pb-5 pt-2 text-[14px] text-slate-500">Ingen handler fundet.</p>}
            </section>
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white">
              <h2 className="px-5 pt-5 text-[16px] font-semibold text-slate-900">Nyt om byggeri og boliger{area.kommune ? ` i ${area.kommune}` : ""}</h2>
              {area.news.length ? (
                <ul className="mt-2 divide-y divide-slate-100">
                  {area.news.map((x) => (
                    <li key={x.url}>
                      <a href={x.url} target="_blank" rel="noreferrer" className="group block px-5 py-2.5 hover:bg-slate-50">
                        <span className="block text-[14px] font-medium leading-snug text-slate-900 group-hover:underline">{x.title} <ExternalLink size={11} className="inline text-slate-400" /></span>
                        <span className="text-[12px] text-slate-500">{[x.source, x.date ? day(x.date) : null].filter(Boolean).join(" · ")}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 pb-5 pt-2 text-[14px] text-slate-500">Ingen nyheder fundet lige nu.</p>}
            </section>
          </div>
          <p className="text-[12px] text-slate-400">Kilder: {area.sources.join(" · ")}. Nyheder via Bing Nyheder. Hentet {day(area.at)}.</p>
        </div>
      )}
    </div>
  );
}

function Cell({ l, v, s }: { l: string; v: string; s: string }) {
  return <div className="bg-white p-4"><dt className="text-[13px] text-slate-500">{l}</dt><dd className="figure mt-1 text-[20px] text-slate-900">{v}</dd><dd className="mt-0.5 text-[12px] leading-snug text-slate-500">{s}</dd></div>;
}
