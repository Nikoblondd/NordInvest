"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Combine, Loader2, MousePointer2, Ruler, Scissors, Sparkles, Square, SquarePlus, Trash2, Undo2 } from "lucide-react";
import { Segmented, btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, adjacent, areaCheck, fitToBbr, innerWalls, mergeRooms, overlapArea, planArea, resolveOverlaps, roomArea, scalePlan, ROOM_LABEL, type Bearing, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas, type Mode } from "./PlanCanvas";
import { Missing, Panel, Source } from "./parts";
import { m2 } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];

export function StepPlan({ p, d, update, aiReady, next }: { p: Project; d: Derived; update: Update; aiReady: boolean; next: () => void }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const images = p.listing.floorPlanImages;
  const img = p.plan.imageUrl ?? images[0] ?? null;
  const widthM = p.plan.imageWidthM ?? 12;
  const [aspect, setAspect] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(before.rooms.length ? "select" : "draw");
  const [kind, setKind] = useState<RoomKind>("stue");
  const [sel, setSel] = useState<string | null>(null);
  const [wall, setWall] = useState<string | null>(null);
  const [axis, setAxis] = useState<"x" | "y">("x");
  const [showImage, setShowImage] = useState(true);
  const [history, setHistory] = useState<Plan[]>([]);
  const [ai, setAi] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [notice, setNotice] = useState<string | null>(null);
  const [mergeFirst, setMergeFirst] = useState<string | null>(null);

  useEffect(() => {
    if (!img) { setAspect(null); return; }
    const im = new Image();
    im.onload = () => setAspect(im.naturalHeight / im.naturalWidth);
    im.onerror = () => setAspect(0.75);
    im.src = img;
  }, [img]);

  const setBefore = (next: Plan) => {
    setHistory((h) => [...h.slice(-30), before]);
    update((x) => ({ ...x, plan: { ...x.plan, before: next } }));
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    update((x) => ({ ...x, plan: { ...x.plan, before: prev } }));
  };

  const check = useMemo(() => areaCheck(before, d.area), [before, d.area]);
  const overlap = useMemo(() => overlapArea(before), [before]);

  // Merge: tap one room, then the one next to it. Same kind = one bigger room with the first room's name.
  const onSelectRoom = (id: string | null) => {
    if (mode === "merge" && id) {
      if (!mergeFirst) { setMergeFirst(id); setSel(id); setNotice("Tryk nu på rummet ved siden af."); return; }
      if (id === mergeFirst) return;
      if (!adjacent(before, mergeFirst, id)) { setNotice("Rummene skal ligge op ad hinanden for at kunne slås sammen."); return; }
      setBefore(mergeRooms(before, mergeFirst, id));
      setSel(mergeFirst); setMergeFirst(null); setNotice(null); setMode("select");
      return;
    }
    setSel(id);
  };
  const room = before.rooms.find((r) => r.id === sel) ?? null;
  const w = wall ? innerWalls(before).find((x) => x.key === wall) ?? null : null;
  const afterStale = !!p.plan.after && p.plan.after !== p.plan.before && before.rooms.length > 0;

  const fit = () => {
    if (!d.area || !before.rooms.length) return;
    const k = fitToBbr(before, d.area);
    update((x) => ({ ...x, plan: { ...x.plan, before: scalePlan(before, k), after: x.plan.after ? scalePlan(x.plan.after, k) : null, imageWidthM: Math.round(widthM * k * 100) / 100 } }));
  };

  const readAi = async () => {
    if (!img) return;
    setAi({ busy: true, error: null });
    const r = await fetch(`/api/projekter/${p.id}/plantegning`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ imageUrl: img, area: d.area, aspect }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; plan?: Plan; widthM?: number; error?: string } | null;
    if (!j?.ok || !j.plan) return setAi({ busy: false, error: j?.error ?? "Plantegningen kunne ikke læses. Tegn rummene selv." });
    setHistory((h) => [...h, before]);
    update((x) => ({ ...x, plan: { ...x.plan, before: j.plan!, after: null, imageWidthM: j.widthM ?? x.plan.imageWidthM } }));
    setAi({ busy: false, error: null });
    setMode("select");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Panel title="Plantegning som den er i dag" action={
          <div className="flex items-center gap-1">
            <button type="button" onClick={undo} disabled={!history.length} className={btn.ghost} aria-label="Fortryd"><Undo2 size={15} /></button>
          </div>
        }>
          {images.length > 1 && (
            <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
              {images.map((u, i) => (
                <button key={u} type="button" onClick={() => update((x) => ({ ...x, plan: { ...x.plan, imageUrl: u } }))}
                  className={clsx("h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-white", u === img ? "border-blue-600" : "border-slate-200")} aria-label={`Plantegning ${i + 1}`}>
                  <img src={u} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Værktøj" size="sm" value={mode} onChange={(m) => { setMode(m); setMergeFirst(null); setNotice(null); }} options={[
              { id: "draw", label: <><Square size={14} /> Tegn rum</> },
              { id: "select", label: <><MousePointer2 size={14} /> Vælg</> },
              { id: "extend", label: <><SquarePlus size={14} /> Udvid rum</> },
              { id: "merge", label: <><Combine size={14} /> Slå sammen</> },
              { id: "split", label: <><Scissors size={14} /> Del</> },
            ]} />
            {mode === "draw" && (
              <select value={kind} onChange={(e) => setKind(e.target.value as RoomKind)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-[14px]" aria-label="Rumtype for nye rum">
                {KINDS.map((k) => <option key={k} value={k}>{ROOM_LABEL[k]}</option>)}
              </select>
            )}
            {mode === "split" && <Segmented label="Retning" size="sm" value={axis} onChange={setAxis} options={[{ id: "x", label: "Lodret snit" }, { id: "y", label: "Vandret snit" }]} />}
            {img && <label className="ml-auto flex items-center gap-1.5 text-[13px] text-slate-600"><input type="checkbox" checked={showImage} onChange={(e) => setShowImage(e.target.checked)} /> Vis tegningen</label>}
          </div>
          <p className="mt-2 text-[13px] text-slate-500">
            {mode === "draw" ? "Træk en firkant for hvert rum. Kanterne griber fat i naboens væg, så rummene deler væg præcist. Tegner du hen over et rum, bruges kun det tomme gulv."
              : mode === "select" ? "Tryk på et rum for at rette det, eller på en væg for at angive, om den er bærende. Træk i en indervæg for at flytte den."
              : mode === "extend" ? (room ? `Træk et stykke ud fra ${room.name.toLowerCase()}: det bliver en del af rummet (fx en L-formet stue eller en karnap).` : "Tryk først på det rum, der skal udvides.")
              : mode === "merge" ? (mergeFirst ? "Tryk nu på rummet ved siden af." : "Tryk på det første rum. Det beholder sit navn og sin type.")
              : "Tryk i et rum der, hvor det skal deles."}
          </p>
          {notice && <p className="mt-1 text-[13px] font-medium text-amber-800">{notice}</p>}
          {overlap > 0.1 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950">
              <span className="min-w-0 flex-1">{overlap.toFixed(1).replace(".", ",")} m² er tegnet to gange (rum oven i hinanden). Det giver forkert areal.</span>
              <button type="button" onClick={() => setBefore(resolveOverlaps(before))} className={clsx(btn.secondary, "min-h-[34px] px-2.5 text-[13px]")}>Ret overlap</button>
            </div>
          )}

          <div className="relative mt-3 overflow-hidden rounded-xl border border-slate-200 bg-[linear-gradient(#f1f5f9_1px,transparent_1px),linear-gradient(90deg,#f1f5f9_1px,transparent_1px)] bg-[size:24px_24px]">
            {img && aspect == null ? (
              <div className="flex h-64 items-center justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
            ) : (
              <PlanCanvas label="Plantegning før" plan={before} onChange={setBefore} mode={mode} selected={mergeFirst ?? sel} onSelect={onSelectRoom} selectedWall={wall} onSelectWall={setWall} onNotice={setNotice}
                image={img && showImage ? { url: img, widthM, aspect: aspect ?? 0.75, opacity: 0.6 } : img ? { url: "data:,", widthM, aspect: aspect ?? 0.75, opacity: 0 } : null}
                bearing={before.bearing} splitAxis={axis} drawKind={kind} className="block h-auto max-h-[70vh] w-full touch-none select-none" />
            )}
          </div>
          {!img && <p className="mt-2 text-[13px] text-slate-500">Annoncen har ingen plantegning. Tegn rummene på gitteret: ét felt er ca. ½ m, og målestokken rettes bagefter mod BBR-arealet.</p>}
          {before.rooms.length > 0 && <Source text={`${before.source === "ai" ? "AI-aflæsning af annoncens plantegning, rettet af jer" : "Tegnet af jer"} oven på ${img ? "annoncens plantegning" : "et tomt gitter"}. Areal kontrolleret mod ${d.areaSource}.`} />}
        </Panel>
      </div>

      <aside className="min-w-0 space-y-4">
        <Panel title="AI-aflæsning">
          <p className="text-[14px] text-slate-600">AI&apos;en læser rum og mål fra annoncens tegning. Resultatet er et udkast: tjek hvert rum, og ret det, der er forkert.</p>
          <button type="button" onClick={readAi} disabled={!aiReady || !img || ai.busy} className={clsx(btn.secondary, "mt-3 w-full")}>
            {ai.busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} strokeWidth={1.8} />} Læs plantegningen
          </button>
          {!aiReady && <p className="mt-2 text-[12px] text-slate-500">AI-nøglen (OPENAI_API_KEY) er ikke sat på serveren endnu. Indtil da tegner I rummene selv; det tager et par minutter.</p>}
          {!img && aiReady && <p className="mt-2 text-[12px] text-slate-500">Der er ingen tegning i annoncen at læse.</p>}
          {ai.error && <p className="mt-2 text-[13px] text-rose-700">{ai.error}</p>}
        </Panel>

        <Panel title="Areal">
          <p className="text-[14px] text-slate-700">Tegnet: <b className="tabular-nums">{m2(Math.round(planArea(before) * 10) / 10)}</b> · {d.areaSource}: <b className="tabular-nums">{m2(d.area)}</b></p>
          {before.rooms.length > 0 && (check.ok ? <p className="mt-2 text-[13px] text-emerald-800">{check.message}</p> : <div className="mt-2"><Missing text={check.message} /></div>)}
          <button type="button" onClick={fit} disabled={!d.area || !before.rooms.length} className={clsx(btn.secondary, "mt-3 w-full")}><Ruler size={15} strokeWidth={1.8} /> Ret målestokken til arealet</button>
          <p className="mt-1.5 text-[12px] text-slate-500">Skalerer tegningen, så rummene giver arealet minus ca. 8 % til vægge.</p>
        </Panel>

        {room && (
          <Panel title="Rum" action={<button type="button" aria-label="Slet rum" onClick={() => { setBefore({ ...before, rooms: before.rooms.filter((r) => r.id !== room.id), openings: before.openings.filter((o) => o.roomId !== room.id) }); setSel(null); }} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>}>
            <div className="grid gap-3">
              <div><label htmlFor="rn" className="text-[13px] font-medium text-slate-700">Navn</label><input id="rn" value={room.name} onChange={(e) => setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, name: e.target.value } : r)) })} className={clsx(input, "mt-1")} /></div>
              <div><label htmlFor="rk" className="text-[13px] font-medium text-slate-700">Type</label>
                <select id="rk" value={room.kind} onChange={(e) => { const k = e.target.value as RoomKind; setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, kind: k, name: r.name === ROOM_LABEL[r.kind] ? ROOM_LABEL[k] : r.name } : r)) }); }} className={clsx(input, "mt-1")}>
                  {KINDS.map((k) => <option key={k} value={k}>{ROOM_LABEL[k]}</option>)}
                </select>
              </div>
              {room.rects.length === 1 && (
                <div className="grid grid-cols-2 gap-2">
                  {(["w", "h"] as const).map((dim) => (
                    <div key={dim}><label htmlFor={`rd-${dim}`} className="text-[13px] font-medium text-slate-700">{dim === "w" ? "Bredde" : "Dybde"} (m)</label>
                      <NumberInput id={`rd-${dim}`} decimals={2} group={false} value={Math.round(room.rects[0][dim] * 100) / 100}
                        onValueChange={(v) => { if (v == null || v < 0.4) return; const n = v; setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, rects: [{ ...r.rects[0], [dim]: n }] } : r)) }); }}
                        className={clsx(input, "mt-1 tabular-nums")} />
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[13px] text-slate-500">{m2(Math.round(roomArea(room) * 10) / 10)}</p>
            </div>
          </Panel>
        )}

        {w && (
          <Panel title="Væg">
            <p className="text-[14px] text-slate-600">{w.length.toFixed(1).replace(".", ",")} m mellem {w.rooms.map((id) => before.rooms.find((r) => r.id === id)?.name ?? "?").join(" og ")}.</p>
            <p className="mt-3 text-[13px] font-medium text-slate-700">Er væggen bærende?</p>
            <div className="mt-1.5"><Segmented label="Bærende" size="sm" value={(before.bearing[w.key] ?? "") as Bearing | ""} onChange={(b) => setBefore({ ...before, bearing: { ...before.bearing, [w.key]: b as Bearing } })}
              options={[{ id: "ja", label: "Ja" }, { id: "nej", label: "Nej" }, { id: "måske", label: "Ved ikke" }]} /></div>
            <p className="mt-2 text-[12px] text-slate-500">Det kan ikke ses sikkert på en tegning. Tykke vægge, vægge midt i bygningen og vægge under bjælker er ofte bærende. &apos;Ved ikke&apos; regnes som bærende i budgettet.</p>
          </Panel>
        )}

        {afterStale && (
          <Panel title="Efter-planen">
            <p className="text-[14px] text-slate-600">Der findes allerede en plan efter renovering. Har I rettet tegningen her, kan I starte efter-planen forfra.</p>
            <button type="button" onClick={() => update((x) => ({ ...x, plan: { ...x.plan, after: null }, selection: { ...x.selection, rooms: {}, bearingRemoved: [] } }))} className={clsx(btn.secondary, "mt-3 w-full")}>Start efter-planen forfra</button>
          </Panel>
        )}

        <button type="button" onClick={next} className={clsx(btn.primary, "w-full shadow-btn ring-1 ring-inset ring-white/10")}>Videre til renovering <ArrowRight size={16} /></button>
      </aside>
    </div>
  );
}
