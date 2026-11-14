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
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Badge } from "@astryxdesign/core/Badge";
import { Icon } from "@astryxdesign/core/Icon";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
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

const VERDICT_TONE: Record<string, "success" | "warning" | "error"> = { koeb: "success", forhandl: "warning", drop: "error" };
const SEG = ["#2F5D50", "#4F7F6F", "#7AA394", "#A6C4B8", "#C9DCD4"];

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
              <div key={p.id} className="ni-rise relative" style={{ ["--i" as string]: Math.min(i, 8) }}>
                <ClickableCard label={`Åbn ${p.address}`} href={`/app/projekter/${p.id}`} padding={0} height="100%" className="card-open overflow-hidden">
                  <AspectRatio ratio={16 / 9} fit="cover">
                    {p.image ? <img src={p.image} alt="" className="card-photo photo-in" loading="lazy" /> : <span />}
                  </AspectRatio>
                  <VStack gap={3} padding={4}>
                    <VStack gap={0.5}>
                      <Text type="label" maxLines={1}>{p.title}</Text>
                      <Text type="supporting" maxLines={1}>{p.address}</Text>
                    </VStack>
                    <Grid columns={3} gap={2}>
                      <Stat label="Pris" value={p.price ? tkr(p.price) : "–"} />
                      <Stat label="Værdi efter" value={p.stats?.value ? tkr(p.stats.value) : "–"} />
                      <Stat label="Cash flow" value={p.stats?.cashflow != null ? `${Math.round(p.stats.cashflow).toLocaleString("da-DK")} kr` : "–"} />
                    </Grid>
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      {p.verdict
                        ? <Badge variant={VERDICT_TONE[k ?? ""] ?? "neutral"} label={p.verdict.split(":").slice(1).join(":") || p.verdict} />
                        : <Badge variant="neutral" label="Ikke regnet færdig" />}
                      {need != null && k !== "drop" && <Badge variant={ok ? "success" : "neutral"} label={ok ? "Råd til" : `Mangler ${tkr(need - equity)}`} />}
                      {p.shared && <Badge variant="neutral" label="Fælles" icon={<Icon icon={Users} size="xsm" />} />}
                    </HStack>
                    <Text type="supporting">{p.updatedBy.split(" ")[0]} · {when(p.updatedAt)}</Text>
                  </VStack>
                </ClickableCard>
                {mine && (
                  <div className="absolute right-3 top-3 z-10 opacity-0 transition-opacity focus-within:opacity-100 [div:hover>&]:opacity-100 [@media(hover:none)]:opacity-100">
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <VStack gap={0}>
      <Text type="supporting" size="xsm">{label}</Text>
      <Text type="label" hasTabularNumbers maxLines={1}>{value}</Text>
    </VStack>
  );
}
