"use client";

import { planImageUrl } from "@/lib/brrrr/plan-image";
import { chosenFor, drawingFloors, drawingFor } from "@/lib/brrrr/plan-floors";
import { DescribeWork } from "./DescribeWork";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Combine, FileUp, ImageIcon, Loader2, MousePointer2, Plus, Scissors, SquarePlus, Trash2, Undo2 } from "lucide-react";
import { Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, FLOOR_LABEL, adjacent, floorsIn, onFloor, withFloor, diffPlans, innerWalls, mergeRooms, resolveOverlaps, roomArea, ROOM_LABEL, type Bearing, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";
import { HOME_WORK, ROOM_WORK, UNIT_LABEL, normalizeSelection, type ConditionItem, type PriceList } from "@/lib/brrrr/renovation";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas, type Mode } from "./PlanCanvas";
import { ArchitectCheck, MarketPanel } from "./Architect";
import type { ArchFix } from "@/lib/brrrr/architect";
import { Missing, Section } from "./parts";
import { RenoAdvisor } from "./RenoAdvisor";
import { LayoutChoice } from "./LayoutChoice";
import { approx, kr, m2, range } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];
const HOME_LABEL: Record<(typeof HOME_WORK)[number], string> = { vinduer: "Nye vinduer (antal)", el: "Ny el i hele boligen", vvs: "Nye rør og radiatorer", isolering: "Efterisolering af loft" };

export function StepRenovation({ p, d, update, prices, next }: { p: Project; d: Derived; update: Update; prices: PriceList; next: () => void }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const after = p.plan.after ?? before;
  const hasPlan = before.rooms.length > 0;
  const keep = p.plan.keep === true;
  const [mode, setMode] = useState<Mode>("select");
  const [axis, setAxis] = useState<"x" | "y">("x");
  const [sel, setSel] = useState<string | null>(null);
  const [wall, setWall] = useState<string | null>(null);
  const [mergeFirst, setMergeFirst] = useState<string | null>(null);
  const [history, setHistory] = useState<Plan[]>([]);
  const [askBearing, setAskBearing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [view, setView] = useState<"efter" | "foer">("efter");

  const diff = useMemo(() => diffPlans(before, after), [before, after]);
  const changed = useMemo(() => new Set([...diff.changedRooms, ...diff.newRooms]), [diff]);
  const [showImage, setShowImage] = useState(true);
  const floors = useMemo(() => Array.from(new Set([...floorsIn(before), ...floorsIn(after)])).sort((a, b) => a - b), [before, after]);
  const [floor, setFloor] = useState<number>(() => floors[0] ?? 0);
  const fl = floors.includes(floor) ? floor : floors[0] ?? 0;
  const beforeF = useMemo(() => onFloor(before, fl), [before, fl]);
  const afterF = useMemo(() => onFloor(after, fl), [after, fl]);
  const planImg = useMemo(() => {
    const imgs = p.listing.floorPlanImages.map(planImageUrl).filter((u): u is string => !!u);
    return drawingFor(fl, planImageUrl(chosenFor(p.plan, fl)), imgs, drawingFloors(imgs, p.listing.planFloors, p.listing.type));
  }, [fl, p.plan, p.listing.floorPlanImages, p.listing.planFloors, p.listing.type]);
  const setAfter = (next: Plan) => {
    setHistory((h) => [...h.slice(-30), after]);
    update((x) => ({ ...x, plan: { ...x.plan, after: next } }));
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    update((x) => ({ ...x, plan: { ...x.plan, after: prev } }));
  };
  const setWork = (roomId: string, key: string, on: boolean) => update((x) => {
    const sel = normalizeSelection(x.selection, x.plan.before ?? EMPTY_PLAN, x.plan.after ?? x.plan.before ?? EMPTY_PLAN);
    const cur = sel.rooms[roomId] ?? [];
    // A new bath includes tiles on the floor: a floor price in the same room would count twice.
    const base = on && key === "bad" ? cur.filter((k) => k !== "gulv" && k !== "gulvslib") : cur;
    return { ...x, selection: { ...sel, rooms: { ...sel.rooms, [roomId]: on ? Array.from(new Set([...base, key])) : cur.filter((k) => k !== key) } } };
  });

  const keepRooms = before.rooms.filter((r) => r.kind !== "altan");
  // One kind of work in every room at once. A new floor and a sanded floor exclude each other; a new bath already has its floor.
  const setAll = (key: string, on: boolean) => update((x) => {
    const sel = normalizeSelection(x.selection, x.plan.before ?? EMPTY_PLAN, x.plan.after ?? x.plan.before ?? EMPTY_PLAN);
    const rooms = { ...sel.rooms };
    for (const r of (x.plan.before ?? EMPTY_PLAN).rooms) {
      if (r.kind === "altan") continue;
      const cur = rooms[r.id] ?? [];
      if (!on) { rooms[r.id] = cur.filter((k) => k !== key); continue; }
      if ((key === "gulv" || key === "gulvslib") && cur.includes("bad")) continue;
      const other = key === "gulv" ? "gulvslib" : key === "gulvslib" ? "gulv" : null;
      rooms[r.id] = Array.from(new Set([...cur.filter((k) => k !== other), key]));
    }
    return { ...x, selection: { ...sel, rooms } };
  });

  const doMerge = (a: string, b: string) => {
    if (!adjacent(after, a, b)) { setMsg("Rummene skal ligge op ad hinanden for at kunne slås sammen."); return; }
    const ka = after.rooms.find((r) => r.id === a)?.kind, kb = after.rooms.find((r) => r.id === b)?.kind;
    const kitchenLiving = (ka === "koekken" && (kb === "stue" || kb === "alrum")) || (kb === "koekken" && (ka === "stue" || ka === "alrum"));
    setAfter(mergeRooms(after, a, b, kitchenLiving ? "alrum" : undefined));
    // Work ticked in the room that disappears moves to the merged room.
    update((x) => {
      const ra = x.selection.rooms[a] ?? [], rb = x.selection.rooms[b] ?? [];
      const rooms = { ...x.selection.rooms, [a]: Array.from(new Set([...ra, ...rb])) };
      delete rooms[b];
      return { ...x, selection: { ...x.selection, rooms } };
    });
    setSel(a); setMergeFirst(null); setMsg(null);
  };

  const onSelectRoom = (id: string | null) => {
    if (mode === "merge" && id) {
      if (!mergeFirst) { setMergeFirst(id); setSel(id); return; }
      if (id !== mergeFirst) return doMerge(mergeFirst, id);
    }
    setSel(id);
  };

  const removeWall = (key: string, answer?: Bearing) => {
    const w = innerWalls(after).find((x) => x.key === key);
    if (!w) return;
    const known = before.bearing[key];
    if (!known && !answer) { setAskBearing(key); return; }
    if (answer && !known) update((x) => ({ ...x, plan: { ...x.plan, before: { ...(x.plan.before ?? EMPTY_PLAN), bearing: { ...(x.plan.before ?? EMPTY_PLAN).bearing, [key]: answer } } } }));
    const b = answer ?? known;
    if (b === "ja" || b === "måske") update((x) => ({ ...x, selection: { ...x.selection, bearingRemoved: Array.from(new Set([...x.selection.bearingRemoved, key])) } }));
    setAskBearing(null); setWall(null);
    doMerge(w.rooms[0], w.rooms[1]);
  };

  const convert = (roomId: string, to: RoomKind) => {
    if (!after.rooms.some((r) => r.id === roomId)) { setMsg("Rummet findes ikke længere i planen efter. Nulstil planen eller vælg rummet selv."); return false; }
    setAfter({ ...after, rooms: after.rooms.map((r) => (r.id === roomId ? { ...r, kind: to, name: ROOM_LABEL[to] } : r)) });
    return true;
  };
  const onFix = (f: ArchFix) => {
    if (f.kind === "flag") update((x) => ({ ...x, selection: { ...x.selection, [f.key]: true } }));
    else if (f.kind === "work") setWork(f.roomId, f.work, true);
    else if (f.kind === "overlap") setAfter(resolveOverlaps(after));
    else if (convert(f.roomId, f.to)) setSel(f.roomId);
  };
  const room = after.rooms.find((r) => r.id === sel) ?? null;
  const w = wall ? innerWalls(after).find((x) => x.key === wall) ?? null : null;

  return (
    <div className="items-start gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
    <div className="min-w-0 space-y-4">
      {!hasPlan && <LayoutChoice p={p} d={d} update={update} />}
      {!hasPlan && <p className="text-[13px] text-slate-500">Vil I ændre rummene, så tegn plantegningen i trin 2 først.</p>}
      {hasPlan && !d.ppmAt && <Missing text="Uden en markedsværdi fra handler i området kan værdien efter renovering ikke regnes. Omkostningerne regnes stadig." />}

      {hasPlan && keep && (
        <Section id="tegn" title="Arbejde rum for rum" defaultOpen meta="Planløsningen beholdes" action={
          <button type="button" onClick={() => update((x) => ({ ...x, plan: { ...x.plan, keep: false } }))} className={btn.ghost}>Ændr planløsningen</button>
        }>
          {before.note && before.rooms.every((r) => r.id.startsWith("s")) && <p className="mb-3 text-[13px] text-slate-500">{before.note}</p>}
          {/* The usual job is the same in every room: set it once here, then adjust a single room if it differs. */}
          <p className="text-[14px] font-medium text-slate-900">I alle rum</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {ROOM_WORK.filter((x) => !x.kinds).map((x) => {
              const on = keepRooms.length > 0 && keepRooms.every((r) => { const c = d.selection.rooms[r.id] ?? []; return c.includes(x.key) || (x.key.startsWith("gulv") && c.includes("bad")); });
              return (
                <button key={x.key} type="button" aria-pressed={on} onClick={() => setAll(x.key, !on)}
                  className={clsx("flex min-h-[44px] items-center gap-2 rounded-lg border px-4 text-[14px] font-medium transition-colors active:translate-y-px", on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                  {on && <Check size={15} />}{x.label}
                </button>
              );
            })}
          </div>
          <p className="mt-6 text-[14px] font-medium text-slate-900">Rum for rum</p>
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {keepRooms.map((r) => {
              const chosen = ROOM_WORK.filter((x) => (d.selection.rooms[r.id] ?? []).includes(x.key));
              return (
              <li key={r.id}>
                <details className="group">
                  <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-3 px-3 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                    <span className="w-[38%] min-w-0 truncate text-[14px] text-slate-900">{r.name} <span className="text-slate-500">· {m2(Math.round(roomArea(r)))}{floors.length > 1 ? ` · ${FLOOR_LABEL(r.floor ?? 0)}` : ""}</span></span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-slate-500">{chosen.length ? chosen.map((x) => x.label).join(", ") : "Intet arbejde"}</span>
                    <ChevronDown size={16} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                  </summary>
                <div className="flex flex-wrap gap-2 px-3 pb-3 pt-1">
                  {ROOM_WORK.filter((x) => !x.kinds || x.kinds.includes(r.kind)).map((x) => {
                    const on = (d.selection.rooms[r.id] ?? []).includes(x.key);
                    const pr = prices[x.key];
                    return (
                      <label key={x.key} className={clsx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px]", on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                        <input type="checkbox" checked={on} onChange={(e) => setWork(r.id, x.key, e.target.checked)} className="accent-emerald-700" />
                        {x.label} <span className="text-[12px] text-slate-500">{pr ? `${pr.price.toLocaleString("da-DK")} ${UNIT_LABEL[pr.unit]}` : ""}</span>
                      </label>
                    );
                  })}
                </div>
                </details>
              </li>
              );
            })}
          </ul>
          <HomeWork p={p} update={update} />
        </Section>
      )}

      {hasPlan && !keep && (
        <Section id="tegn" title="Tegn ændringerne" defaultOpen meta={d.planChanged || d.lines.length ? "Ændret" : undefined} action={
          <div className="flex items-center gap-1">
            <button type="button" onClick={undo} disabled={!history.length} className={btn.ghost} aria-label="Fortryd"><Undo2 size={15} /></button>
            {p.plan.after && <button type="button" onClick={() => { setAfter(before); update((x) => ({ ...x, selection: { ...x.selection, bearingRemoved: [] } })); }} className={btn.ghost}>Nulstil</button>}
          </div>
        }>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Værktøj" size="sm" value={mode} onChange={(m) => { setMode(m); setMergeFirst(null); setMsg(null); }} options={[
              { id: "select", label: <><MousePointer2 size={14} /> Vælg</> },
              { id: "extend", label: <><SquarePlus size={14} /> Udvid rum</> },
              { id: "merge", label: <><Combine size={14} /> Slå sammen</> },
              { id: "split", label: <><Scissors size={14} /> Del rum</> },
            ]} />
            {mode === "split" && <Segmented label="Retning" size="sm" value={axis} onChange={setAxis} options={[{ id: "x", label: "Lodret" }, { id: "y", label: "Vandret" }]} />}
            <div className="ml-auto xl:hidden"><Segmented label="Vis" size="sm" value={view} onChange={setView} options={[{ id: "foer", label: "Før" }, { id: "efter", label: "Efter" }]} /></div>
          </div>
          {floors.length > 1 && (
            <div className="mt-3"><Segmented label="Etage" size="sm" value={String(fl)} onChange={(v) => { setFloor(Number(v)); setSel(null); setWall(null); setMergeFirst(null); }}
              options={floors.map((f) => ({ id: String(f), label: FLOOR_LABEL(f) }))} /></div>
          )}
          <p className="mt-2 text-[13px] text-slate-500">
            {mode === "select" ? "Tryk på et rum for at vælge arbejde, eller på en væg for at fjerne den. Træk i en væg for at flytte den." : mode === "extend" ? (room ? `Træk et stykke ud fra ${room.name.toLowerCase()} på tomt gulv, fx en tilbygning eller altan der lukkes ind.` : "Tryk først på det rum, der skal udvides.") : mode === "merge" ? (mergeFirst ? "Tryk nu på rummet ved siden af." : "Tryk på det første rum.") : "Tryk der, hvor det nye skillerum skal stå."}
          </p>
          {msg && <p className="mt-2 text-[13px] font-medium text-rose-700">{msg}</p>}

          <div className="mt-3 grid gap-3 xl:grid-cols-2">
            <figure className={clsx("min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-2", view === "efter" && "hidden xl:block")}>
              <figcaption className="flex items-center justify-between gap-2 px-1 pb-1 text-[12px] font-semibold text-slate-500">
                <span>Før{planImg && showImage ? " · annoncens plantegning" : " · optegnet"}</span>
                {planImg && <button type="button" onClick={() => setShowImage((v) => !v)} className="rounded px-1.5 py-0.5 font-medium text-emerald-800 hover:bg-emerald-50">{showImage ? "Vis optegnet" : "Vis annoncens"}</button>}
              </figcaption>
              {planImg && showImage
                ? <img src={planImg} alt={`Annoncens plantegning af ${p.title}`} className="block h-auto max-h-[60vh] w-full rounded-lg bg-white object-contain" />
                : <PlanCanvas label="Plan før" plan={beforeF} mode="view" highlight={{ removedWalls: diff.removedWalls, changed, dimUntouched: changed.size > 0 || diff.removedWalls.length > 0 }} bearing={before.bearing} className="block h-auto max-h-[60vh] w-full" />}
            </figure>
            <figure className={clsx("min-w-0 rounded-xl border border-emerald-200 bg-white p-2", view === "foer" && "hidden xl:block")}>
              <figcaption className="px-1 pb-1 text-[12px] font-semibold text-emerald-800">Efter</figcaption>
              <PlanCanvas label="Plan efter" plan={afterF} onChange={(sub) => setAfter(withFloor(after, fl, sub))} mode={mode} selected={mergeFirst ?? sel} onSelect={onSelectRoom} selectedWall={wall} onSelectWall={setWall} onNotice={setMsg}
                highlight={{ changed, newWalls: diff.newWalls, dimUntouched: changed.size > 0 }} bearing={before.bearing} splitAxis={axis} className="block h-auto max-h-[60vh] w-full touch-none select-none" />
            </figure>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-rose-600" /> Væg der fjernes</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-emerald-600" /> Ny væg</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-blue-100" /> Ændret rum</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-amber-700" /> Bærende</span>
            <span>Areal efter: {m2(d.areaAfter)}</span>
          </div>
          <ArchitectCheck p={p} d={d} onFix={onFix} />

          {askBearing && (
            <div role="dialog" aria-label="Er væggen bærende" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-[14px] font-semibold text-amber-950">Er væggen bærende?</p>
              <p className="mt-0.5 text-[13px] text-amber-900">Det afgør prisen: en bærende væg kræver stålbjælke, ingeniør og byggetilladelse. Ved I det ikke, regner vi den som bærende.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn.secondary} onClick={() => removeWall(askBearing, "ja")}>Ja</button>
                <button type="button" className={btn.secondary} onClick={() => removeWall(askBearing, "nej")}>Nej, let væg</button>
                <button type="button" className={btn.secondary} onClick={() => removeWall(askBearing, "måske")}>Ved ikke</button>
                <button type="button" className={btn.ghost} onClick={() => setAskBearing(null)}>Annullér</button>
              </div>
            </div>
          )}

          {w && !askBearing && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <p className="text-[14px] text-slate-700">Væg på {w.length.toFixed(1).replace(".", ",")} m mellem {w.rooms.map((id) => after.rooms.find((r) => r.id === id)?.name).join(" og ")}{before.bearing[w.key] ? ` · bærende: ${before.bearing[w.key]}` : ""}</p>
              <button type="button" onClick={() => removeWall(w.key)} className={btn.danger}><Trash2 size={14} /> Fjern væggen</button>
            </div>
          )}

          {room && (
            <div className="mt-3 rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[15px] font-semibold text-slate-900">{room.name} <span className="font-normal text-slate-500">· {m2(Math.round(roomArea(room) * 10) / 10)}</span></p>
                <select value={room.kind} onChange={(e) => { const k = e.target.value as RoomKind; setAfter({ ...after, rooms: after.rooms.map((r) => (r.id === room.id ? { ...r, kind: k, name: ROOM_LABEL[k] } : r)) }); }} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-[14px]" aria-label="Rumtype">
                  {KINDS.map((k) => <option key={k} value={k}>{ROOM_LABEL[k]}</option>)}
                </select>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {ROOM_WORK.filter((x) => !x.kinds || x.kinds.includes(room.kind)).map((x) => {
                  const on = (d.selection.rooms[room.id] ?? []).includes(x.key);
                  const pr = prices[x.key];
                  return (
                    <label key={x.key} className={clsx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px]", on ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                      <input type="checkbox" checked={on} onChange={(e) => setWork(room.id, x.key, e.target.checked)} className="accent-emerald-700" />
                      {x.label} <span className="text-[12px] text-slate-500">{pr ? `${pr.price.toLocaleString("da-DK")} ${UNIT_LABEL[pr.unit]}` : ""}</span>
                    </label>
                  );
                })}
              </div>
              {(room.kind === "koekken" || room.kind === "alrum") && (
                <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-700"><input type="checkbox" className="accent-emerald-700" checked={p.selection.movedKitchen} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, movedKitchen: e.target.checked } }))} /> Køkkenet flyttes hertil (nyt afløb og vand)</label>
              )}
              {(room.kind === "bad" || room.kind === "toilet") && (
                <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-700"><input type="checkbox" className="accent-emerald-700" checked={p.selection.movedBath} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, movedBath: e.target.checked } }))} /> Badet flyttes hertil (afløb, faldstamme, vådrum)</label>
              )}
              <Illustration p={p} roomId={room.id} roomName={room.name} kind={room.kind} work={d.selection.rooms[room.id] ?? []} update={update} />
            </div>
          )}

          <HomeWork p={p} update={update} />
        </Section>
      )}

      {hasPlan && <DescribeWork p={p} d={d} update={update} />}

      {hasPlan && d.value && <RenoAdvisor p={p} d={d} update={update} prices={prices} />}

      <ConditionReport p={p} update={update} />

      <MarketPanel p={p} d={d} update={update} />
    </div>
    <Summary p={p} d={d} next={next} />
    </div>
  );
}

/**
 * The numbers of the plan in one glass panel that stays in view: what it costs, what the home is
 * worth after, and what is left. The lines behind each number sit under "Se mere".
 */
function Summary({ p, d, next }: { p: Project; d: Derived; next: () => void }) {
  const contingency = d.renovation * (p.assumptions.contingencyPct / 100);
  const total = d.renovation + contingency;
  const net = d.value ? d.value.after.mid - d.value.asIs.mid * ((d.areaAfter ?? 1) / (d.area ?? 1)) - total : null;
  const unpriced = (p.conditionReport?.items ?? []).filter((c) => c.included && c.cost <= 0 && (c.grade === "K2" || c.grade === "K3"));
  const top = [...d.lines].sort((a, b) => b.amount - a.amount);
  return (
    <aside aria-label="Regnestykket" data-testid="reno-summary" className="ni-pane mt-4 rounded-[22px] p-5 lg:sticky lg:top-[150px] lg:mt-0 lg:max-h-[calc(100dvh-170px)] lg:overflow-y-auto">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Regnestykket</p>
      <dl className="mt-3 space-y-3">
        <div>
          <dt className="text-[13px] text-slate-600">Renovering i alt</dt>
          <dd className="figure text-[26px] text-slate-900">{kr(Math.round(total / 1000) * 1000)}</dd>
          <dd className="text-[12px] text-slate-500">inkl. moms og {p.assumptions.contingencyPct} % til uforudset</dd>
        </div>
        <div>
          <dt className="text-[13px] text-slate-600">Værdi efter renovering</dt>
          <dd className="figure text-[22px] text-slate-900">{d.value ? range(d.value.after.low, d.value.after.high) : "Mangler"}</dd>
          {d.value && <dd className="text-[12px] text-slate-500">I dag {range(d.value.asIs.low, d.value.asIs.high)}</dd>}
        </div>
        {net != null && d.renovation > 0 && (
          <div className={clsx("rounded-xl px-3.5 py-3", net >= 0 ? "ni-mint" : "bg-rose-50 text-rose-900")}>
            <dt className="text-[13px]">Værdistigning minus renovering</dt>
            <dd className="figure text-[22px]">{approx(net, true)}</dd>
          </div>
        )}
      </dl>
      {unpriced.length > 0 && <div className="mt-3"><Missing text={`${unpriced.length} K2/K3-skade${unpriced.length === 1 ? "" : "r"} mangler en pris. Budgettet er for lavt, til I får et tilbud.`} /></div>}

      <details className="group/b mt-4 border-t border-[var(--g-edge)] pt-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">Budget <ChevronDown size={16} className="text-slate-400 transition-transform group-open/b:rotate-180" /></summary>
        {d.lines.length === 0 ? <p className="mt-2 text-[13px] text-slate-500">Intet valgt endnu. Vælg arbejde i rummene, eller ændr planen.</p> : (
          <table className="mt-2 w-full text-[13px]">
            <tbody className="tabular-nums">
              {top.map((l, i) => (
                <tr key={`${l.key}-${i}`} className="border-b border-slate-100 align-top">
                  <td className="py-1.5 pr-2">
                    <span className="text-slate-800">{l.label}</span>
                    {l.mandatory && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-900">Påkrævet</span>}
                    <span className="block text-[11px] text-slate-500">{l.qty.toLocaleString("da-DK")} × {l.price.toLocaleString("da-DK")} {UNIT_LABEL[l.unit]}</span>
                  </td>
                  <td className="py-1.5 text-right font-medium text-slate-900">{kr(l.amount)}</td>
                </tr>
              ))}
              <tr className="border-b border-slate-100"><td className="py-1.5 text-slate-600">Uforudset ({p.assumptions.contingencyPct} %)</td><td className="py-1.5 text-right text-slate-700">{kr(contingency)}</td></tr>
              <tr><td className="py-1.5 font-semibold text-slate-900">I alt</td><td className="py-1.5 text-right font-semibold text-slate-900">{kr(total)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500">Priser inkl. moms og løn, 2026. <Link href="/app/prisliste" className="font-medium text-emerald-800 hover:underline">Ret priserne</Link></p>
      </details>

      {d.value && (
        <details className="group/v mt-3 border-t border-[var(--g-edge)] pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">Sådan er værdien regnet <ChevronDown size={16} className="text-slate-400 transition-transform group-open/v:rotate-180" /></summary>
          {d.value.lines.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 text-[13px]">
              {d.value.lines.map((l) => <li key={l.key} className="flex justify-between gap-2 py-1.5"><span className="text-slate-700">{l.label}</span><span className="whitespace-nowrap tabular-nums text-slate-900">{approx(l.amount, true)}</span></li>)}
            </ul>
          )}
          <p className="mt-2 text-[12px] text-slate-500">{d.value.note} Planen dækker {Math.round(d.value.coveredShare * 100)} % af vejen op til et fuldt renoveret niveau.</p>
        </details>
      )}
      <button type="button" onClick={next} className={clsx(btn.primary, "mt-5 w-full justify-center shadow-btn ring-1 ring-inset ring-white/10")}>Videre til leje <ArrowRight size={16} /></button>
    </aside>
  );
}

/** Condition report: K2/K3 damage enters the budget and stays there unless removed on purpose. */
function ConditionReport({ p, update }: { p: Project; update: Update }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const rep = p.conditionReport;

  const read = async (f: File) => {
    setBusy(true); setErr(null);
    try {
      const { pdfPages } = await import("@/lib/mappe/pdf");
      const pages = await pdfPages(f);
      const items = parseConditionReport(pages.join("\n"));
      if (!items.length) setErr("Der blev ikke fundet K-karakterer i PDF&apos;en. Er det en scannet rapport, så tilføj skaderne selv herunder.");
      update((x) => ({ ...x, conditionReport: { fileName: f.name, uploadedAt: new Date().toISOString(), items, warnings: [] } }));
    } catch {
      setErr("PDF&apos;en kunne ikke læses.");
    }
    setBusy(false);
  };
  const setItem = (id: string, patch: Partial<ConditionItem>) => update((x) => ({ ...x, conditionReport: x.conditionReport ? { ...x.conditionReport, items: x.conditionReport.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) } : x.conditionReport }));
  const add = () => update((x) => ({ ...x, conditionReport: { fileName: x.conditionReport?.fileName ?? "Tilføjet manuelt", uploadedAt: x.conditionReport?.uploadedAt ?? new Date().toISOString(), warnings: [], items: [...(x.conditionReport?.items ?? []), { id: `m${Date.now().toString(36)}`, grade: "K2", text: "", cost: 0, included: true }] } }));

  return (
    <Section title="Tilstandsrapport" meta={rep ? `${rep.items.filter((i) => i.grade === "K3" || i.grade === "K2").length} K2/K3` : "Ikke uploadet"} action={
      <button type="button" onClick={() => file.current?.click()} disabled={busy} className={btn.ghost}>{busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} {rep ? "Ny PDF" : "Upload PDF"}</button>
    }>
      <input ref={file} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
      {!rep && <p className="text-[14px] text-slate-600">K2- og K3-skader fra tilstandsrapporten lægges i budgettet. PDF&apos;en læses i browseren og gemmes ikke.</p>}
      {err && <div className="mt-2"><Missing text={err} /></div>}
      {rep && (
        <div>
          <p className="text-[13px] text-slate-500">{rep.fileName} · {rep.items.filter((i) => i.grade === "K3").length} K3 · {rep.items.filter((i) => i.grade === "K2").length} K2 · {rep.items.filter((i) => i.grade === "K1").length} K1</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {rep.items.filter((i) => i.grade !== "K0").map((i) => {
              const serious = i.grade === "K2" || i.grade === "K3";
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
                  <input type="checkbox" aria-label="Med i budgettet" className="accent-emerald-700" checked={i.included}
                    onChange={(e) => { if (!e.target.checked && serious) setConfirm(i.id); else setItem(i.id, { included: e.target.checked }); }} />
                  <span className={clsx("rounded px-1.5 py-px text-[11px] font-bold", i.grade === "K3" ? "bg-rose-100 text-rose-800" : i.grade === "K2" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600")}>{i.grade}</span>
                  <input value={i.text} onChange={(e) => setItem(i.id, { text: e.target.value })} placeholder="Beskrivelse" className="h-9 min-w-0 flex-1 rounded-md border border-transparent px-2 text-[13px] hover:border-slate-200 focus:border-blue-500 focus:outline-none" />
                  <label className="flex items-center gap-1 text-[12px] text-slate-500">
                    <NumberInput aria-label="Pris" value={i.cost || ""} placeholder="Pris" onValueChange={(v) => setItem(i.id, { cost: Math.max(0, v ?? 0) })} className={clsx("h-9 w-28 rounded-md border px-2 text-right text-[13px] tabular-nums", serious && i.included && !i.cost ? "border-amber-400 bg-amber-50" : "border-slate-300")} /> kr
                  </label>
                  {confirm === i.id && (
                    <div className="w-full rounded-lg bg-amber-50 p-3 text-[13px] text-amber-950">
                      <p><b>{i.grade}-skader er alvorlige.</b> {i.grade === "K3" ? "K3 betyder, at skaden allerede har ført til skader på andre bygningsdele eller vil gøre det snart." : "K2 betyder, at skaden bør udbedres snart."} Fjern den kun, hvis sælger udbedrer den, eller I har dokumentation for, at den er udbedret.</p>
                      <div className="mt-2 flex gap-2"><button type="button" className={btn.secondary} onClick={() => { setItem(i.id, { included: false }); setConfirm(null); }}>Fjern alligevel</button><button type="button" className={btn.ghost} onClick={() => setConfirm(null)}>Behold</button></div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button type="button" onClick={add} className={clsx(btn.ghost, "mt-2")}><Plus size={14} /> Tilføj skade</button>
    </Section>
  );
}

/** Lines like "K3 Tag: ..." or "K2. Vinduer ...". Grades K0–K3 and UN. */
export function parseConditionReport(text: string): ConditionItem[] {
  const out: ConditionItem[] = [];
  const seen = new Set<string>();
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    const m = line.match(/(?:^|\s)(K[0-3]|UN)\b[\s.:\-–]*(.{8,220})$/);
    if (!m) continue;
    const grade = m[1] as ConditionItem["grade"];
    const t = m[2].replace(/\b(K[0-3]|UN)\b.*$/, "").trim();
    if (t.length < 8 || /^(=|karakter|skade|ingen)/i.test(t)) continue;
    const key = `${grade}|${t.slice(0, 60).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `k${out.length}`, grade, text: t, cost: 0, included: grade === "K2" || grade === "K3" });
  }
  return out;
}

function Illustration({ p, roomId, roomName, kind, work, update }: { p: Project; roomId: string; roomName: string; kind: RoomKind; work: string[]; update: Update }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mine = p.illustrations.filter((i) => i.roomId === roomId);
  const make = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projekter/${p.id}/illustration`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roomId, roomName, kind, work, photo: p.listing.images[0] ?? null }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; url?: string; prompt?: string; error?: string } | null;
    setBusy(false);
    if (!j?.ok || !j.url) return setErr(j?.error ?? "Illustrationen kunne ikke laves.");
    update((x) => ({ ...x, illustrations: [...x.illustrations, { roomId, url: j.url!, prompt: j.prompt ?? "", createdAt: new Date().toISOString() }] }));
  };
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <button type="button" onClick={make} disabled={busy} className={btn.ghost}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} strokeWidth={1.8} />} Lav en illustration af rummet efter</button>
      {busy && <p className="text-[12px] text-slate-500">Det tager 30–90 sekunder.</p>}
      {err && <p className="text-[12px] text-rose-700">{err}</p>}
      {mine.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {mine.map((i) => (
            <figure key={i.url} className="relative overflow-hidden rounded-lg">
              <img src={i.url} alt={`Illustration af ${roomName} efter renovering`} className="aspect-[4/3] w-full object-cover" />
              <figcaption className="absolute left-2 top-2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">Illustration, ikke et foto</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

/** Whole-home work: windows (count), electrics, pipes, insulation. */
function HomeWork({ p, update }: { p: Project; update: Update }) {
  return (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-[14px] font-semibold text-slate-900">Hele boligen</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {HOME_WORK.map((k) => k === "vinduer" ? (
                <label key={k} className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 px-3 text-[14px] text-slate-700">
                  {HOME_LABEL[k]}
                  <NumberInput aria-label="Antal vinduer" value={p.selection.home.vinduer ?? 0} onValueChange={(v) => update((x) => ({ ...x, selection: { ...x.selection, home: { ...x.selection.home, vinduer: Math.min(60, Math.max(0, v ?? 0)) } } }))} className="h-8 w-16 rounded-md border border-slate-300 px-2 tabular-nums" />
                </label>
              ) : (
                <label key={k} className={clsx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px]", p.selection.home[k] ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-700")}>
                  <input type="checkbox" className="accent-emerald-700" checked={!!p.selection.home[k]} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, home: { ...x.selection.home, [k]: e.target.checked ? 1 : 0 } } }))} />{HOME_LABEL[k]}
                </label>
              ))}
            </div>
          </div>
  );
}
