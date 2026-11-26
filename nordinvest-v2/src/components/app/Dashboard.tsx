"use client";

import { HeroCity } from "@/components/landing/HeroCity";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Calculator, Link2, ListChecks, Map as MapIcon, Radar, TrendingDown, Users } from "lucide-react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Ticker } from "@/components/brrrr/Ticker";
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
  const recent = projects.slice(0, 4);
  const shared = projects.filter((p) => p.shared).length;

  return (
    <VStack gap={8} padding={6} maxWidth={1240} className="mx-auto w-full">
      <HStack justify="between" vAlign="end" gap={6} wrap="wrap" className="rise-in">
        <VStack gap={1}>
          <Text type="supporting"><span suppressHydrationWarning>{today()}</span></Text>
          <Heading level={1}><span suppressHydrationWarning>{greeting()}{firstName ? `, ${firstName}` : ""}</span></Heading>
        </VStack>
        <HStack gap={8} data-tour="kpis">
          <Figure label="Projekter" value={projects.length} href="/app/projekter" />
          <Figure label="Fælles" value={shared} href="/app/projekter" />
          <Figure label="Nye boliger" value={freshCount} href="/app/find" />
        </HStack>
      </HStack>

      <StartFromLink />

      <Grid columns={{ minWidth: 340, max: 2 }} gap={8}>
        <VStack gap={3} as="section" aria-labelledby="dash-projects">
          <HStack justify="between" vAlign="center" gap={3}>
            <Heading level={3} accessibilityLevel={2} id="dash-projects">Seneste projekter</Heading>
            {projects.length > 0 && <Button label={`Se alle ${projects.length}`} variant="ghost" size="sm" href="/app/projekter" endContent={<Icon icon={ArrowRight} size="sm" />} />}
          </HStack>
          {recent.length === 0 ? (
            <Card><EmptyState isCompact headingLevel={3} title="Ingen projekter endnu" description="Indsæt et link ovenfor. Projektet ligger her bagefter." /></Card>
          ) : (
            <Grid columns={{ minWidth: 240, max: 2 }} gap={4}>
              {recent.map((p, i) => {
                return (
                  <Link key={p.id} href={`/app/projekter/${p.id}`} aria-label={p.title} className="ni-gcard rise-in group flex flex-col rounded-[24px] p-1.5" style={{ "--i": 2 + i } as React.CSSProperties}>
                    <div className="relative aspect-[16/9] overflow-hidden rounded-[19px] bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image ? <img src={p.image} alt="" loading="lazy" className="photo-in h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(.23,1,.32,1)] group-hover:scale-[1.04]" /> : <span />}
                      <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
                        {p.verdict && <span className={`ni-chip-glass ni-tone-${p.verdict.split(":")[0]}`}>{p.verdict.split(":").slice(1).join(":") || p.verdict}</span>}
                        {p.shared && <span className="ni-chip-glass"><Users size={12} strokeWidth={2.2} />Fælles</span>}
                      </div>
                    </div>
                    <div className="px-2.5 pb-2 pt-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="truncate font-[family-name:var(--font-display)] text-[17px] font-semibold tracking-[-0.02em] text-slate-900">{p.title}</h3>
                        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-slate-900">{kr(p.price)}</span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-slate-500" suppressHydrationWarning>{p.owner === me ? "" : `${p.updatedBy.split(" ")[0]} · `}Rettet {ago(p.updatedAt)}</p>
                    </div>
                  </Link>
                );
              })}
            </Grid>
          )}
        </VStack>

        <VStack gap={3} as="section" aria-labelledby="dash-hits" data-tour="opportunities">
          <HStack justify="between" vAlign="center" gap={3}>
            <Heading level={3} accessibilityLevel={2} id="dash-hits">Nye fra søgeagenter</Heading>
            <Button label="Find boliger" variant="ghost" size="sm" href="/app/find" endContent={<Icon icon={ArrowRight} size="sm" />} />
          </HStack>
          <Card padding={hits.length ? 0 : 5}>
            {hits.length === 0 ? (
              <VStack gap={4} hAlign="start">
                <Text type="body" color="secondary" as="p">{agentCount ? "Ingen nye boliger siden sidst. Søgeagenterne kører hver dag." : "En søgeagent holder øje med nye boliger, der passer til jeres kriterier."}</Text>
                {!agentCount && <Button label="Opret søgeagent" variant="secondary" href="/app/find" icon={<Icon icon={Radar} />} />}
              </VStack>
            ) : (
              <List hasDividers>
                {hits.map((h) => (
                  <ListItem key={`${h.agentId}-${h.id}`} href={`/app/find/agenter/${h.agentId}`} label={h.address}
                    description={<span suppressHydrationWarning>{kr(h.price)}{h.area ? ` · ${h.area} m²` : ""}{h.signals[0] ? ` · ${h.signals[0]}` : ""} · {h.agent} · {ago(h.foundAt)}</span>}
                    endContent={<Icon icon="chevronRight" color="tertiary" />} />
                ))}
              </List>
            )}
          </Card>
        </VStack>
      </Grid>

      <VStack gap={3} as="nav" aria-label="Værktøjer">
        <Heading level={3} accessibilityLevel={2}>Værktøjer</Heading>
        <Grid columns={{ minWidth: 190, max: 5 }} gap={3}>
          {TOOLS.map(({ href, label, text, Icon: I }) => (
            <Link key={href} href={href} className="ni-gcard group flex flex-col rounded-[22px] p-4">
              <span className="ni-iconchip"><I size={18} strokeWidth={1.9} /></span>
              <span className="mt-4 text-[15px] font-semibold text-slate-900">{label}</span>
              <span className="mt-1 text-[13px] leading-snug text-slate-500">{text}</span>
            </Link>
          ))}
        </Grid>
      </VStack>
    </VStack>
  );
}

/** The main action: paste a link and the project is made. */
function StartFromLink() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const typed = useTyped(EXAMPLES);
  const submit = () => {
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(u)) { setErr("Indsæt hele linket, der starter med https://"); return; }
    router.push(`/app/projekter/ny?url=${encodeURIComponent(u)}`);
  };
  return (
    <section data-tour="start" aria-labelledby="start-h" className="ni-grain rise-in relative isolate overflow-hidden rounded-[28px] bg-[#2C9460] text-[#0F1311]" style={{ "--i": 1 } as React.CSSProperties}>
      <HeroCity anchor="xMaxYMin slice" className="ni-fade-left pointer-events-none absolute inset-y-0 right-0 hidden w-[52%] md:block" />
      <div className="relative max-w-[640px] px-6 py-8 sm:px-9 sm:py-10">
        <h2 id="start-h" className="text-[#0F1311] font-[family-name:var(--font-display)] text-[30px] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[40px]">Regn en ny bolig</h2>
        <p className="mt-2 max-w-[30rem] text-[16px] leading-relaxed text-[#0F1311]">Indsæt linket fra Boligsiden eller mæglerens side. Værdi, BBR, plantegning og leje hentes på under et minut.</p>
        <form className="mt-6 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label htmlFor="start-link" className="sr-only">Link til boligen</label>
          <div className={`flex h-[52px] min-w-0 items-center gap-2 rounded-full bg-[#FFFFFF]/90 px-5 shadow-[inset_0_1px_0_#fff,0_8px_24px_-12px_rgba(11,45,28,0.4)] sm:flex-1 ${err ? "ring-2 ring-[#B3261E]" : ""}`}>
            <Link2 size={17} className="shrink-0 text-[#0F1311]" aria-hidden />
            <input id="start-link" type="url" inputMode="url" autoComplete="off" value={url} onChange={(e) => { setUrl(e.target.value); setErr(null); }}
              placeholder={typed || "https://"} aria-invalid={!!err} aria-describedby={err ? "start-err" : undefined}
              className="min-w-0 flex-1 bg-transparent text-[16px] text-[#0F1311] outline-none placeholder:text-[#0F1311]" />
          </div>
          <button type="submit" className="inline-flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0F1311] px-6 text-[16px] font-semibold text-[#FFFFFF] transition-[transform,background-color] hover:bg-[#232826] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0F1311]/25">
            Opret projekt <ArrowRight size={17} aria-hidden />
          </button>
        </form>
        {err && <p id="start-err" role="alert" className="mt-2 inline-block rounded-full bg-[#FFFFFF]/85 px-3 py-1 text-[14px] font-medium text-[#B3261E]">{err}</p>}
      </div>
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
    <Link href={href} className="block min-w-0 no-underline">
      <VStack gap={1}>
        <Text type="supporting">{label}</Text>
        <Text type="display-3"><Ticker value={value} format={(n) => String(Math.round(n))} /></Text>
      </VStack>
    </Link>
  );
}
