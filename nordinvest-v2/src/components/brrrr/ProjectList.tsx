"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen, Plus, Trash2, Users } from "lucide-react";
import { Segmented } from "@/components/app/ui";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Icon } from "@astryxdesign/core/Icon";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { NumberInput as AxNumberInput } from "@astryxdesign/core/NumberInput";
import { clsx } from "@/lib/clsx";
import type { ProjectSummary } from "@/lib/brrrr/project";
import { Ticker, fmtKr } from "./Ticker";
import { AnalysisSheet } from "./AnalysisSheet";

const tkr = (n: number) => `${Math.round(n / 1000).toLocaleString("da-DK")} t.kr.`;
const mio = (n: number) => `${(n / 1e6).toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mio. kr`;
const when = (iso: string) => new Date(iso).toLocaleDateString("da-DK", { day: "numeric", month: "short" });
const EQ_KEY = "ni_equity";

const SEG = ["#17603A", "#2C9460", "#4CC283", "#9AD9B4", "#CDEBD8"];

const kind = (p: ProjectSummary) => p.verdict?.split(":")[0] ?? null;
/** Own money needed: the saved figure, or 20 % down + about 3 % costs when the project is not calculated yet. */
const cashNeed = (p: ProjectSummary) => p.stats?.peakCash ?? (p.price ? Math.round(p.price * 0.23) : null);
/** What stays in the home after the refinance (BRRRR); without a calculation, the whole down payment stays. */
const cashStays = (p: ProjectSummary) => p.stats?.cashLeft ?? cashNeed(p);

/**
 * Buy one after the other, best verdicts first: each purchase needs its peak
 * cash, and only the money left in after the refinance stays tied up.
 */
function chain(list: ProjectSummary[], equity: number) {
  const order = list.filter((p) => kind(p) !== "drop" && cashNeed(p) != null)
    .sort((a, b) => (kind(a) === "koeb" ? 0 : kind(a) === "forhandl" ? 1 : 2) - (kind(b) === "koeb" ? 0 : kind(b) === "forhandl" ? 1 : 2) || (cashStays(a)! - cashStays(b)!));
  let free = equity;
  const bought: { p: ProjectSummary; tied: number }[] = [];
  for (const p of order) {
    if (cashNeed(p)! > free) continue;
    const tied = Math.max(0, cashStays(p)!);
    free -= tied;
    bought.push({ p, tied });
  }
  return {
    bought, free,
    value: bought.reduce((a, b) => a + (b.p.stats?.value ?? b.p.price ?? 0), 0),
    cashflow: bought.reduce((a, b) => a + (b.p.stats?.cashflow ?? 0), 0),
    created: bought.reduce((a, b) => a + Math.max(0, b.p.stats?.equityCreated ?? 0), 0),
  };
}

export function ProjectList({ me, projects, drafts = [] }: { me: string; firstName: string; projects: ProjectSummary[]; drafts?: ProjectSummary[] }) {
  const [items, setItems] = useState(projects);
  const [tab, setTab] = useState<"alle" | "mine" | "faelles" | "raad">("alle");
  const [equity, setEquity] = useState(350_000);
  const [ask, setAsk] = useState<string | null>(null);
  const [view, setView] = useState<"kort" | "ark">("kort");
  const [draftItems, setDraftItems] = useState(drafts);
  const [failed, setFailed] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const router = useRouter();

  // The equity is a planning number per person: kept on this device, not on the server.
  useEffect(() => { try { const v = Number(localStorage.getItem(EQ_KEY)); if (v > 0) setEquity(v); } catch { /* private mode */ } }, []);
  const setEq = (v: number) => { setEquity(v); try { localStorage.setItem(EQ_KEY, String(v)); } catch { /* private mode */ } };

  const affordable = (p: ProjectSummary) => { const c = cashNeed(p); return c != null && c <= equity; };
  const list = useMemo(() => items.filter((p) => (tab === "mine" ? p.owner === me && !p.shared : tab === "faelles" ? p.shared : tab === "raad" ? affordable(p) && kind(p) !== "drop" : true)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, tab, me, equity]);
  const sim = useMemo(() => chain(items, equity), [items, equity]);
  const qualified = items.filter((p) => kind(p) === "koeb" || kind(p) === "forhandl").length;
  const pipeline = items.filter((p) => kind(p) !== "drop").reduce((a, p) => a + (p.price ?? 0), 0);

  // Gone from the screen at once; the server deletes one at a time in the background, so quick deletes never undo each other.
  const remove = (id: string) => {
    const gone = items.find((x) => x.id === id) ?? null, goneDraft = draftItems.find((x) => x.id === id) ?? null;
    setAsk(null); setFailed(null);
    setItems((xs) => xs.filter((x) => x.id !== id));
    setDraftItems((xs) => xs.filter((x) => x.id !== id));
    queue.current = queue.current.then(async () => {
      const r = await fetch(`/api/projekter/${id}`, { method: "DELETE" }).catch(() => null);
      if (r?.ok) { router.refresh(); return; }
      if (gone) setItems((xs) => [gone, ...xs]);
      if (goneDraft) setDraftItems((xs) => [goneDraft, ...xs]);
      setFailed((gone ?? goneDraft)?.title ?? "Projektet");
    });
  };

  const asked = items.find((x) => x.id === ask) ?? null;
  return (
    <VStack gap={6} padding={6} maxWidth={1080} className="mx-auto w-full">
      <HStack justify="between" vAlign="end" gap={4} wrap="wrap">
        <VStack gap={1} maxWidth={672}>
          <Heading level={1}>Projekter</Heading>
          <Text type="body" color="secondary" as="p">
            {items.length ? `${items.length} ${items.length === 1 ? "projekt" : "projekter"}${qualified ? `, ${qualified} med anbefalingen køb eller forhandl` : ""}${pipeline ? `. Samlet udbudspris ${mio(pipeline)}` : ""}.` : "Et projekt er én bolig, fra link til konklusion."}
          </Text>
        </VStack>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Segmented label="Visning" size="sm" value={view} onChange={setView} options={[{ id: "kort", label: "Kort" }, { id: "ark", label: "Regneark" }]} />
          <Button label="Nyt projekt" variant="primary" href="/app/projekter/ny" icon={<Icon icon={Plus} />} />
        </HStack>
      </HStack>

      {view === "ark" && <AnalysisSheet projects={items} drafts={draftItems} />}
      {view === "kort" && <>

      {items.length > 0 && (
        <Segmented label="Vis projekter" value={tab} onChange={setTab} size="sm"
          options={[{ id: "alle", label: `Alle (${items.length})` }, { id: "raad", label: `Råd til (${items.filter((p) => affordable(p) && kind(p) !== "drop").length})` }, { id: "mine", label: "Kun mine" }, { id: "faelles", label: "Fælles" }]} />
      )}

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Icon icon={FolderOpen} size="lg" />} title={items.length ? "Ingen projekter her" : "Ingen projekter endnu"}
            description={tab === "raad" ? "Ingen af projekterne passer til egenkapitalen. Hæv beløbet eller find billigere boliger." : "Indsæt et link til en bolig fra Boligsiden eller mæglerens side. Værdi, BBR og handler i området hentes med det samme."}
            actions={<Button label="Nyt projekt" variant="primary" href="/app/projekter/ny" icon={<Icon icon={Plus} />} />} />
        </Card>
      ) : (
        <Grid columns={{ minWidth: 280, max: 3 }} gap={4}>
          {list.map((p, i) => {
            const need = cashNeed(p);
            const ok = need != null && need <= equity;
            const mine = p.owner === me;
            const k = kind(p);
            return (
              <div key={p.id} className="ni-rise group relative" style={{ ["--i" as string]: Math.min(i, 8) }}>
                <Link href={`/app/projekter/${p.id}`} aria-label={`Åbn ${p.address}`} className="ni-gcard flex h-full flex-col rounded-[26px] p-2">
                  <div className="relative aspect-[16/10] overflow-hidden rounded-[20px] bg-slate-100">
                    {p.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={p.image} alt="" className="photo-in h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(.23,1,.32,1)] group-hover:scale-[1.04]" loading="lazy" />
                      : <span className="flex h-full items-center justify-center text-slate-400"><FolderOpen size={28} strokeWidth={1.5} /></span>}
                    <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                      <span className={clsx("ni-chip-glass", k && `ni-tone-${k}`)}>{p.verdict ? (p.verdict.split(":").slice(1).join(":") || p.verdict) : "Ikke regnet færdig"}</span>
                      {p.shared && <span className="ni-chip-glass"><Users size={12} strokeWidth={2.2} />Fælles</span>}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col px-2.5 pb-1.5 pt-3.5">
                    <h3 className="truncate font-[family-name:var(--font-display)] text-[19px] font-semibold tracking-[-0.02em] text-slate-900">{p.title}</h3>
                    <p className="truncate text-[14px] text-slate-500">{p.address}</p>
                    <dl className="ni-well mt-3.5 grid grid-cols-3 gap-2 rounded-[16px] px-3 py-2.5">
                      <Stat label="Pris" value={p.price ? tkr(p.price) : "–"} />
                      <Stat label="Værdi efter" value={p.stats?.value ? tkr(p.stats.value) : "–"} />
                      <Stat label="Cash flow/md." value={p.stats?.cashflow != null ? `${p.stats.cashflow > 0 ? "+" : ""}${Math.round(p.stats.cashflow).toLocaleString("da-DK")} kr` : "–"}
                        tone={p.stats?.cashflow == null ? undefined : p.stats.cashflow >= 0 ? "up" : "down"} />
                    </dl>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                      {need != null && k !== "drop"
                        ? <span className={clsx("ni-pill", ok ? "ni-pill-ok" : "")}>{ok ? "Råd til" : `Mangler ${tkr(need - equity)}`}</span>
                        : <span />}
                      <span className="truncate text-[12px] text-slate-500">{p.updatedBy.split(" ")[0]} · {when(p.updatedAt)}</span>
                    </div>
                  </div>
                </Link>
                {mine && (
                  <div className="absolute right-4 top-4 z-10 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                    <IconButton label={`Slet ${p.title}`} icon={<Icon icon={Trash2} />} variant="secondary" size="sm" onClick={() => setAsk(p.id)} />
                  </div>
                )}
              </div>
            );
          })}
        </Grid>
      )}

      <AlertDialog isOpen={!!asked} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Slet projektet?"
        description={`${asked?.title ?? "Projektet"}: plantegning, renovering og beregninger forsvinder. Det kan ikke fortrydes.`}
        actionLabel="Slet" cancelLabel="Fortryd" onAction={() => { if (asked) remove(asked.id); }} />

      {items.length > 0 && (
        <>
          <Card padding={6} aria-label="Kapital" className="ni-rise" style={{ ["--i" as string]: 6 }}>
            <HStack justify="between" vAlign="end" gap={4} wrap="wrap">
              <VStack gap={1} maxWidth={576}>
                <Heading level={3} accessibilityLevel={2}>Kapitalplan</Heading>
                <Text type="supporting" as="p">Hvor mange af projekterne egenkapitalen rækker til, når de købes ét ad gangen, og kapitalen frigøres ved omlægning.</Text>
              </VStack>
              <AxNumberInput label="Egenkapital" value={equity} onChange={(v) => setEq(Math.max(0, v ?? 0))} units="kr" min={0} step={10000} isIntegerOnly width={200}
                formatValue={(n) => Math.round(n).toLocaleString("da-DK")} />
            </HStack>

            {/* Where the money goes: one segment per home it buys, the rest free. */}
            <div className="mt-5 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${sim.bought.length} boliger binder ${fmtKr(equity - sim.free)}, ${fmtKr(Math.max(0, sim.free))} fri`}>
              {sim.bought.map((b, i) => (
                <span key={b.p.id} title={`${b.p.title}: ${fmtKr(b.tied)}`} className="h-full transition-[width] duration-700 ease-out" style={{ width: `${equity ? (b.tied / equity) * 100 : 0}%`, background: SEG[i % SEG.length] }} />
              ))}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div><dt className="text-[12px] text-slate-500">Boliger I kan købe</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={sim.bought.length} format={(n) => String(Math.round(n))} /> <span className="text-[13px] font-normal text-slate-400">af {items.filter((p) => kind(p) !== "drop").length}</span></dd></div>
              <div><dt className="text-[12px] text-slate-500">Samlet ejendomsværdi</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={sim.value} format={mio} /></dd></div>
              <div><dt className="text-[12px] text-slate-500">Cash flow i alt</dt><dd className={clsx("figure text-[20px]", sim.cashflow >= 0 ? "text-emerald-700" : "text-rose-700")}><Ticker value={sim.cashflow} format={(n) => `${Math.round(n).toLocaleString("da-DK")} kr/md.`} /></dd></div>
              <div><dt className="text-[12px] text-slate-500">Egenkapital tilbage</dt><dd className="figure text-[20px] text-slate-900"><Ticker value={Math.max(0, sim.free)} format={tkr} /></dd></div>
            </dl>
            {sim.bought.length > 0 && <p className="mt-3 text-[12px] text-slate-500">Rækkefølge: {sim.bought.map((b) => b.p.title).join(" → ")}. Projekter uden færdig beregning regnes med 20 % udbetaling og omkostninger.</p>}
          </Card>

        </>
      )}

      {/* Analyses not saved to the list: out of the way, gone by themselves after 14 days. */}
      </>}

      {failed && <p role="alert" className="mt-4 text-[14px] text-rose-700">{failed} kunne ikke slettes. Prøv igen.</p>}

      {draftItems.length > 0 && (
        <details className="group mt-8 border-t border-slate-200 pt-4">
          <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 text-[14px] text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
            Ikke gemte analyser ({draftItems.length}) <span className="text-[12px] text-slate-400">· slettes efter 14 dage uden ændringer</span>
          </summary>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {draftItems.map((p) => (
              <li key={p.id} className="flex items-center">
                <Link href={`/app/projekter/${p.id}`} className="flex min-h-[48px] min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50">
                  <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-slate-900">{p.title}</span><span className="block truncate text-[12px] text-slate-500">{p.address}</span></span>
                  <span className="shrink-0 text-[12px] text-slate-400">{when(p.updatedAt)}</span>
                </Link>
                <button type="button" aria-label={`Slet ${p.title}`} onClick={() => remove(p.id)} className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </VStack>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-slate-500">{label}</dt>
      <dd className={clsx("truncate text-[15px] font-semibold tabular-nums", tone === "up" ? "text-emerald-700" : tone === "down" ? "text-rose-700" : "text-slate-900")}>{value}</dd>
    </div>
  );
}
