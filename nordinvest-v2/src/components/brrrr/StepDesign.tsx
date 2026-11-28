"use client";

/*
 * Arkitekt (trin 3), laid out like the plan step: one large stage and a glass side panel.
 * The stage shows the home's photos before and after (the main thing) or the plans side by side.
 * The panel holds the proposals: pick one, approve it, and the after pictures are made in its style.
 * While the architect works, the stage shows what it is doing, step by step, from its own stream.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ImageOff, ImagePlus, Loader2, PencilRuler, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, ROOM_LABEL, type Plan } from "@/lib/brrrr/floorplan";
import { hydrate, planKey, withOpenings, type Condition, type Design, type DesignOp, type Evaluated, type Visual } from "@/lib/brrrr/design";
import type { ArchEvent, ArchPhase } from "@/lib/brrrr/design-progress";
import type { Derived } from "@/lib/brrrr/model";
import { MAX_OWN_PHOTOS, type Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Missing } from "./parts";
import { DesignPlan, PlanLegend } from "./DesignPlan";
import { compress } from "./compress";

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

/** Small "Se mere" toggle: everything secondary lives here. */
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

/** The home's room photos: the listing's (never its drawings), then the member's own. */
export function roomPhotos(p: Project): string[] {
  const plans = new Set(p.listing.floorPlanImages);
  const listed = p.listing.images.filter((u) => /^https?:\/\//.test(u) && !plans.has(u) && !/schema\.org/.test(u));
  return Array.from(new Set([...listed, ...(p.photos ?? []).map((x) => x.url)]));
}

// ---------------------------------------------------------------- progress

type Run = { started: number; photos: string[]; planRead: boolean; thinking: boolean; phase: ArchPhase | null; titles: string[]; checking: boolean };
const STEPS: { key: string; label: string }[] = [
  { key: "fetch", label: "Henter fotos og plantegning" },
  { key: "reading", label: "Kobler fotos, døre og vinduer til rummene" },
  { key: "concept", label: "Lægger stil og materialer" },
  { key: "directions", label: "Skriver forslagene" },
  { key: "check", label: "Tjekker hvert forslag mod plantegningen" },
];
function stepOf(r: Run): number {
  if (r.checking) return 4;
  if (r.phase === "directions") return 3;
  if (r.phase === "concept") return 2;
  if (r.thinking || r.phase === "reading") return 1;
  return 0;
}
/** Progress from what has actually happened; inside a step it creeps with time, but never past the step. */
function pctOf(r: Run, now: number): number {
  const s = stepOf(r);
  const floor = [3, 12, 55, 62, 94][s], ceil = [10, 52, 60, 92, 99][s];
  if (s === 3) return Math.min(ceil, floor + r.titles.length * 9);
  if (s === 1) return Math.min(ceil, floor + ((now - r.started) / 1000 / 150) * (ceil - floor));
  return floor;
}
const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

function Progress({ run, fallback }: { run: Run; fallback: string[] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const step = stepOf(run);
  const pct = pctOf(run, now);
  const photos = run.photos.length ? run.photos : fallback.slice(0, 8);
  // The photo "under the loupe" moves along while the photos are being read.
  const look = step <= 1 && photos.length ? Math.floor((now - run.started) / 2400) % photos.length : -1;
  return (
    <div data-testid="arch-progress" aria-live="polite" className="flex h-full flex-col gap-5 p-4 sm:p-6">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[18px] font-semibold tracking-[-0.01em] text-slate-900">{STEPS[step].label}…</p>
          <p className="shrink-0 tabular-nums text-[13px] text-slate-500">{clock(now - run.started)} · typisk 2–3 min.</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Arkitektens fremskridt" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="grid content-start grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((u, i) => (
            <div key={u} className={clsx("relative overflow-hidden rounded-xl transition duration-500", i === look ? "ring-2 ring-emerald-500 ring-offset-2" : step > 1 ? "opacity-100" : "opacity-60")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
              {i === look && <span className="absolute inset-0 animate-pulse bg-emerald-500/10" aria-hidden />}
            </div>
          ))}
        </div>
        <ol className="space-y-2.5">
          {STEPS.map((s, i) => (
            <li key={s.key} className={clsx("flex items-start gap-2.5 text-[14px]", i > step ? "text-slate-400" : "text-slate-800")}>
              <span className={clsx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", i < step ? "bg-emerald-600 text-white" : i === step ? "bg-emerald-100 text-emerald-800" : "bg-slate-100")}>
                {i < step ? <Check size={12} strokeWidth={3} /> : i === step ? <Loader2 size={12} className="animate-spin" /> : null}
              </span>
              <span className="min-w-0">
                {s.label}
                {s.key === "fetch" && i < step && <span className="block text-[12px] text-slate-500">{run.photos.length} fotos{run.planRead ? " og plantegningen" : ""}</span>}
                {s.key === "directions" && run.titles.length > 0 && (
                  <ul className="mt-1 space-y-1">{run.titles.map((t) => <li key={t} className="ni-mint rounded-lg px-2.5 py-1.5 text-[13px] font-medium">{t}</li>)}</ul>
                )}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- before / after

/** The two pictures on top of each other, with a handle to drag between them. */
function Compare({ before, after, alt }: { before: string; after: string; alt: string }) {
  const [x, setX] = useState(50);
  return (
    <div data-testid="compare" className="relative h-full w-full select-none overflow-hidden bg-slate-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={`${alt} efter forslaget`} className="absolute inset-0 h-full w-full object-contain" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={before} alt={`${alt} i dag`} referrerPolicy="no-referrer" className="h-full w-full object-contain" />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.15)]" style={{ left: `${x}%` }}>
        <span className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-slate-900 shadow-lg">⇆</span>
      </div>
      <span className="absolute top-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-medium text-white">I dag</span>
      <span className="absolute top-3 right-3 rounded-full bg-emerald-700/90 px-2.5 py-1 text-[12px] font-medium text-white">Efter</span>
      <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Træk mellem i dag og efter"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
    </div>
  );
}

type Access = { higgsfield: string | null; reason: string | null; checker: boolean };
const AUTO = 4;

// ---------------------------------------------------------------- the step

export function StepDesign({ p, update, next, flush }: { p: Project; d: Derived; update: Update; next: () => void; flush: () => Promise<boolean> }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const design = p.design ?? null;
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(design?.approved?.id ?? design?.recommendedId ?? design?.directions[0]?.id ?? null);
  const photos = useMemo(() => roomPhotos(p), [p]);
  const [view, setView] = useState<"fotos" | "plan">("fotos");
  const [shown, setShown] = useState<string | null>(photos[0] ?? null);
  const stale = !!design && design.hash !== planKey(before);
  const dirs = useMemo(() => (design && !stale ? hydrate(design, before) : []), [design, before, stale]);
  useEffect(() => { if (dirs.length && !dirs.some((x) => x.id === sel)) setSel(design?.approved?.id ?? design?.recommendedId ?? dirs[0].id); }, [dirs, sel, design]);
  useEffect(() => { if (!shown || !photos.includes(shown)) setShown(photos[0] ?? null); }, [photos, shown]);
  const today = design ? withOpenings(before, design.reading) : before;
  const dir = dirs.find((x) => x.id === sel) ?? null;
  const approved = dirs.find((x) => x.id === design?.approved?.id) ?? null;
  const afterEdited = !!approved?.plan && !!p.plan.after && planKey(p.plan.after) !== planKey(approved.plan);

  const go = async () => {
    const started = Date.now();
    setRun({ started, photos: [], planRead: false, thinking: false, phase: null, titles: [], checking: false });
    setError(null);
    // The architect reads the saved project: the last edits go first.
    if (!(await flush())) { setRun(null); setError("Projektet kunne ikke gemmes. Prøv igen."); return; }
    let result: Design | null = null, fail: string | null = null;
    try {
      const res = await fetch(`/api/projekter/${p.id}/arkitekt?stream=1`, { method: "POST" });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        fail = j?.error ?? "Arkitekten blev ikke færdig. Prøv igen om lidt.";
      } else {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (value) buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
            if (!line) continue;
            let e: ArchEvent;
            try { e = JSON.parse(line) as ArchEvent; } catch { continue; }
            if (e.t === "photos") setRun((r) => r && { ...r, photos: e.urls, planRead: e.plan });
            else if (e.t === "thinking") setRun((r) => r && { ...r, thinking: true });
            else if (e.t === "progress") setRun((r) => r && { ...r, phase: e.phase ?? r.phase, titles: e.titles });
            else if (e.t === "checking") setRun((r) => r && { ...r, checking: true });
            else if (e.t === "done") result = e.design;
            else if (e.t === "error") fail = e.error;
          }
          if (done) break;
        }
      }
    } catch { fail = "Forbindelsen blev afbrudt. Prøv igen."; }
    setRun(null);
    if (!result) { setError(fail ?? "Arkitekten blev ikke færdig. Prøv igen om lidt."); return; }
    const nd = result;
    update((x) => ({ ...x, design: nd }));
    setSel(nd.recommendedId ?? nd.directions[0]?.id ?? null);
    setView("fotos");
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
        <div className="ni-pane rounded-[22px] p-5"><Missing text="Tegn eller læs plantegningen først. Arkitekten bygger videre på den." /></div>
        {nextBtn}
      </div>
    );
  }

  const ready = !!design && !stale && !run;
  return (
    <div className="space-y-4">
      <section data-testid="design-stage" className="relative overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-[0_18px_50px_-30px_rgba(15,19,17,0.35)] lg:h-[min(82dvh,920px)] lg:pr-[344px]">
        <div className="flex h-[62dvh] min-h-[440px] flex-col lg:h-full">
          {ready && (
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5">
              <div role="group" aria-label="Visning" className="inline-flex rounded-full bg-slate-100 p-1">
                {(["fotos", "plan"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                    className={clsx("rounded-full px-3.5 py-1.5 text-[13px] font-medium transition", view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                    {v === "fotos" ? "Før og efter" : "Plantegning"}
                  </button>
                ))}
              </div>
              <button type="button" onClick={go} className={clsx(btn.ghost, "text-[13px]")} title="Lav nye forslag"><RefreshCw size={14} /> <span className="hidden sm:inline">Lav igen</span></button>
            </div>
          )}
          <div className="min-h-0 flex-1">
            {run ? <Progress run={run} fallback={photos} />
              : !ready ? <Intro p={p} photos={photos} update={update} stale={stale} />
              : view === "plan" ? <PlanView dir={dir} today={today} />
              : <PhotoView p={p} design={design!} approved={approved} dir={dir} photos={photos} shown={shown} setShown={setShown} update={update} approve={approve} edited={afterEdited} />}
          </div>
        </div>

        <aside aria-label="Forslag" className="ni-pane m-3 flex flex-col rounded-[22px] lg:absolute lg:inset-y-0 lg:right-0 lg:m-3 lg:w-[320px]">
          {!ready ? (
            <div className="flex flex-1 flex-col gap-4 p-5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Arkitekten</p>
              <p className="text-[15px] leading-relaxed text-slate-800">
                {stale ? "Plantegningen er rettet, siden forslagene blev lavet. Lav nye, så de passer til planen." : "Tre til fire bud på boligen, fra nye overflader til en ny planløsning. Hvert bud tjekkes mod plantegningen, før du ser det. Bagefter kan du se rummene før og efter."}
              </p>
              <ul className="space-y-1 text-[13px] text-slate-600">
                <li>{photos.length} fotos af rummene{p.photos?.length ? ` (${p.photos.length} egne)` : ""}</li>
                <li>Tager typisk 2–3 minutter. Du kan følge med undervejs.</li>
              </ul>
              {!run && <button type="button" onClick={go} className={clsx(btn.primary, "w-full justify-center shadow-btn ring-1 ring-inset ring-white/10")}><PencilRuler size={16} strokeWidth={1.8} /> {stale ? "Lav nye forslag" : "Lav arkitektforslag"}</button>}
              {error && <p className="text-[14px] text-rose-700">{error}</p>}
            </div>
          ) : (
            <Proposals design={design!} dirs={dirs} sel={sel} setSel={setSel} dir={dir} today={today} approve={approve} />
          )}
        </aside>
      </section>
      {nextBtn}
    </div>
  );
}

// ---------------------------------------------------------------- stage views

function PlanView({ dir, today }: { dir: Evaluated | null; today: Plan }) {
  if (!dir) return null;
  const ok = dir.report.ok && !!dir.plan;
  const geo = dir.ops.some((o) => o.op !== "use");
  return (
    <div className="h-full overflow-auto bg-white p-3 sm:p-4">
      {ok ? (
        <>
          <div className="grid gap-3 xl:grid-cols-2">
            <figure className="min-w-0"><figcaption className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">I dag</figcaption><DesignPlan plan={today} mode="før" label="Plantegning i dag" /></figure>
            <figure className="min-w-0"><figcaption className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-emerald-800">{dir.title}</figcaption><DesignPlan plan={dir.plan!} before={today} mode="efter" label={`Plantegning efter forslaget ${dir.title}`} /></figure>
          </div>
          {geo && <div className="mt-2"><PlanLegend after /></div>}
        </>
      ) : (
        <div className="flex h-full items-center justify-center p-6 text-center text-[14px] text-slate-700"><p className="max-w-md"><b className="text-slate-900">Kan ikke bygges. </b>{dir.report.blocking[0]}</p></div>
      )}
    </div>
  );
}

/** Before any proposal: the photos the architect will read, and room for the member's own. */
function Intro({ p, photos, update, stale }: { p: Project; photos: string[]; update: Update; stale: boolean }) {
  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-4 sm:p-5">
      <p className="text-[14px] text-slate-600">{photos.length ? (stale ? "Fotos af rummene" : "Arkitekten læser plantegningen og disse fotos.") : "Annoncen har ingen fotos, vi kan hente. Læg dine egne ind, så kan arkitekten se rummene og lave før og efter."}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {photos.map((u) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={u} src={u} alt="Foto af boligen" referrerPolicy="no-referrer" loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
        ))}
        <Upload p={p} update={update} tile />
      </div>
    </div>
  );
}

function Upload({ p, update, tile }: { p: Project; update: Update; tile?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const left = MAX_OWN_PHOTOS - (p.photos?.length ?? 0);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setErr(null);
    for (const f of Array.from(files).slice(0, left)) {
      const c = await compress(f);
      if (!c) { setErr("Et foto kunne ikke læses."); continue; }
      const r = await fetch(`/api/projekter/${p.id}/fotos`, { method: "POST", headers: { "content-type": c.blob.type }, body: c.blob }).catch(() => null);
      const j = (await r?.json().catch(() => null)) as { ok?: boolean; photo?: { id: string; url: string; at: string }; error?: string } | null;
      if (!j?.ok || !j.photo) { setErr(j?.error ?? "Fotoet kunne ikke gemmes."); break; }
      const ph = j.photo;
      update((x) => ({ ...x, photos: [...(x.photos ?? []), ph] }));
    }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  if (left <= 0) return null;
  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" id="own-photos" onChange={(e) => add(e.target.files)} />
      <label htmlFor="own-photos" className={clsx("flex cursor-pointer items-center justify-center gap-1.5 text-[13px] font-medium text-slate-700 hover:text-slate-900", tile ? "aspect-[4/3] flex-col rounded-xl border border-dashed border-slate-300 bg-slate-50 px-1 text-center text-[12px] leading-tight hover:bg-slate-100" : "rounded-full border border-slate-200 px-3 py-1.5")}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} strokeWidth={1.8} />} {busy ? "Gemmer…" : "Tilføj egne fotos"}
      </label>
      {err && <p className="col-span-full text-[13px] text-rose-700">{err}</p>}
    </>
  );
}

function PhotoView({ p, design, approved, dir, photos, shown, setShown, update, approve, edited }: {
  p: Project; design: Design; approved: Evaluated | null; dir: Evaluated | null; photos: string[]; shown: string | null; setShown: (u: string) => void;
  update: Update; approve: (e: Evaluated) => void; edited: boolean;
}) {
  const [access, setAccess] = useState<Access | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/projekter/${p.id}/visualisering`).then((r) => r.json()).then((j: Access) => setAccess(j)).catch(() => setAccess({ higgsfield: null, reason: "Tjenesten kunne ikke nås.", checker: false })); }, [p.id]);
  const plan = approved?.plan ?? null;
  const rooms = (plan ?? p.plan.before ?? EMPTY_PLAN).rooms;
  const guess = (u: string) => design.reading.photos.filter((x) => x.url === u && x.roomId).sort((a, b) => b.confidence - a.confidence)[0]?.roomId ?? null;
  const roomOf = (u: string) => { const r = p.photoRooms?.[u] ?? guess(u); return r && rooms.some((x) => x.id === r) ? r : null; };
  const visOf = (u: string) => design.visuals.filter((v) => v.photoUrl === u).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
  const off = !!access && (!access.higgsfield || !access.checker);
  const cur = shown && photos.includes(shown) ? shown : photos[0] ?? null;
  const v = cur ? visOf(cur) : null;
  const room = cur ? roomOf(cur) : null;
  const isOwn = !!cur && (p.photos ?? []).some((x) => x.url === cur);

  const aspectOf = (url: string) => new Promise<number>((ok) => { const im = new Image(); im.onload = () => ok(im.naturalWidth / im.naturalHeight || 4 / 3); im.onerror = () => ok(4 / 3); im.referrerPolicy = "no-referrer"; im.src = url; });
  const make = async (urls: string[]) => {
    let d = design;
    setMsg(null);
    for (const u of urls) {
      const rid = roomOf(u);
      if (!rid) continue;
      setMaking(u); setShown(u);
      const res = await fetch(`/api/projekter/${p.id}/visualisering`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId: rid, photoUrl: u, aspect: await aspectOf(u), design: d }) }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { ok?: boolean; visual?: Visual; error?: string } | null;
      if (!j?.ok && j?.error) { setMsg(j.error); break; }
      const nv: Visual = { ...(j?.visual ?? { id: `vis-${rid}`, roomId: rid, camera: "", prompt: "", url: null, status: "fejl", reasons: ["Billedet blev ikke færdigt."], attempts: 0, provider: null, checkedBy: null, at: new Date().toISOString() }), photoUrl: u };
      d = { ...d, visuals: [...d.visuals.filter((x) => x.photoUrl !== u), nv] };
      const snap = d;
      update((x) => ({ ...x, design: snap }));
      if (nv.status === "blokeret") break;
    }
    setMaking(null);
  };
  const todo = photos.filter((u) => roomOf(u) && visOf(u)?.status !== "godkendt");
  const setRoom = (u: string, rid: string) => update((x) => ({ ...x, photoRooms: { ...(x.photoRooms ?? {}), [u]: rid } }));
  const removeOwn = async (u: string) => {
    const ph = (p.photos ?? []).find((x) => x.url === u);
    if (!ph) return;
    await fetch(`/api/projekter/${p.id}/fotos/${ph.id}`, { method: "DELETE" }).catch(() => null);
    update((x) => ({ ...x, photos: (x.photos ?? []).filter((y) => y.id !== ph.id), design: x.design ? { ...x.design, visuals: x.design.visuals.filter((y) => y.photoUrl !== u) } : x.design }));
  };

  if (!photos.length) return <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"><p className="max-w-sm text-[14px] text-slate-600">Ingen fotos af rummene endnu. Læg dine egne ind, så laver vi før og efter af dem.</p><Upload p={p} update={update} /></div>;

  // What sits under the big picture: the one next step for this photo.
  let action: React.ReactNode = null;
  if (!approved) {
    action = dir?.report.ok && dir.plan
      ? <span className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">Efterbilleder laves i stilen fra det forslag, du godkender. <button type="button" onClick={() => approve(dir)} className={clsx(btn.primary, "min-h-[36px] text-[13px]")}><Check size={15} /> Godkend {lc(dir.title)}</button></span>
      : <span className="text-[13px] text-slate-700">Vælg et forslag, der kan bygges, og godkend det. Så laver vi efterbilleder i dets stil.</span>;
  } else if (edited) {
    action = <span className="text-[13px] text-slate-700">Planen er rettet under Renovering. Godkend forslaget igen for at lave billeder.</span>;
  } else if (off) {
    action = <span className="inline-flex flex-wrap items-center gap-x-2 text-[13px] text-slate-700"><ImageOff size={15} strokeWidth={1.8} /> Efterbilleder er ikke slået til på serveren endnu. <More label="Hvorfor?"><p>{access?.higgsfield ? "Kontrollen af billederne mangler på serveren, og et billede vises aldrig ukontrolleret." : access?.reason}</p></More></span>;
  } else if (cur) {
    action = (
      <span className="flex flex-wrap items-center gap-2">
        <label className="text-[13px] text-slate-600" htmlFor="photo-room">Rummet på fotoet</label>
        <select id="photo-room" value={room ?? ""} onChange={(e) => setRoom(cur, e.target.value)} className="h-9 rounded-full border border-slate-200 bg-white px-3 text-[13px]">
          <option value="" disabled>Vælg rum</option>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button type="button" disabled={!room || !!making} onClick={() => make([cur])} className={clsx(btn.primary, "min-h-[36px] text-[13px]")}>
          {making === cur ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} strokeWidth={1.8} />} {v?.status === "godkendt" ? "Lav igen" : "Lav efterbillede"}
        </button>
        {todo.length > 1 && <button type="button" disabled={!!making} onClick={() => make(todo.slice(0, AUTO))} className={clsx(btn.secondary, "min-h-[36px] text-[13px]")}>Lav {Math.min(AUTO, todo.length)} på én gang</button>}
      </span>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1 bg-slate-900">
        {cur && (v?.status === "godkendt" && v.url
          ? <Compare key={cur + v.url} before={cur} after={v.url} alt={room ? nm(approved?.plan ?? p.plan.before ?? EMPTY_PLAN, room) : "Rummet"} />
          : (
            <div className="relative h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cur} alt="Rummet i dag" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
              <span className="absolute top-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-medium text-white">I dag</span>
              {making === cur && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 text-[14px] font-medium text-white"><Loader2 size={22} className="animate-spin" /> Laver efterbilledet og tjekker det mod planen…<span className="text-[12px] font-normal opacity-80">ca. 1 minut</span></div>}
              {v && v.status !== "godkendt" && making !== cur && <div className="absolute inset-x-3 bottom-3 rounded-xl bg-white/95 p-3 text-[13px] text-slate-700"><b className="text-slate-900">Efterbilledet blev holdt tilbage. </b>{v.reasons[0]}</div>}
            </div>
          ))}
        {isOwn && cur && <button type="button" onClick={() => removeOwn(cur)} aria-label="Fjern dit foto" className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-700 hover:text-rose-700"><Trash2 size={15} /></button>}
      </div>
      <div className="border-t border-slate-100 px-3 py-2.5">{action}{msg && <p className="mt-1 text-[13px] text-rose-700">{msg}</p>}</div>
      <div className="flex gap-2 overflow-x-auto border-t border-slate-100 px-3 py-2.5" role="group" aria-label="Fotos">
        {photos.map((u) => {
          const vv = visOf(u), r = roomOf(u);
          return (
            <button key={u} type="button" onClick={() => setShown(u)} aria-pressed={u === cur} aria-label={`Foto ${photos.indexOf(u) + 1}`}
              className={clsx("relative w-24 shrink-0 overflow-hidden rounded-lg text-left ring-offset-2 transition", u === cur ? "ring-2 ring-emerald-600" : "opacity-80 hover:opacity-100")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={vv?.status === "godkendt" && vv.url ? vv.url : u} alt="" referrerPolicy="no-referrer" loading="lazy" className="aspect-[4/3] w-full object-cover" />
              {vv?.status === "godkendt" && <span className="absolute top-1 right-1 rounded-full bg-emerald-700 px-1.5 text-[10px] font-semibold text-white">Efter</span>}
              <span className="block truncate px-1 py-0.5 text-[11px] text-slate-600">{r ? nm(approved?.plan ?? p.plan.before ?? EMPTY_PLAN, r) : "Intet rum"}</span>
            </button>
          );
        })}
        <div className="w-24 shrink-0"><Upload p={p} update={update} tile /></div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- side panel

function Proposals({ design, dirs, sel, setSel, dir, today, approve }: { design: Design; dirs: Evaluated[]; sel: string | null; setSel: (id: string) => void; dir: Evaluated | null; today: Plan; approve: (e: Evaluated) => void }) {
  const r = design.reading;
  const doors = r.openings.filter((o) => o.kind !== "vindue").length, wins = r.openings.filter((o) => o.kind === "vindue").length;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-[var(--g-edge)] p-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Udtryk</p>
        <p className="mt-1 line-clamp-3 text-[14px] leading-relaxed text-slate-900">{design.concept.expression}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={clsx("ni-pill", r.doorsKnown && "ni-pill-ok")}>{r.doorsKnown ? `${doors} døre` : "Døre ukendt"}</span>
          <span className={clsx("ni-pill", r.windowsKnown && "ni-pill-ok")}>{r.windowsKnown ? `${wins} vinduer` : "Vinduer ukendt"}</span>
          {design.status === "tilbageholdt" && <span className="ni-pill">Planen ændres ikke</span>}
        </div>
        {design.status === "tilbageholdt" && (
          <More label="Hvorfor?" className="mt-2">
            <p>Kilden er for usikker til en ny planløsning. Forslagene med nye overflader kan stadig bruges.</p>
            <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-slate-600">{design.withheld.map((w) => <li key={w}>{w}</li>)}</ul>
          </More>
        )}
      </div>
      <div role="radiogroup" aria-label="Forslag" className="space-y-1.5 p-3">
        {dirs.map((x) => {
          const changes = x.ops.filter((o) => o.op !== "use").length;
          const on = x.id === sel;
          return (
            <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => setSel(x.id)}
              style={on ? { background: "var(--g-active)", boxShadow: "var(--g-active-shadow), inset 0 0 0 1.5px var(--g-icon-on)" } : undefined}
              className="flex w-full flex-col items-start gap-0.5 rounded-2xl px-3.5 py-2.5 text-left transition hover:bg-white/60">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <span className={clsx("h-1.5 w-1.5 rounded-full", x.report.ok ? "bg-emerald-600" : "bg-slate-400")} aria-hidden />
                {x.id === design.approved?.id ? "Godkendt" : x.report.ok ? (x.id === design.recommendedId ? "Anbefalet" : "Kan bygges") : "Kan ikke bygges"}
                <span className="text-slate-400">· {changes ? `${changes} ændring${changes === 1 ? "" : "er"}` : "ingen vægge flyttes"}</span>
              </span>
              <span className="text-[14px] font-semibold leading-snug text-slate-900">{x.title}</span>
            </button>
          );
        })}
      </div>
      {dir && <Detail key={dir.id} dir={dir} today={today} design={design} approve={approve} />}
    </div>
  );
}

function Detail({ dir, today, design, approve }: { dir: Evaluated; today: Plan; design: Design; approve: (e: Evaluated) => void }) {
  const isApproved = design.approved?.id === dir.id;
  const ok = dir.report.ok && !!dir.plan;
  const conds = Array.from(new Set(dir.report.conditions.map((c) => c.kind)));
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto border-t border-[var(--g-edge)] p-4">
      {dir.idea && <p className="text-[14px] leading-relaxed text-slate-700">{dir.idea}</p>}
      {dir.buyerAppeal && <div className="ni-mint rounded-xl p-3"><p className="text-[12px] font-semibold">For en køber</p><p className="mt-0.5 text-[13px] leading-relaxed">{dir.buyerAppeal}</p></div>}
      {conds.length > 0 && <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-600">Afklares med: {conds.map((k) => <span key={k} className="ni-pill">{CONDITION[k]}</span>)}</p>}
      {ok && (isApproved
        ? <p className="ni-pill ni-pill-ok gap-1.5 !py-1.5 !text-[13px]"><Check size={14} /> Godkendt</p>
        : <button type="button" onClick={() => approve(dir)} className={clsx(btn.primary, "w-full justify-center shadow-btn ring-1 ring-inset ring-white/10")}><Check size={16} /> Godkend forslaget</button>)}
      {!ok && <p className="text-[13px] text-slate-700"><b className="text-slate-900">Kan ikke bygges. </b>{dir.report.blocking[0]}</p>}
      <More>
        {dir.ops.length > 0 && <Block title="Det ændres"><ul className="list-disc space-y-0.5 pl-5">{dir.ops.map((o, i) => <li key={i}>{opText(o, today, dir.plan)}</li>)}</ul></Block>}
        {dir.report.blocking.length > 1 && <Block title="Derfor kan det ikke bygges"><ul className="list-disc space-y-0.5 pl-5">{dir.report.blocking.map((b) => <li key={b}>{b}</li>)}</ul></Block>}
        {dir.quality && <Block title="Rum og lys"><p>{dir.quality}</p></Block>}
        {dir.finishes.length > 0 && <Block title="Materialer og indretning"><ul className="space-y-1">{dir.finishes.map((f, i) => <li key={i}><span className="font-medium text-slate-900">{f.roomId ? nm(today, f.roomId) : "Hele boligen"}: </span>{f.text}</li>)}</ul></Block>}
        {(design.concept.palette || design.concept.materials) && <Block title="Farver og materialer"><p>{[design.concept.palette, design.concept.materials].filter(Boolean).map((t) => t.replace(/\.+$/, "")).join(". ")}.</p></Block>}
        {dir.costWarning && <Block title="Pas på økonomien"><p>{dir.costWarning}</p></Block>}
        {dir.figures.length > 0 && <Block title="Tal"><ul className="space-y-0.5">{dir.figures.map((f, i) => <li key={i}>{f.label}: <b className="font-semibold text-slate-900">{f.value}</b> <span className="text-slate-500">({f.source})</span></li>)}</ul></Block>}
        {dir.report.conditions.length > 0 && <Block title="Skal afklares"><ul className="list-disc space-y-0.5 pl-5">{dir.report.conditions.map((c, i) => <li key={i}>{c.text}</li>)}</ul></Block>}
        {dir.critique && <Block title="Arkitektens forbehold"><p>{dir.critique}</p></Block>}
        <Block title="Kontrol af planen"><ul className="space-y-1 text-[13px]">{dir.report.checks.map((c) => <li key={c.key + c.text}><span className={clsx("font-semibold", c.status === "fejl" ? "text-rose-700" : c.status === "usikker" ? "text-amber-800" : "text-slate-900")}>{c.label}:</span> {c.text}</li>)}</ul></Block>
        {dir.report.uncertain.length > 0 && <Block title="Usikkert"><ul className="list-disc space-y-0.5 pl-5 text-[13px]">{dir.report.uncertain.map((u) => <li key={u}>{u}</li>)}</ul></Block>}
        {design.reading.missing.length > 0 && <Block title="Fremgår ikke af annoncen"><ul className="list-disc space-y-0.5 pl-5 text-[13px] text-slate-600">{design.reading.missing.map((m) => <li key={m}>{m}</li>)}</ul></Block>}
        <p className="text-[12px] text-slate-500">Aflæst {new Date(design.at).toLocaleDateString("da-DK")}. Døre og vinduer bruges kun, hvis de ligger på en væg i planen.</p>
      </More>
    </div>
  );
}
