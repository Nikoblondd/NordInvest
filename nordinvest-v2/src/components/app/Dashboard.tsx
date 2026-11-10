"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, Calculator, FolderOpen, Link2, ListChecks, Map as MapIcon, Radar, TrendingDown, Users } from "lucide-react";
import { clsx } from "@/lib/clsx";
import type { ProjectSummary } from "@/lib/brrrr/project";

/*
 * Overblik: the page a member lands on. One field to start a project from a
 * link, the projects in progress, new homes from the search agents, and the
 * tools one click away. Calm on purpose: numbers and addresses carry it.
 */

export type DashHit = { id: string; agentId: string; agent: string; address: string; price: number; area: number | null; image: string | null; url: string; foundAt: string; signals: string[] };

const TZ = "Europe/Copenhagen";
const kr = (n: number | null) => (n == null ? "Pris mangler" : `${Math.round(n).toLocaleString("da-DK")} kr`);
const ago = (iso: string) => {
  const d = Math.max(0, Date.now() - new Date(iso).getTime());
  const h = Math.floor(d / 3_600_000);
  if (h < 1) return "lige nu";
  if (h < 24) return `${h} t. siden`;
  const days = Math.floor(h / 24);
  return days === 1 ? "i går" : days < 7 ? `${days} dage siden` : new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short", timeZone: TZ });
};
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("da-DK", { hour: "numeric", hour12: false, timeZone: TZ }).format(new Date()));
  return h < 5 ? "God nat" : h < 10 ? "Godmorgen" : h < 12 ? "God formiddag" : h < 18 ? "God eftermiddag" : "God aften";
};
const today = () => { const t = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(new Date()); return t.charAt(0).toUpperCase() + t.slice(1); };

const VERDICT_TONE: Record<string, string> = {
  koeb: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  forhandl: "bg-amber-50 text-amber-900 ring-amber-200",
  drop: "bg-rose-50 text-rose-800 ring-rose-200",
};

const TOOLS = [
  { href: "/app/find/under", label: "Under markedsværdi", text: "Boliger til salg, værdisat ud fra handler", Icon: TrendingDown },
  { href: "/app/find", label: "Søgeagenter", text: "Nye boliger, der passer til jeres kriterier", Icon: Radar },
  { href: "/app/kort", label: "Kort over byggeri", text: "Lokalplanforslag og de matrikler, de dækker", Icon: MapIcon },
  { href: "/app/prisliste", label: "Prisliste", text: "Jeres egne priser på håndværk og materialer", Icon: ListChecks },
  { href: "/app/analyser", label: "Hurtig analyse", text: "Regn en bolig uden at oprette et projekt", Icon: Calculator },
];

export function Dashboard({ me, firstName, projects, hits, freshCount, agentCount }: {
  me: string; firstName: string; projects: ProjectSummary[]; hits: DashHit[]; freshCount: number; agentCount: number;
}) {
  const recent = projects.slice(0, 5);
  const shared = projects.filter((p) => p.shared).length;
  const done = projects.filter((p) => p.verdict).length;

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <header className="rise-in" style={{ "--i": 0 } as React.CSSProperties}>
        <p className="text-[13px] font-medium text-slate-500" suppressHydrationWarning>{today()}</p>
        <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.028em] text-slate-900 sm:text-[30px]" suppressHydrationWarning>
          {greeting()}{firstName ? `, ${firstName}` : ""}
        </h1>
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <StartFromLink />
        <section aria-label="Tal" data-tour="kpis" className="rise-in grid grid-cols-3 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-1 lg:grid-rows-3" style={{ "--i": 2 } as React.CSSProperties}>
          <Figure label="Projekter" value={projects.length} note={done ? `${done} med konklusion` : "Ingen regnet færdig endnu"} href="/app/projekter" />
          <Figure label="Fælles" value={shared} note="Delt med din partner" href="/app/projekter" />
          <Figure label="Nye boliger" value={freshCount} note={agentCount ? `Fra ${agentCount} ${agentCount === 1 ? "søgeagent" : "søgeagenter"}` : "Ingen søgeagent endnu"} href="/app/find" accent={freshCount > 0} />
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="rise-in min-w-0 rounded-xl border border-slate-200 bg-white" style={{ "--i": 3 } as React.CSSProperties} aria-labelledby="dash-projects">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
            <h2 id="dash-projects" className="text-[15px] font-semibold text-slate-900">Seneste projekter</h2>
            {projects.length > 0 && <Link href="/app/projekter" className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-blue-700 hover:text-blue-800">Alle {projects.length} <ArrowRight size={14} /></Link>}
          </div>
          {recent.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-5 py-8">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><FolderOpen size={19} strokeWidth={1.8} /></span>
              <p className="text-[15px] font-semibold text-slate-900">Ingen projekter endnu</p>
              <p className="max-w-md text-[14px] text-slate-500">Indsæt et link ovenfor. Værdi ud fra handler, BBR og leje hentes med det samme, og projektet ligger her bagefter.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((p) => (
                <li key={p.id}>
                  <Link href={`/app/projekter/${p.id}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 sm:gap-4 sm:px-5">
                    <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-md bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image && <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[14px] font-semibold text-slate-900">{p.title}</span>
                        {p.shared && <Users size={13} strokeWidth={1.8} className="shrink-0 text-slate-400" aria-label="Fælles" />}
                      </span>
                      <span className="block truncate text-[13px] text-slate-500">{p.address}</span>
                    </span>
                    <span className="hidden shrink-0 text-right sm:block">
                      <span className="figure block text-[14px] text-slate-900">{kr(p.price)}</span>
                      <span className="block text-[12px] text-slate-400" suppressHydrationWarning>{p.owner === me ? "" : `${p.updatedBy.split(" ")[0]} · `}{ago(p.updatedAt)}</span>
                    </span>
                    {p.verdict ? (
                      <span className={clsx("hidden shrink-0 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset md:inline", VERDICT_TONE[p.verdict.split(":")[0]] ?? "bg-slate-50 text-slate-700 ring-slate-200")}>{p.verdict.split(":").slice(1).join(":") || p.verdict}</span>
                    ) : null}
                    <ArrowRight size={15} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rise-in min-w-0 rounded-xl border border-slate-200 bg-white" style={{ "--i": 4 } as React.CSSProperties} aria-labelledby="dash-hits" data-tour="opportunities">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
            <h2 id="dash-hits" className="text-[15px] font-semibold text-slate-900">Nye fra søgeagenter</h2>
            <Link href="/app/find" className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-blue-700 hover:text-blue-800">Find boliger <ArrowRight size={14} /></Link>
          </div>
          {hits.length === 0 ? (
            <div className="px-5 py-8">
              <p className="text-[14px] text-slate-500">{agentCount ? "Ingen nye boliger siden sidst. Agenterne kører hver dag." : "En søgeagent holder øje med nye boliger, der passer til jeres kriterier, og lægger dem her."}</p>
              {!agentCount && <Link href="/app/find" className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[14px] font-semibold text-slate-800 hover:bg-slate-50 active:translate-y-px"><Radar size={15} /> Opret søgeagent</Link>}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {hits.map((h) => (
                <li key={`${h.agentId}-${h.id}`}>
                  <Link href={`/app/find/agenter/${h.agentId}`} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50 sm:px-5">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-slate-900">{h.address}</span>
                      <span className="block truncate text-[13px] text-slate-500"><span className="figure text-slate-700">{kr(h.price)}</span>{h.area ? ` · ${h.area} m²` : ""}{h.signals[0] ? ` · ${h.signals[0]}` : ""}</span>
                      <span className="block text-[12px] text-slate-400" suppressHydrationWarning>{h.agent} · {ago(h.foundAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <nav aria-label="Værktøjer" className="rise-in mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white" style={{ "--i": 5 } as React.CSSProperties}>
        <ul className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
          {TOOLS.map(({ href, label, text, Icon }, i) => (
            <li key={href} className={clsx("min-w-0", i > 1 && "sm:border-t sm:border-slate-100 lg:border-t-0", i % 2 === 1 && "sm:border-l sm:border-slate-100 lg:border-l-0")}>
              <Link href={href} className="group flex h-full items-start gap-3 px-4 py-4 transition-colors hover:bg-slate-50 active:bg-slate-100">
                <Icon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-blue-600" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-[14px] font-semibold text-slate-900">{label}<ArrowUpRight size={13} className="text-slate-300 transition-colors group-hover:text-slate-500" /></span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-slate-500">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** The main action: paste a link and the project is made. */
function StartFromLink() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(u)) { setErr("Indsæt hele linket, der starter med https://"); return; }
    router.push(`/app/projekter/ny?url=${encodeURIComponent(u)}`);
  };
  return (
    <section className="rise-in maale-top relative flex flex-col rounded-xl border border-slate-200 bg-white p-5 pt-6 sm:p-6 sm:pt-7" style={{ "--i": 1 } as React.CSSProperties} aria-labelledby="dash-start" data-tour="start">
      <h2 id="dash-start" className="text-[18px] font-semibold tracking-[-0.02em] text-slate-900">Regn en ny bolig</h2>
      <p className="mt-1 max-w-xl text-[14px] text-slate-500">Linket fra Boligsiden eller mæglerens side. Værdi ud fra tinglyste handler, BBR, plantegning og leje hentes på 10–40 sekunder.</p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="dash-url" className="sr-only">Link til boligen</label>
        <div className={clsx("flex h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-white px-3 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100", err ? "border-rose-400" : "border-slate-300")}>
          <Link2 size={17} className="shrink-0 text-slate-400" />
          <input id="dash-url" value={url} onChange={(e) => { setUrl(e.target.value); setErr(null); }} inputMode="url" autoComplete="off" placeholder="https://www.boligsiden.dk/adresse/…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400" aria-invalid={!!err} aria-describedby={err ? "dash-url-err" : undefined} />
        </div>
        <button type="submit" className="inline-flex h-12 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-blue-700 active:translate-y-px">Opret projekt <ArrowRight size={16} /></button>
      </form>
      {err && <p id="dash-url-err" className="mt-2 text-[13px] text-rose-700">{err}</p>}
      <ol className="mt-auto grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-4 [&]:mt-6">
        {[["Værdi", "Spænd fra handler i området"], ["Plantegning", "Rum og m² fra BBR"], ["Renovering", "Pris og effekt på værdi"], ["BRRRR", "Leje, lån og stresstest"]].map(([t, d], i) => (
          <li key={t} className="min-w-0">
            <span className="figure text-[12px] text-blue-600">{String(i + 1).padStart(2, "0")}</span>
            <p className="text-[13px] font-semibold text-slate-900">{t}</p>
            <p className="text-[12px] leading-snug text-slate-500">{d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Figure({ label, value, note, href, accent }: { label: string; value: number; note: string; href: string; accent?: boolean }) {
  return (
    <Link href={href} className="group flex min-w-0 flex-col justify-center border-slate-100 px-4 py-4 transition-colors hover:bg-slate-50 [&:not(:first-child)]:border-l lg:[&:not(:first-child)]:border-l-0 lg:[&:not(:first-child)]:border-t sm:px-5">
      <span className="text-[12px] font-medium text-slate-500 sm:text-[13px]">{label}</span>
      <span className={clsx("figure mt-0.5 text-[26px] leading-none", accent ? "text-blue-600" : "text-slate-900")}>{value}</span>
      <span className="mt-1 hidden truncate text-[12px] text-slate-400 sm:block">{note}</span>
    </Link>
  );
}
