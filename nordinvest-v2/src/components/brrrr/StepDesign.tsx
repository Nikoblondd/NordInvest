"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ImageOff, Loader2, PencilRuler, RefreshCw, Sparkles } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, ROOM_LABEL, type Plan } from "@/lib/brrrr/floorplan";
import { hydrate, planKey, withOpenings, type Condition, type Design, type DesignOp, type Evaluated, type Visual } from "@/lib/brrrr/design";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Missing, Panel } from "./parts";
import { DesignPlan, PlanLegend } from "./DesignPlan";

const nm = (p: Plan, id: string) => p.rooms.find((r) => r.id === id)?.name ?? id;
const lc = (s: string) => s.toLowerCase();

/** One operation in plain Danish. */
function opText(op: DesignOp, before: Plan, after: Plan | null): string {
  const a = after ?? before;
  switch (op.op) {
    case "use": return `${nm(before, op.roomId)} bliver ${lc(op.name ?? ROOM_LABEL[op.kind])}.`;
    case "merge": return `Væggen mellem ${lc(nm(before, op.a))} og ${lc(nm(before, op.b))} fjernes.`;
    case "split": return `${nm(before, op.roomId)} deles med en let væg. Den nye del bliver ${lc(op.newName ?? ROOM_LABEL[op.newKind])}.`;
    case "moveWall": return `Væggen mellem ${lc(nm(before, op.a))} og ${lc(nm(before, op.b))} flyttes.`;
    case "door": return `Ny dør på ${Math.round(op.width * 100)} cm mellem ${lc(nm(a, op.a))} og ${lc(nm(a, op.b))}.`;
    case "closeDoor": return "En dør lukkes.";
  }
}

const CONDITION: Record<Condition["kind"], string> = { statik: "Statiker", vådrum: "Vådrum", installationer: "VVS og el", myndighed: "Kommunen", forening: "Foreningen", redningsåbning: "Redningsåbning" };
const STAGES = ["Læser plantegningen", "Kobler fotos til rummene", "Vejer retningerne mod hinanden", "Tjekker planerne"];

/** Small "Se mere" toggle: everything secondary lives here, not on the page. */
function More({ label = "Se mere", children, className }: { label?: string; children: React.ReactNode; className?: string }) {
  return (
    <details className={clsx("group/more", className)}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium text-emerald-800 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        <span className="group-open/more:hidden">{label}</span><span className="hidden group-open/more:inline">Skjul</span>
      </summary>
      <div className="mt-3 space-y-4 text-[14px] leading-relaxed text-slate-700">{children}</div>
    </details>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><p className="text-[13px] font-semibold text-slate-900">{title}</p><div className="mt-1">{children}</div></div>;
}

export function StepDesign({ p, update, next, flush }: { p: Project; d: Derived; update: Update; next: () => void; flush: () => Promise<boolean> }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const design = p.design ?? null;
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(design?.approved?.id ?? design?.recommendedId ?? design?.directions[0]?.id ?? null);
  const stale = !!design && design.hash !== planKey(before);
  // Plans and checks are rebuilt here from the stored operations, never stored twice.
  const dirs = useMemo(() => (design && !stale ? hydrate(design, before) : []), [design, before, stale]);
  useEffect(() => { if (dirs.length && !dirs.some((x) => x.id === sel)) setSel(design?.approved?.id ?? design?.recommendedId ?? dirs[0].id); }, [dirs, sel, design]);
  const today = design ? withOpenings(before, design.reading) : before;
  const dir = dirs.find((x) => x.id === sel) ?? null;
  const approved = dirs.find((x) => x.id === design?.approved?.id) ?? null;
  const afterEdited = !!approved?.plan && !!p.plan.after && planKey(p.plan.after) !== planKey(approved.plan);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStage((s) => Math.min(STAGES.length - 1, s + 1)), 40_000);
    return () => clearInterval(t);
  }, [busy]);

  const run = async () => {
    setBusy(true); setStage(0); setError(null);
    // The architect reads the saved project: the last edits (e.g. "keep the layout") go first.
    if (!(await flush())) { setBusy(false); setError("Projektet kunne ikke gemmes. Prøv igen."); return; }
    const r = await fetch(`/api/projekter/${p.id}/arkitekt`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; design?: Design; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.design) { setError(j?.error ?? "Arkitekten blev ikke færdig. Prøv igen om lidt."); return; }
    const nd = j.design;
    update((x) => ({ ...x, design: nd }));
    setSel(nd.recommendedId ?? nd.directions[0]?.id ?? null);
  };

  const approve = (e: Evaluated) => {
    if (!e.plan || !design) return;
    const geometric = e.ops.some((o) => o.op !== "use");
    const wet = e.report.conditions.some((c) => c.kind === "vådrum"), kitchen = e.report.conditions.some((c) => c.kind === "installationer");
    update((x) => ({
      ...x,
      design: { ...design, approved: { id: e.id, at: new Date().toISOString(), hash: design.hash }, visuals: design.approved?.id === e.id ? design.visuals : [] },
      plan: { ...x.plan, keep: !geometric && e.ops.length === 0, after: e.plan },
      selection: { ...x.selection, movedBath: x.selection.movedBath || wet, movedKitchen: x.selection.movedKitchen || kitchen },
    }));
  };

  const nextBtn = (
    <div className="flex justify-end">
      <button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til renovering <ArrowRight size={16} /></button>
    </div>
  );

  if (!before.rooms.length) {
    return (
      <div className="space-y-5">
        <Panel><Missing text="Tegn eller læs plantegningen først. Arkitekten bygger videre på den." /></Panel>
        {nextBtn}
      </div>
    );
  }

  // Nothing run yet, running, or the plan changed since: one card, one action.
  if (!design || busy || stale) {
    return (
      <div className="space-y-5">
        <Panel>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            {busy ? (
              <div aria-live="polite">
                <p className="flex items-center gap-2 text-[16px] font-semibold text-slate-900"><Loader2 size={17} className="animate-spin" /> {STAGES[stage]}…</p>
                <p className="mt-1 text-[13px] text-slate-500">Tager 2–4 minutter.</p>
              </div>
            ) : (
              <p className="max-w-xl text-[15px] leading-relaxed text-slate-700">
                {stale ? "Plantegningen er rettet, siden forslagene blev lavet." : "Tre til fire bud på boligen, fra nye overflader til en ny planløsning. Hvert bud bliver tjekket mod plantegningen, før det vises."}
              </p>
            )}
            {!busy && <button type="button" onClick={run} className={clsx(btn.primary, "shrink-0 shadow-btn ring-1 ring-inset ring-white/10")}><PencilRuler size={16} strokeWidth={1.8} /> {stale ? "Lav nye forslag" : "Lav arkitektforslag"}</button>}
          </div>
          {error && <p className="mt-3 text-[14px] text-rose-700">{error}</p>}
        </Panel>
        {nextBtn}
      </div>
    );
  }

  const r = design.reading;
  const doors = r.openings.filter((o) => o.kind !== "vindue").length, wins = r.openings.filter((o) => o.kind === "vindue").length;
  const bound = r.photos.filter((x) => x.roomId);

  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 max-w-3xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Udtryk</p>
            <p className="mt-1 text-[16px] leading-relaxed text-slate-900 [text-wrap:pretty]">{design.concept.expression}</p>
          </div>
          <button type="button" onClick={run} className={clsx(btn.ghost, "shrink-0 text-[13px]")} title="Lav nye forslag"><RefreshCw size={14} /> <span className="hidden sm:inline">Lav igen</span></button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className={clsx("ni-pill", r.doorsKnown && "ni-pill-ok")}>{r.doorsKnown ? `${doors} døre` : "Døre ukendt"}</span>
          <span className={clsx("ni-pill", r.windowsKnown && "ni-pill-ok")}>{r.windowsKnown ? `${wins} vinduer` : "Vinduer ukendt"}</span>
          <span className={clsx("ni-pill", bound.length > 0 && "ni-pill-ok")}>{bound.length} fotos</span>
          {design.status === "tilbageholdt" && <span className="ni-pill">Planen ændres ikke</span>}
        </div>
        <More label="Se aflæsning" className="mt-3">
          {design.status === "tilbageholdt" && (
            <Block title="Derfor ændres planen ikke">
              <p>Kilden er for usikker til en ny planløsning. Forslagene med nye overflader kan stadig bruges.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-slate-600">{design.withheld.map((w) => <li key={w}>{w}</li>)}</ul>
            </Block>
          )}
          {(design.concept.palette || design.concept.materials) && (
            <Block title="Farver og materialer"><p>{[design.concept.palette, design.concept.materials].filter(Boolean).map((t) => t.replace(/\.+$/, "")).join(". ")}.</p></Block>
          )}
          {bound.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {bound.map((ph) => (
                <figure key={ph.url} className="w-36 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph.url} alt={`${nm(before, ph.roomId!)} i dag`} referrerPolicy="no-referrer" loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  <figcaption className="mt-1 text-[12px] leading-snug text-slate-600"><b className="font-semibold text-slate-900">{nm(before, ph.roomId!)}</b> · {ph.camera}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {r.fixtures.length > 0 && <Block title="Faste elementer"><p>{r.fixtures.map((f) => `${f.kind} i ${lc(nm(before, f.roomId))}`).join(", ")}.</p></Block>}
          {r.missing.length > 0 && <Block title="Fremgår ikke af annoncen"><ul className="list-disc space-y-0.5 pl-5 text-[13px] text-slate-600">{r.missing.map((m) => <li key={m}>{m}</li>)}</ul></Block>}
          <p className="text-[12px] text-slate-500">Aflæst {new Date(design.at).toLocaleDateString("da-DK")}. Døre og vinduer bruges kun, hvis de ligger på en væg i planen.</p>
        </More>
      </Panel>

      {dirs.length > 0 && (
        <div role="tablist" aria-label="Forslag" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {dirs.map((x) => {
            const changes = x.ops.filter((o) => o.op !== "use").length;
            return (
              <button key={x.id} type="button" role="tab" aria-selected={x.id === sel} onClick={() => setSel(x.id)}
                style={x.id === sel ? { background: "var(--g-active)", boxShadow: "var(--g-active-shadow), inset 0 0 0 1.5px var(--g-icon-on)" } : undefined}
                className="ni-dir flex w-[230px] shrink-0 flex-col items-start gap-1 rounded-2xl border border-slate-200 bg-white p-4 text-left">
                <span className="flex items-center gap-1.5 text-[12px] font-medium text-slate-600">
                  <span className={clsx("h-2 w-2 rounded-full", x.report.ok ? "bg-emerald-600" : "bg-slate-400")} aria-hidden />
                  {x.id === design.approved?.id ? "Godkendt" : x.report.ok ? (x.id === design.recommendedId ? "Anbefalet" : "Kan bygges") : "Kan ikke bygges"}
                </span>
                <span className="text-[15px] font-semibold leading-snug text-slate-900">{x.title}</span>
                <span className="text-[12px] text-slate-500">{changes ? `${changes} ændring${changes === 1 ? "" : "er"} i planen` : "Ingen vægge flyttes"}</span>
              </button>
            );
          })}
        </div>
      )}
      {dir && <DirectionView key={dir.id} dir={dir} today={today} design={design} approve={approve} />}

      {approved?.plan && <Visuals p={p} design={design} approved={approved} update={update} edited={afterEdited} />}

      {nextBtn}
    </div>
  );
}

function DirectionView({ dir, today, design, approve }: { dir: Evaluated; today: Plan; design: Design; approve: (e: Evaluated) => void }) {
  const geo = dir.ops.some((o) => o.op !== "use");
  const isApproved = design.approved?.id === dir.id;
  const ok = dir.report.ok && !!dir.plan;
  const conds = Array.from(new Set(dir.report.conditions.map((c) => c.kind)));
  return (
    <article className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-slate-900 [text-wrap:balance]">{dir.title}</h3>
          {dir.idea && <p className="mt-1 text-[15px] leading-relaxed text-slate-700">{dir.idea}</p>}
        </div>
        {ok && (isApproved
          ? <span className="ni-pill ni-pill-ok gap-1.5 !py-1.5 !text-[13px]"><Check size={14} /> Godkendt</span>
          : <button type="button" onClick={() => approve(dir)} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}><Check size={16} /> Godkend forslaget</button>)}
      </header>

      {ok ? (
        <div>
          <div className="grid gap-3 lg:grid-cols-2">
            <figure className="min-w-0"><figcaption className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">I dag</figcaption><DesignPlan plan={today} mode="før" label="Plantegning i dag" /></figure>
            <figure className="min-w-0"><figcaption className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-emerald-800">Forslag</figcaption><DesignPlan plan={dir.plan!} before={today} mode="efter" label={`Plantegning efter forslaget ${dir.title}`} /></figure>
          </div>
          {geo && <div className="mt-2"><PlanLegend after /></div>}
        </div>
      ) : (
        <p className="text-[14px] text-slate-700"><span className="font-semibold text-slate-900">Kan ikke bygges. </span>{dir.report.blocking[0]}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {dir.ops.length > 0 && (
          <Block title="Det ændres">
            <ul className="list-disc space-y-0.5 pl-5 text-[14px] text-slate-700">{dir.ops.map((o, i) => <li key={i}>{opText(o, today, dir.plan)}</li>)}</ul>
          </Block>
        )}
        <div className="space-y-3">
          {dir.buyerAppeal && <div className="ni-mint rounded-xl p-4"><p className="text-[13px] font-semibold">For en køber</p><p className="mt-0.5 text-[14px] leading-relaxed">{dir.buyerAppeal}</p></div>}
          {conds.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-slate-600">Skal afklares med: {conds.map((k) => <span key={k} className="ni-pill">{CONDITION[k]}</span>)}</p>
          )}
        </div>
      </div>

      <More>
        {dir.report.blocking.length > 1 && <Block title="Derfor kan det ikke bygges"><ul className="list-disc space-y-0.5 pl-5">{dir.report.blocking.map((b) => <li key={b}>{b}</li>)}</ul></Block>}
        {dir.quality && <Block title="Rum og lys"><p>{dir.quality}</p></Block>}
        {dir.finishes.length > 0 && (
          <Block title="Materialer og indretning">
            <ul className="space-y-1">{dir.finishes.map((f, i) => <li key={i}><span className="font-medium text-slate-900">{f.roomId ? nm(today, f.roomId) : "Hele boligen"}: </span>{f.text}</li>)}</ul>
          </Block>
        )}
        {dir.costWarning && <Block title="Pas på økonomien"><p>{dir.costWarning}</p></Block>}
        {dir.figures.length > 0 && <Block title="Tal"><ul className="space-y-0.5">{dir.figures.map((f, i) => <li key={i}>{f.label}: <b className="font-semibold text-slate-900">{f.value}</b> <span className="text-slate-500">({f.source})</span></li>)}</ul></Block>}
        {dir.report.conditions.length > 0 && <Block title="Skal afklares"><ul className="list-disc space-y-0.5 pl-5">{dir.report.conditions.map((c, i) => <li key={i}>{c.text}</li>)}</ul></Block>}
        {dir.critique && <Block title="Arkitektens forbehold"><p>{dir.critique}</p></Block>}
        <Block title="Kontrol af planen">
          <ul className="space-y-1 text-[13px]">
            {dir.report.checks.map((c) => <li key={c.key + c.text}><span className={clsx("font-semibold", c.status === "fejl" ? "text-rose-700" : c.status === "usikker" ? "text-amber-800" : "text-slate-900")}>{c.label}:</span> {c.text}</li>)}
          </ul>
        </Block>
        {dir.report.uncertain.length > 0 && <Block title="Usikkert"><ul className="list-disc space-y-0.5 pl-5 text-[13px]">{dir.report.uncertain.map((u) => <li key={u}>{u}</li>)}</ul></Block>}
      </More>
    </article>
  );
}

type Access = { higgsfield: string | null; reason: string | null; checker: boolean };
const MAX_ROOMS = 4;

function Visuals({ p, design, approved, update, edited }: { p: Project; design: Design; approved: Evaluated; update: Update; edited: boolean }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/projekter/${p.id}/visualisering`).then((r) => r.json()).then((j: Access) => setAccess(j)).catch(() => setAccess({ higgsfield: null, reason: "Tjenesten kunne ikke nås.", checker: false })); }, [p.id]);
  // Rooms of the approved plan with a photo bound to them: those are the camera angles we can show.
  const rooms = useMemo(() => approved.plan!.rooms.filter((r) => design.reading.photos.some((x) => x.roomId === r.id)).slice(0, MAX_ROOMS), [approved.plan, design.reading.photos]);
  const vis = (id: string) => design.visuals.find((v) => v.roomId === id) ?? null;
  const off = !!access && (!access.higgsfield || !access.checker);
  const photoOf = (id: string) => design.reading.photos.filter((x) => x.roomId === id).sort((a, b) => b.confidence - a.confidence)[0];

  const aspectOf = (url: string) => new Promise<number>((ok) => { const im = new Image(); im.onload = () => ok(im.naturalWidth / im.naturalHeight || 4 / 3); im.onerror = () => ok(4 / 3); im.referrerPolicy = "no-referrer"; im.src = url; });
  const runAll = async () => {
    let cur = design;
    // Only rooms without a kept picture: a re-run never pays twice for an image that already passed.
    for (const r of rooms.filter((x) => vis(x.id)?.status !== "godkendt")) {
      setRunning(r.id);
      const photo = photoOf(r.id);
      const aspect = photo ? await aspectOf(photo.url) : 4 / 3;
      const res = await fetch(`/api/projekter/${p.id}/visualisering`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId: r.id, aspect, design: cur }) }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { ok?: boolean; visual?: Visual; error?: string } | null;
      const v: Visual = j?.visual ?? { id: `vis-${r.id}`, roomId: r.id, photoUrl: photo?.url ?? "", camera: photo?.camera ?? "", prompt: "", url: null, status: "fejl", reasons: [j?.error ?? "Billedet blev ikke færdigt."], attempts: 0, provider: null, checkedBy: null, at: new Date().toISOString() };
      cur = { ...cur, visuals: [...cur.visuals.filter((x) => x.roomId !== r.id), v] };
      const snap = cur;
      update((x) => ({ ...x, design: snap }));
      if (v.status === "blokeret") break;
    }
    setRunning(null);
  };
  const todo = rooms.filter((x) => vis(x.id)?.status !== "godkendt").length;

  return (
    <Panel title="Efterbilleder" action={!off && todo > 0 && !edited ? <button type="button" onClick={runAll} disabled={!!running} className={clsx(btn.secondary, "text-[13px]")}>{running ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} strokeWidth={1.8} />} Lav efterbilleder</button> : null}>
      {edited && <p className="text-[14px] text-slate-700">Planen er rettet under Renovering. Godkend forslaget igen for at lave billeder.</p>}
      {off && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-slate-700">
          <span className="inline-flex items-center gap-1.5"><ImageOff size={15} strokeWidth={1.8} /> Efterbilleder er ikke slået til endnu.</span>
          <More label="Hvorfor?"><p>{access?.higgsfield ? "Kontrollen af billederne mangler på serveren, og et billede vises aldrig ukontrolleret." : access?.reason}</p></More>
        </div>
      )}
      {!rooms.length && <p className="text-[14px] text-slate-700">Ingen af annoncens fotos kan kobles sikkert til et rum.</p>}
      {rooms.length > 0 && (
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {rooms.map((r) => {
            const v = vis(r.id);
            const photo = photoOf(r.id);
            return (
              <section key={r.id} className="min-w-0">
                <div className="grid grid-cols-2 gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} referrerPolicy="no-referrer" loading="lazy" alt={`${r.name} i dag`} className="aspect-[4/3] w-full rounded-lg object-cover" />
                  {v?.status === "godkendt" && v.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={v.url} loading="lazy" alt={`${r.name} efter forslaget, samme vinkel`} className="aspect-[4/3] w-full rounded-lg object-cover" />
                  ) : (
                    <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-lg bg-slate-100 p-3 text-center text-[13px] text-slate-600">
                      {running === r.id ? <><Loader2 size={17} className="animate-spin" /> Laver billedet…</> : v ? <><ImageOff size={17} strokeWidth={1.8} /> Holdt tilbage</> : <><ImageOff size={17} strokeWidth={1.8} /> Ikke lavet</>}
                    </div>
                  )}
                </div>
                <p className="mt-1.5 text-[13px] text-slate-600"><b className="font-semibold text-slate-900">{r.name}</b> · i dag og efter, samme vinkel</p>
                {v && v.status !== "godkendt" && v.reasons.length > 0 && <More label="Hvorfor?" className="mt-1"><p>{v.reasons.join(" ")}</p></More>}
              </section>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

