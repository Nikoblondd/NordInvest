"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Calculator, Link2, ListChecks, Map as MapIcon, Radar, TrendingDown, Users } from "lucide-react";
import { Ticker } from "@/components/brrrr/Ticker";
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

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <header className="rise-in flex flex-wrap items-end justify-between gap-x-10 gap-y-4" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="min-w-0">
          <p className="text-[14px] text-slate-500" suppressHydrationWarning>{today()}</p>
          <h1 className="mt-1 text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-slate-900 sm:text-[38px]" suppressHydrationWarning>
            {greeting()}{firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <dl data-tour="kpis" className="flex gap-8 sm:gap-10">
          <Figure label="Projekter" value={projects.length} href="/app/projekter" />
          <Figure label="Fælles" value={shared} href="/app/projekter" />
          <Figure label="Nye boliger" value={freshCount} href="/app/find" />
        </dl>
      </header>

      <div className="mt-7"><StartFromLink /></div>

      <div className="mt-10 grid gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="rise-in min-w-0" style={{ "--i": 2 } as React.CSSProperties} aria-labelledby="dash-projects">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="dash-projects" className="text-[18px] font-semibold tracking-[-0.02em] text-slate-900">Seneste projekter</h2>
            {projects.length > 0 && <Link href="/app/projekter" className="group inline-flex min-h-[36px] items-center gap-1 text-[14px] font-medium text-slate-600 hover:text-slate-900">Se alle {projects.length} <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></Link>}
          </div>
          {recent.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-slate-300 px-5 py-10">
              <p className="text-[15px] font-semibold text-slate-900">Ingen projekter endnu</p>
              <p className="mt-1 max-w-md text-[14px] text-slate-500">Indsæt et link ovenfor. Projektet ligger her bagefter.</p>
            </div>
          ) : (
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {recent.slice(0, 4).map((p, i) => (
                <li key={p.id} className="rise-in min-w-0" style={{ "--i": 3 + i } as React.CSSProperties}>
                  <Link href={`/app/projekter/${p.id}`} className="card-open group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
                    <span className="relative block aspect-[16/9] overflow-hidden bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image && <img src={p.image} alt="" loading="lazy" className="card-photo photo-in h-full w-full object-cover" />}
                      {p.verdict && <span className={clsx("absolute left-3 top-3 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset", VERDICT_TONE[p.verdict.split(":")[0]] ?? "bg-white text-slate-700 ring-slate-200")}>{p.verdict.split(":").slice(1).join(":") || p.verdict}</span>}
                    </span>
                    <span className="flex items-start justify-between gap-3 p-4">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[15px] font-semibold text-slate-900">{p.title}</span>
                          {p.shared && <Users size={13} strokeWidth={1.8} className="shrink-0 text-slate-400" aria-label="Fælles" />}
                        </span>
                        <span className="block truncate text-[13px] text-slate-500" suppressHydrationWarning>{p.owner === me ? "" : `${p.updatedBy.split(" ")[0]} · `}Rettet {ago(p.updatedAt)}</span>
                      </span>
                      <span className="figure shrink-0 text-[15px] text-slate-900">{kr(p.price)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rise-in min-w-0" style={{ "--i": 4 } as React.CSSProperties} aria-labelledby="dash-hits" data-tour="opportunities">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="dash-hits" className="text-[18px] font-semibold tracking-[-0.02em] text-slate-900">Nye fra søgeagenter</h2>
            <Link href="/app/find" className="group inline-flex min-h-[36px] items-center gap-1 text-[14px] font-medium text-slate-600 hover:text-slate-900">Find boliger <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></Link>
          </div>
          {hits.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-card">
              <p className="text-[14px] leading-relaxed text-slate-600">{agentCount ? "Ingen nye boliger siden sidst. Søgeagenterne kører hver dag." : "En søgeagent holder øje med nye boliger, der passer til jeres kriterier."}</p>
              {!agentCount && <Link href="/app/find" className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[14px] font-semibold text-slate-800 transition-colors hover:bg-slate-50 active:translate-y-px"><Radar size={15} /> Opret søgeagent</Link>}
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
              {hits.map((h) => (
                <li key={`${h.agentId}-${h.id}`}>
                  <Link href={`/app/find/agenter/${h.agentId}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-slate-900">{h.address}</span>
                      <span className="block truncate text-[13px] text-slate-500"><span className="figure text-slate-700">{kr(h.price)}</span>{h.area ? ` · ${h.area} m²` : ""}{h.signals[0] ? ` · ${h.signals[0]}` : ""}</span>
                      <span className="block text-[12px] text-slate-400" suppressHydrationWarning>{h.agent} · {ago(h.foundAt)}</span>
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <nav aria-label="Værktøjer" className="rise-in mt-10 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" style={{ "--i": 7 } as React.CSSProperties}>
        <ul className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
          {TOOLS.map(({ href, label, text, Icon }, i) => (
            <li key={href} className={clsx("min-w-0", i > 1 && "sm:border-t sm:border-slate-100 lg:border-t-0", i % 2 === 1 && "sm:border-l sm:border-slate-100 lg:border-l-0")}>
              <Link href={href} className="group flex h-full items-start gap-3 px-4 py-4 transition-colors hover:bg-slate-50 active:bg-slate-100">
                <Icon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-slate-400 transition-colors group-hover:text-blue-600" />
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
  const [focus, setFocus] = useState(false);
  const typed = useTyped(EXAMPLES);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(u)) { setErr("Indsæt hele linket, der starter med https://"); return; }
    router.push(`/app/projekter/ny?url=${encodeURIComponent(u)}`);
  };
  return (
    <section className="rise-in rounded-2xl border border-slate-200 bg-white p-5 shadow-card sm:p-8" style={{ "--i": 1 } as React.CSSProperties} aria-labelledby="dash-start" data-tour="start">
      <h2 id="dash-start" className="text-[20px] font-semibold tracking-[-0.02em] text-slate-900 sm:text-[22px]">Regn en ny bolig</h2>
      <p className="mt-1 max-w-xl text-[15px] text-slate-500">Indsæt linket fra Boligsiden eller mæglerens side. Værdi, BBR, plantegning og leje hentes på under et minut.</p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="dash-url" className="sr-only">Link til boligen</label>
        <div className={clsx("relative flex h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl border bg-white px-4 transition-shadow duration-300 focus-within:border-blue-500 focus-within:shadow-[0_0_0_4px_rgb(var(--blue-100))]", err ? "border-rose-400" : "border-slate-300")}>
          <Link2 size={18} className="shrink-0 text-slate-400" />
          <input id="dash-url" value={url} onChange={(e) => { setUrl(e.target.value); setErr(null); }} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} inputMode="url" autoComplete="off" placeholder={focus ? "https://" : ""}
            className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400" aria-invalid={!!err} aria-describedby={err ? "dash-url-err" : undefined} />
          {!url && !focus && <span aria-hidden className="pointer-events-none absolute left-[46px] right-4 truncate text-[16px] text-slate-400">{typed}<span className="caret ml-px inline-block h-[18px] w-px translate-y-[3px] bg-slate-400" /></span>}
        </div>
        <button type="submit" className="group inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-6 text-[16px] font-semibold text-white shadow-btn ring-1 ring-inset ring-white/10 transition-colors hover:bg-blue-700 active:translate-y-px">Opret projekt <ArrowRight size={17} className="transition-transform duration-300 group-hover:translate-x-1" /></button>
      </form>
      {err && <p id="dash-url-err" className="mt-2 text-[13px] text-rose-700">{err}</p>}
    </section>
  );
}

const EXAMPLES = ["boligsiden.dk/adresse/hovedgaden-28-4920-soellested", "edc.dk/alle-boliger/soellested/4920/hovedgaden-28", "home.dk/boligkatalog/roskilde/villa"];
/** An example link typed out and wiped again, so the field shows what it wants without a word of instruction. */
function useTyped(list: string[]) {
  const [text, setText] = useState(list[0]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0, n = 0, dir = 1, t: ReturnType<typeof setTimeout>;
    setText("");
    const step = () => {
      n += dir;
      setText(list[i].slice(0, n));
      if (dir === 1 && n >= list[i].length) { dir = -1; t = setTimeout(step, 1800); return; }
      if (dir === -1 && n <= 0) { dir = 1; i = (i + 1) % list.length; t = setTimeout(step, 350); return; }
      t = setTimeout(step, dir === 1 ? 38 : 14);
    };
    t = setTimeout(step, 600);
    return () => clearTimeout(t);
  }, [list]);
  return text;
}

function Figure({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="group block min-w-0">
      <dt className="text-[13px] text-slate-500 transition-colors group-hover:text-slate-900">{label}</dt>
      <dd className="figure mt-0.5 text-[28px] leading-none text-slate-900"><Ticker value={value} format={(n) => String(Math.round(n))} /></dd>
    </Link>
  );
}
