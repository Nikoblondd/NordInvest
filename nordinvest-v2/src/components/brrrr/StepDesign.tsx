"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CircleHelp, ImageOff, Loader2, PencilRuler, RefreshCw, ShieldCheck, Sparkles, X } from "lucide-react";
import { btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, ROOM_LABEL, type Plan } from "@/lib/brrrr/floorplan";
import { planKey, withOpenings, type Design, type DesignOp, type Evaluated, type Visual } from "@/lib/brrrr/design";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { Missing, Panel, Source } from "./parts";
import { DesignPlan, PlanLegend } from "./DesignPlan";

const nm = (p: Plan, id: string) => p.rooms.find((r) => r.id === id)?.name ?? id;
const lc = (s: string) => s.toLowerCase();

/** One operation in plain Danish, for the list of key changes. */
function opText(op: DesignOp, before: Plan, after: Plan | null): string {
  const a = after ?? before;
  switch (op.op) {
    case "use": return `${nm(before, op.roomId)} bruges som ${lc(op.name ?? ROOM_LABEL[op.kind])}.`;
    case "merge": return `Væggen mellem ${lc(nm(before, op.a))} og ${lc(nm(before, op.b))} fjernes${op.kind ? `, så de bliver ét ${lc(ROOM_LABEL[op.kind])}` : ""}.`;
    case "split": return `${nm(before, op.roomId)} deles med en ny let væg. Den nye del bliver ${lc(op.newName ?? ROOM_LABEL[op.newKind])}.`;
    case "moveWall": return `Væggen mellem ${lc(nm(before, op.a))} og ${lc(nm(before, op.b))} flyttes.`;
    case "door": return `Ny dør (${Math.round(op.width * 100)} cm) mellem ${lc(nm(a, op.a))} og ${lc(nm(a, op.b))}.`;
    case "closeDoor": return "En eksisterende dør lukkes.";
  }
}

const STAGES = ["Læser plantegningen og døre og vinduer", "Binder fotos til rum og kameravinkler", "Overvejer flere retninger og udfordrer den første", "Kontrollerer geometrien i kode"];

export function StepDesign({ p, d, update, next }: { p: Project; d: Derived; update: Update; next: () => void }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const design = p.design ?? null;
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(design?.approved?.id ?? design?.recommendedId ?? design?.directions[0]?.id ?? null);
  useEffect(() => { if (design && !design.directions.some((x) => x.id === sel)) setSel(design.approved?.id ?? design.recommendedId ?? design.directions[0]?.id ?? null); }, [design, sel]);
  const stale = !!design && design.hash !== planKey(before);
  const estimated = /anslået/i.test(before.note ?? "");
  const today = design ? withOpenings(before, design.reading) : before;
  const dir = design?.directions.find((x) => x.id === sel) ?? null;
  const approved = design?.directions.find((x) => x.id === design?.approved?.id) ?? null;
  const afterEdited = !!approved?.plan && !!p.plan.after && planKey(p.plan.after) !== planKey(approved.plan);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStage((s) => Math.min(STAGES.length - 1, s + 1)), 35_000);
    return () => clearInterval(t);
  }, [busy]);

  const run = async () => {
    setBusy(true); setStage(0); setError(null);
    const r = await fetch(`/api/projekter/${p.id}/arkitekt`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; design?: Design; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.design) { setError(j?.error ?? (r?.status === 504 ? "Arkitekten nåede ikke at blive færdig. Prøv igen." : "Arkitekten svarede ikke. Prøv igen.")); return; }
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
      plan: { ...x.plan, keep: !geometric && e.ops.length === 0 ? true : false, after: e.plan },
      selection: { ...x.selection, movedBath: x.selection.movedBath || wet, movedKitchen: x.selection.movedKitchen || kitchen },
    }));
  };

  if (!before.rooms.length) {
    return (
      <Panel title="Arkitektforslag">
        <Missing text="Planen er ikke tegnet endnu. Arkitekten arbejder ud fra dagens plan, så læs eller tegn rummene i trinnet Plantegning først." />
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <Panel title="Arkitekt og visualisering" action={design && !busy ? <button type="button" onClick={run} className={clsx(btn.ghost, "text-[13px]")}><RefreshCw size={14} /> Lav forslaget igen</button> : null}>
        {!design && !busy && (
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
            <div className="max-w-2xl space-y-2 text-[15px] leading-relaxed text-slate-700">
              <p>Arkitekten læser annoncens plantegning og fotos sammen med jeres plan, aflæser døre, vinduer og faste installationer og overvejer flere retninger: fra overflader og lys uden at flytte vægge til en ny planløsning.</p>
              <p className="text-[14px] text-slate-600">Hvert forslag bygges og kontrolleres i kode: omrids, rumgrænser, adgang, døre, vinduer og mål. Et forslag med fejl vises ikke som plantegning.</p>
            </div>
            <button type="button" onClick={run} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}><PencilRuler size={16} /> Lav arkitektforslag</button>
          </div>
        )}
        {busy && (
          <div className="space-y-2" aria-live="polite">
            <p className="flex items-center gap-2 text-[15px] font-medium text-slate-900"><Loader2 size={16} className="animate-spin" /> {STAGES[stage]}…</p>
            <p className="text-[13px] text-slate-500">Det tager typisk 1–4 minutter. Lad siden stå åben.</p>
          </div>
        )}
        {error && <p className="mt-3 text-[14px] text-rose-700">{error}</p>}
        {design && !busy && (
          <div className="space-y-3">
            {stale && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[14px] text-amber-950"><AlertTriangle size={15} /> <span className="min-w-0 flex-1">Dagens plan er rettet, efter forslaget blev lavet. Forslaget passer ikke længere og kan ikke godkendes.</span><button type="button" onClick={run} className={clsx(btn.secondary, "min-h-[34px] px-2.5 text-[13px]")}>Lav det igen</button></div>}
            {design.concept.expression && <p className="max-w-3xl text-[15px] leading-relaxed text-slate-800"><span className="font-semibold text-slate-900">Udtryk: </span>{design.concept.expression}{design.concept.palette ? ` Farver: ${design.concept.palette.replace(/\.+$/, "")}.` : ""}{design.concept.materials ? ` Materialer: ${design.concept.materials.replace(/\.+$/, "")}.` : ""}</p>}
            <SourceSummary design={design} plan={before} estimated={estimated} />
          </div>
        )}
      </Panel>

      {design && !busy && design.status === "tilbageholdt" && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
          <p className="flex items-center gap-2 text-[16px] font-semibold text-amber-950"><ShieldCheck size={17} /> Ny planløsning er holdt tilbage</p>
          <p className="mt-1 max-w-3xl text-[14px] text-amber-950/90">Kilden er ikke god nok til at vise en ændret plantegning, der kan stoles på. Forslagene uden vægændringer kan stadig bruges.</p>
          <ul className="mt-3 space-y-1.5 text-[14px] text-amber-950">
            {design.withheld.map((w) => <li key={w} className="flex gap-2"><X size={14} className="mt-1 shrink-0" />{w}</li>)}
          </ul>
        </section>
      )}

      {design && !busy && design.directions.length > 0 && (
        <>
          <div role="tablist" aria-label="Retninger" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {design.directions.map((x) => (
              <button key={x.id} type="button" role="tab" aria-selected={x.id === sel} onClick={() => setSel(x.id)}
                className={clsx("flex min-w-[220px] shrink-0 flex-col items-start gap-1.5 rounded-2xl border p-4 text-left transition-colors", x.id === sel ? "border-[#17603A] bg-[#DDF2E5] text-[#0F1311]" : "border-slate-200 bg-white text-slate-900 hover:border-slate-300")}>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-semibold", x.report.ok ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900")}>{x.report.ok ? "Kan bygges" : "Blokeret"}</span>
                  {x.id === design.recommendedId && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">Anbefalet</span>}
                  {x.id === design.approved?.id && <span className="rounded-full bg-[#17603A] px-2 py-0.5 text-[11px] font-semibold text-white">Godkendt</span>}
                </span>
                <span className="text-[15px] font-semibold leading-snug">{x.title}</span>
                <span className={clsx("text-[12px]", x.id === sel ? "text-[#0F1311]/70" : "text-slate-500")}>{x.ops.filter((o) => o.op !== "use").length ? `${x.ops.length} ændring${x.ops.length === 1 ? "" : "er"} i planen` : "Ingen vægge flyttes"}</span>
              </button>
            ))}
          </div>
          {dir && <DirectionView key={dir.id} dir={dir} today={today} design={design} stale={stale} approve={approve} />}
        </>
      )}

      {design && approved?.plan && !busy && (
        <Visuals p={p} design={design} approved={approved} update={update} stale={stale} edited={afterEdited} />
      )}

      <div className="flex justify-end">
        <button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til renovering <ArrowRight size={16} /></button>
      </div>
      {d.area == null && <p className="text-right text-[12px] text-slate-500">BBR-arealet mangler, så målene kan ikke kontrolleres mod det.</p>}
    </div>
  );
}

function SourceSummary({ design, plan, estimated }: { design: Design; plan: Plan; estimated: boolean }) {
  const r = design.reading;
  const doors = r.openings.filter((o) => o.kind !== "vindue").length, wins = r.openings.filter((o) => o.kind === "vindue").length;
  const bound = r.photos.filter((x) => x.roomId);
  return (
    <details className="group rounded-xl border border-slate-200 bg-white/60">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[14px] text-slate-700">
        <span className="font-semibold text-slate-900">Det har arkitekten aflæst</span>
        <Known ok={r.doorsKnown} text={r.doorsKnown ? `${doors} døre og åbninger` : "Døre ikke aflæst"} />
        <Known ok={r.windowsKnown} text={r.windowsKnown ? `${wins} vinduer` : "Vinduer ikke aflæst"} />
        <Known ok={bound.length > 0} text={`${bound.length} fotos bundet til rum`} />
        {estimated && <Known ok={false} text="Planen er anslået" />}
        <span className="ml-auto text-[13px] text-slate-500 group-open:hidden">Vis</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-4 py-3 text-[14px] text-slate-700">
        {r.fixtures.length > 0 && <p><span className="font-medium text-slate-900">Faste elementer: </span>{r.fixtures.map((f) => `${f.kind} i ${lc(nm(plan, f.roomId))}${f.note ? ` (${f.note})` : ""}`).join(" · ")}</p>}
        {bound.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {bound.map((ph) => (
              <figure key={ph.url} className="w-40 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt={`Foto af ${lc(nm(plan, ph.roomId!))}`} referrerPolicy="no-referrer" className="aspect-[4/3] w-full rounded-lg object-cover" />
                <figcaption className="mt-1 text-[12px] leading-snug text-slate-600"><b className="font-semibold text-slate-900">{nm(plan, ph.roomId!)}</b> · {ph.camera}</figcaption>
              </figure>
            ))}
          </div>
        )}
        {r.dropped.length > 0 && <p className="text-[13px] text-slate-600"><span className="font-medium text-slate-900">Ikke brugt: </span>{r.dropped.join(" ")}</p>}
        {r.missing.length > 0 && <div><p className="font-medium text-slate-900">Står ikke i kilden</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-slate-600">{r.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
        <Source text={`Aflæst af ${design.model} ${new Date(design.at).toLocaleDateString("da-DK")}. Døre og vinduer bruges kun, hvis de ligger på en væg i jeres plan.`} />
      </div>
    </details>
  );
}

function Known({ ok, text }: { ok: boolean; text: string }) {
  return <span className={clsx("inline-flex items-center gap-1 text-[13px]", ok ? "text-emerald-800" : "text-amber-800")}>{ok ? <Check size={13} /> : <CircleHelp size={13} />}{text}</span>;
}

function DirectionView({ dir, today, design, stale, approve }: { dir: Evaluated; today: Plan; design: Design; stale: boolean; approve: (e: Evaluated) => void }) {
  const geo = dir.ops.some((o) => o.op !== "use");
  const isApproved = design.approved?.id === dir.id;
  return (
    <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-slate-900">{dir.title}</h3>
          {dir.idea && <p className="mt-1 text-[15px] leading-relaxed text-slate-700">{dir.idea}</p>}
        </div>
        {dir.report.ok && dir.plan && (
          isApproved
            ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#17603A] px-3 py-1.5 text-[13px] font-semibold text-white"><Check size={14} /> Projektets plan</span>
            : <button type="button" disabled={stale} onClick={() => approve(dir)} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}><Check size={16} /> Godkend forslaget</button>
        )}
      </header>

      {dir.report.ok && dir.plan ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <figure className="min-w-0 rounded-xl border border-slate-200 p-3"><figcaption className="mb-2 text-[13px] font-semibold text-slate-700">I dag</figcaption><DesignPlan plan={today} mode="før" label="Plantegning i dag" /></figure>
            <figure className="min-w-0 rounded-xl border border-[#17603A]/30 p-3"><figcaption className="mb-2 text-[13px] font-semibold text-[#17603A]">{geo ? "Forslag" : "Forslag (samme planløsning)"}</figcaption><DesignPlan plan={dir.plan} before={today} mode="efter" label={`Plantegning efter forslaget ${dir.title}`} /></figure>
          </div>
          <PlanLegend after={geo} />
        </>
      ) : (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-rose-900"><X size={16} /> Forslaget er blokeret og vises ikke som plantegning</p>
          <ul className="mt-2 space-y-1 text-[14px] text-rose-950">{dir.report.blocking.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4 text-[15px] leading-relaxed text-slate-700">
          {dir.ops.length > 0 && <div><p className="text-[14px] font-semibold text-slate-900">Ændringer i planen</p><ul className="mt-1 list-disc space-y-0.5 pl-5">{dir.ops.map((o, i) => <li key={i}>{opText(o, today, dir.plan)}</li>)}</ul></div>}
          {dir.quality && <div><p className="text-[14px] font-semibold text-slate-900">Rum, lys og hverdag</p><p className="mt-0.5">{dir.quality}</p></div>}
          {dir.finishes.length > 0 && <div><p className="text-[14px] font-semibold text-slate-900">Overflader, lys og indretning</p><ul className="mt-1 space-y-1">{dir.finishes.map((f, i) => <li key={i}><span className="font-medium text-slate-900">{f.roomId ? nm(today, f.roomId) : "Hele boligen"}, {f.area}: </span>{f.text}</li>)}</ul></div>}
          {dir.buyerAppeal && <div className="rounded-xl bg-[#DDF2E5] p-4"><p className="text-[14px] font-semibold text-[#0F1311]">Det får en køber</p><p className="mt-0.5 text-[#0F1311]">{dir.buyerAppeal}</p></div>}
          {dir.costWarning && <p className="flex gap-2 text-[14px] text-amber-900"><AlertTriangle size={15} className="mt-1 shrink-0" />{dir.costWarning}</p>}
          {dir.figures.length > 0 && <ul className="space-y-1 text-[14px]">{dir.figures.map((f, i) => <li key={i}><b className="font-semibold text-slate-900">{f.label}: {f.value}</b> <span className="text-slate-500">({f.source})</span></li>)}</ul>}
          {dir.critique && <p className="text-[14px] italic text-slate-500">Arkitektens indvending: {dir.critique}</p>}
        </div>
        <aside className="min-w-0 space-y-3">
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-[14px] font-semibold text-slate-900">Kontrol af planen</p>
            <ul className="mt-2 space-y-2">
              {dir.report.checks.map((c) => (
                <li key={c.key + c.text} className="flex gap-2 text-[13px] leading-snug text-slate-700">
                  {c.status === "ok" ? <Check size={14} className="mt-0.5 shrink-0 text-emerald-700" /> : c.status === "fejl" ? <X size={14} className="mt-0.5 shrink-0 text-rose-700" /> : c.status === "usikker" ? <CircleHelp size={14} className="mt-0.5 shrink-0 text-amber-700" /> : <span className="mt-1 h-3 w-3.5 shrink-0 text-center text-slate-400">–</span>}
                  <span><b className="font-semibold text-slate-900">{c.label}.</b> {c.text}</span>
                </li>
              ))}
            </ul>
          </div>
          {dir.report.conditions.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <p className="text-[14px] font-semibold text-amber-950">Kræver faglig afklaring</p>
              <ul className="mt-2 space-y-1.5 text-[13px] text-amber-950">{dir.report.conditions.map((c, i) => <li key={i}>{c.text}</li>)}</ul>
            </div>
          )}
          {dir.report.uncertain.length > 0 && dir.report.ok && (
            <div className="rounded-xl border border-slate-200 p-4"><p className="text-[14px] font-semibold text-slate-900">Usikkert</p><ul className="mt-1.5 space-y-1 text-[13px] text-slate-600">{dir.report.uncertain.map((u) => <li key={u}>{u}</li>)}</ul></div>
          )}
        </aside>
      </div>
    </article>
  );
}

type Access = { higgsfield: string | null; reason: string | null; checker: boolean };

function Visuals({ p, design, approved, update, stale, edited }: { p: Project; design: Design; approved: Evaluated; update: Update; stale: boolean; edited: boolean }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  useEffect(() => { fetch(`/api/projekter/${p.id}/visualisering`).then((r) => r.json()).then((j: Access) => setAccess(j)).catch(() => setAccess({ higgsfield: null, reason: "Visualiseringen kunne ikke nås.", checker: false })); }, [p.id]);
  // Rooms of the approved plan that have a photo bound to them: those are the camera angles we can show.
  const rooms = useMemo(() => approved.plan!.rooms.filter((r) => design.reading.photos.some((x) => x.roomId === r.id)), [approved.plan, design.reading.photos]);
  const vis = (id: string) => design.visuals.find((v) => v.roomId === id) ?? null;
  const blocked = access && !access.higgsfield;

  const aspectOf = (url: string) => new Promise<number>((ok) => { const im = new Image(); im.onload = () => ok(im.naturalWidth / im.naturalHeight || 4 / 3); im.onerror = () => ok(4 / 3); im.referrerPolicy = "no-referrer"; im.src = url; });
  const runAll = async () => {
    let cur = design;
    for (const r of rooms.slice(0, 6)) {
      setRunning(r.id);
      const photo = cur.reading.photos.filter((x) => x.roomId === r.id).sort((a, b) => b.confidence - a.confidence)[0];
      const aspect = photo ? await aspectOf(photo.url) : 4 / 3;
      const res = await fetch(`/api/projekter/${p.id}/visualisering`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId: r.id, aspect, design: cur }) }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { ok?: boolean; visual?: Visual; error?: string } | null;
      const v: Visual = j?.visual ?? { id: `vis-${r.id}`, roomId: r.id, photoUrl: photo?.url ?? "", camera: photo?.camera ?? "", prompt: "", url: null, status: "fejl", reasons: [j?.error ?? (res?.status === 504 ? "Billedet blev ikke færdigt i tide." : "Visualiseringen svarede ikke.")], attempts: 0, provider: null, checkedBy: null, at: new Date().toISOString() };
      cur = { ...cur, visuals: [...cur.visuals.filter((x) => x.roomId !== r.id), v] };
      const snap = cur;
      update((x) => ({ ...x, design: snap }));
      if (v.status === "blokeret" && /Higgsfield/.test(v.reasons.join(" "))) break;
    }
    setRunning(null);
  };

  return (
    <Panel title="Efterbilleder af samme løsning" action={!blocked && rooms.length > 0 ? <button type="button" onClick={runAll} disabled={!!running || stale || edited} className={clsx(btn.secondary, "text-[13px]")}>{running ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {design.visuals.length ? "Lav dem igen" : "Lav efterbilleder"}</button> : null}>
      <p className="max-w-3xl text-[14px] text-slate-600">Hvert billede laves ud fra annoncens eget foto af rummet og den godkendte plan, fra samme kameravinkel. Bagefter sammenlignes det med fotoet og planen. Billeder, der ikke passer, laves én gang til og ellers holdes tilbage.</p>
      {edited && <p className="mt-2 text-[13px] text-amber-800">Planen efter er rettet i trinnet Renovering, efter forslaget blev godkendt. Godkend forslaget igen, før der laves billeder.</p>}
      {blocked && (
        <div className="mt-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-950"><ImageOff size={16} className="mt-0.5 shrink-0" /><div><p className="font-semibold">Efterbilleder er ikke mulige lige nu</p><p className="mt-0.5">{access?.reason}</p></div></div>
      )}
      {access && access.higgsfield && !access.checker && <p className="mt-2 text-[13px] text-amber-800">Kontrollen af billederne (ANTHROPIC_API_KEY) mangler på serveren. Billeder, der ikke kan kontrolleres, vises ikke.</p>}
      {!rooms.length && <p className="mt-3 text-[14px] text-slate-600">Ingen af annoncens fotos kunne bindes sikkert til et rum i planen, så der er ingen kameravinkel at vise efterbilleder fra.</p>}
      <div className="mt-4 grid gap-5">
        {rooms.map((r) => {
          const v = vis(r.id);
          const photo = design.reading.photos.filter((x) => x.roomId === r.id).sort((a, b) => b.confidence - a.confidence)[0];
          return (
            <section key={r.id} className="grid gap-3 rounded-xl border border-slate-200 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_220px]">
              <figure className="min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} referrerPolicy="no-referrer" alt={`${r.name} i dag, fra annoncen`} className="aspect-[4/3] w-full rounded-lg object-cover" />
                <figcaption className="mt-1 text-[12px] text-slate-500">I dag · annoncens foto</figcaption>
              </figure>
              <figure className="min-w-0">
                {v?.status === "godkendt" && v.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.url} alt={`${r.name} efter forslaget ${approved.title}, samme kameravinkel`} className="aspect-[4/3] w-full rounded-lg object-cover" />
                ) : (
                  <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-[13px] text-slate-600">
                    {running === r.id ? <><Loader2 size={18} className="animate-spin" /> Laver og kontrollerer billedet…</> : v ? <><ImageOff size={18} /> <span className="font-semibold text-slate-800">{v.status === "afvist" ? "Holdt tilbage: passede ikke med planen" : v.status === "ikke kontrolleret" ? "Ikke kontrolleret, derfor ikke vist" : v.status === "blokeret" ? "Ikke muligt" : "Fejl"}</span><span>{v.reasons.join(" ")}</span></> : <><ImageOff size={18} /> Ikke lavet endnu</>}
                  </div>
                )}
                <figcaption className="mt-1 text-[12px] text-slate-500">{v?.status === "godkendt" ? `Efter · kontrolleret mod foto og plan${v.checkedBy ? ` (${v.checkedBy})` : ""}` : "Efter"}</figcaption>
              </figure>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-slate-900">{r.name}</p>
                <p className="mt-0.5 text-[12px] text-slate-500">{photo.camera}</p>
                <div className="mt-2"><DesignPlan plan={approved.plan!} mode="før" focus={r.id} label={`Plan med ${lc(r.name)} markeret`} /></div>
              </div>
            </section>
          );
        })}
      </div>
    </Panel>
  );
}
