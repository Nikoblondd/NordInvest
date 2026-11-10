"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, Combine, FileUp, ImageIcon, Loader2, MousePointer2, Plus, Scissors, Sparkles, SquarePlus, ThumbsDown, ThumbsUp, Trash2, Undo2 } from "lucide-react";
import { Segmented, btn } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, adjacent, diffPlans, innerWalls, mergeRooms, resolveOverlaps, roomArea, splitRoom, ROOM_LABEL, type Bearing, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";
import { HOME_WORK, ROOM_WORK, UNIT_LABEL, normalizeSelection, suggest, type ConditionItem, type PriceList, type Suggestion } from "@/lib/brrrr/renovation";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas, type Mode } from "./PlanCanvas";
import { ArchitectCheck, MarketPanel } from "./Architect";
import { ideas, type ArchFix } from "@/lib/brrrr/architect";
import { Missing, Panel, Source } from "./parts";
import { approx, kr, m2, range } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];
const HOME_LABEL: Record<(typeof HOME_WORK)[number], string> = { vinduer: "Nye vinduer (antal)", el: "Ny el i hele boligen", vvs: "Nye rør og radiatorer", isolering: "Efterisolering af loft" };

export function StepRenovation({ p, d, update, prices, next }: { p: Project; d: Derived; update: Update; prices: PriceList; next: () => void }) {
  const before = p.plan.before ?? EMPTY_PLAN;
  const after = p.plan.after ?? before;
  const hasPlan = before.rooms.length > 0;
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
  const isFlat = p.listing.type === "lejlighed";
  const [picks, setPicks] = useState<string[]>([]);
  const aiPicks = useCallback((ids: string[]) => setPicks((cur) => (cur.join() === ids.join() ? cur : ids)), []);
  const [showImage, setShowImage] = useState(true);
  const asIsMid = d.value?.asIs.mid ?? null;
  const suggestions = useMemo(() => {
    if (!hasPlan || !d.ppmAt) return [];
    const all = [
      ...ideas(before, before, { prices, value: asIsMid, isFlat }),
      ...suggest({ plan: before, prices, ppmAt: d.ppmAt, condition: p.condition, yearBuilt: p.bbr?.yearBuilt ?? p.listing.yearBuilt, floors: p.bbr?.floors, isFlat, energyLabel: p.listing.energyLabel, rooms: p.listing.rooms, anchorPpm: d.anchor.ppm }),
    ];
    // The architect's picks first, then the best net effect.
    return all.sort((a, b) => (picks.includes(b.id) ? 1 : 0) - (picks.includes(a.id) ? 1 : 0) || (b.value.mid - b.cost.mid) - (a.value.mid - a.cost.mid));
  }, [hasPlan, before, prices, d.ppmAt, d.anchor.ppm, asIsMid, p.condition, p.bbr, p.listing, isFlat, picks]);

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
  const applied = (s: Suggestion) => {
    const a = s.apply;
    if (a.kind === "convert") return after.rooms.find((r) => r.id === a.roomId)?.kind === a.to;
    if (a.kind === "merge") return !after.rooms.some((r) => r.id === a.b);
    if (a.kind === "work") { const host = Object.keys(normalizeSelection({ ...p.selection, rooms: { [a.roomId]: [a.work] } }, before, after).rooms)[0]; return !!host && (d.selection.rooms[host] ?? []).includes(a.work); }
    if (a.kind === "home") return (HOME_WORK as readonly string[]).includes(a.work) ? !!p.selection.home[a.work as (typeof HOME_WORK)[number]] : after.rooms.length > 0 && after.rooms.every((r) => (d.selection.rooms[r.id] ?? []).includes(a.work));
    return after.rooms.length > before.rooms.length;
  };
  const apply = (s: Suggestion) => {
    const a = s.apply;
    if (a.kind === "convert") {
      if (!convert(a.roomId, a.to)) return;
      a.work.forEach((w) => setWork(a.roomId, w, true));
      if (a.moved) update((x) => ({ ...x, selection: { ...x.selection, [a.moved!]: true } }));
      setSel(a.roomId);
      return;
    }
    if (a.kind === "merge") return doMerge(a.a, a.b);
    if (a.kind === "work") return setWork(a.roomId, a.work, true);
    if (a.kind === "home") {
      if ((HOME_WORK as readonly string[]).includes(a.work)) return update((x) => ({ ...x, selection: { ...x.selection, home: { ...x.selection.home, [a.work]: a.qty } } }));
      return update((x) => ({ ...x, selection: { ...x.selection, rooms: Object.fromEntries(after.rooms.map((r) => [r.id, Array.from(new Set([...(x.selection.rooms[r.id] ?? []), a.work]))])) } }));
    }
    const room = after.rooms.find((r) => r.id === a.roomId);
    if (!room) return;
    const ri = room.rects.reduce((bi, q, i, arr) => (q.w * q.h > arr[bi].w * arr[bi].h ? i : bi), 0);
    const q = room.rects[ri];
    const ax = q.w >= q.h ? "x" : "y";
    const res = splitRoom(after, room.id, ri, ax, ax === "x" ? q.x + q.w / 2 : q.y + q.h / 2, "vaerelse");
    if (res.newRoomId) { setAfter(res.plan); setSel(res.newRoomId); }
  };

  const room = after.rooms.find((r) => r.id === sel) ?? null;
  const w = wall ? innerWalls(after).find((x) => x.key === wall) ?? null : null;
  const contingency = d.renovation * (p.assumptions.contingencyPct / 100);
  const net = d.value ? d.value.after.mid - d.value.asIs.mid * ((d.areaAfter ?? 1) / (d.area ?? 1)) - d.renovation - contingency : null;
  const unpriced = (p.conditionReport?.items ?? []).filter((c) => c.included && c.cost <= 0 && (c.grade === "K2" || c.grade === "K3"));

  return (
    <div className="space-y-4">
      {!hasPlan && <Missing text="Tegn plantegningen i trin 2 først. Uden den kan vægge og rum ikke ændres, og forslagene kan ikke regnes pr. rum." />}
      {hasPlan && !d.ppmAt && <Missing text="Uden en markedsværdi fra handler i området kan værdien efter renovering ikke regnes. Omkostningerne regnes stadig." />}

      {suggestions.length > 0 && (
        <Panel title="Forslag" action={<span className="text-[12px] text-slate-500">Regnet ud fra jeres plan, BBR og handlerne</span>}>
          <ul className="grid gap-3 md:grid-cols-2">
            {suggestions.map((s) => {
              const done = applied(s);
              const bad = s.verdict === "dårlig";
              return (
                <li key={s.id} className={clsx("flex flex-col rounded-xl border p-4", bad ? "border-rose-200 bg-rose-50/40" : picks.includes(s.id) ? "border-blue-300 bg-white ring-1 ring-blue-200" : "border-slate-200 bg-white")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {picks.includes(s.id) && <p className="mb-1 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700"><Sparkles size={12} /> Arkitekten anbefaler</p>}
                      <p className="text-[15px] font-semibold leading-snug text-slate-900">{s.title}</p>
                    </div>
                    <span className={clsx("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset",
                      s.verdict === "god" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : s.verdict === "tvivlsom" ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-rose-50 text-rose-800 ring-rose-200")}>
                      {s.verdict === "god" ? <ThumbsUp size={12} /> : s.verdict === "dårlig" ? <ThumbsDown size={12} /> : null}
                      {s.verdict === "god" ? "Godt køb" : s.verdict === "tvivlsom" ? "Tvivlsom" : "Dårlig idé"}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-600">{s.why}</p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                    <div><dt className="text-slate-500">Koster</dt><dd className="font-semibold tabular-nums text-slate-900">{range(s.cost.low, s.cost.high)}</dd></div>
                    <div><dt className="text-slate-500">Løfter værdien</dt><dd className="font-semibold tabular-nums text-slate-900">{range(s.value.low, s.value.high)}</dd></div>
                    <div><dt className="text-slate-500">Leje</dt><dd className="font-semibold tabular-nums text-slate-900">+{s.rentPct.toLocaleString("da-DK", { maximumFractionDigits: 1 })} %</dd></div>
                  </dl>
                  {bad && <p className="mt-2 text-[12px] font-medium text-rose-800">Selv i det høje skøn løfter det værdien mindre, end det koster.</p>}
                  {s.flags.map((f) => <p key={f} className="mt-2 flex gap-1.5 text-[12px] text-amber-900"><AlertTriangle size={13} className="mt-px shrink-0 text-amber-600" />{f}</p>)}
                  <div className="mt-auto pt-3">
                    {done ? <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-emerald-700"><Check size={14} /> Med i planen</span>
                      : <button type="button" onClick={() => apply(s)} className={clsx(bad ? btn.ghost : btn.secondary, "min-h-[38px]")}><Plus size={14} /> Tilføj til planen</button>}
                  </div>
                </li>
              );
            })}
          </ul>
          <Source text={`Værdiløft = andel af forskellen mellem boligens nuværende kr/m² og ${d.anchor.ppm ? `fuldt renoveret (${Math.round(d.anchor.ppm).toLocaleString("da-DK")} kr/m², ${d.anchor.source})` : "renoverede handler i området (85 %-punktet)"}. Et værelse mere: 1,5–6 % af værdien, et bad mere: 0,5–3 % (NordInvests skøn, størst i små boliger). Omkostning = jeres prisliste. Lejeeffekten er et skøn.`} />
        </Panel>
      )}

      {hasPlan && (
        <Panel title="Arkitekt" action={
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
            <div className="ml-auto lg:hidden"><Segmented label="Vis" size="sm" value={view} onChange={setView} options={[{ id: "foer", label: "Før" }, { id: "efter", label: "Efter" }]} /></div>
          </div>
          <p className="mt-2 text-[13px] text-slate-500">
            {mode === "select" ? "Tryk på et rum for at vælge arbejde, eller på en væg for at fjerne den. Træk i en væg for at flytte den." : mode === "extend" ? (room ? `Træk et stykke ud fra ${room.name.toLowerCase()} på tomt gulv, fx en tilbygning eller altan der lukkes ind.` : "Tryk først på det rum, der skal udvides.") : mode === "merge" ? (mergeFirst ? "Tryk nu på rummet ved siden af." : "Tryk på det første rum.") : "Tryk der, hvor det nye skillerum skal stå."}
          </p>
          {msg && <p className="mt-2 text-[13px] font-medium text-rose-700">{msg}</p>}

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <figure className={clsx("min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-2", view === "efter" && "hidden lg:block")}>
              <figcaption className="flex items-center justify-between gap-2 px-1 pb-1 text-[12px] font-semibold text-slate-500">
                <span>Før{p.plan.imageUrl && showImage ? " · annoncens plantegning" : " · optegnet"}</span>
                {p.plan.imageUrl && <button type="button" onClick={() => setShowImage((v) => !v)} className="rounded px-1.5 py-0.5 font-medium text-blue-700 hover:bg-blue-50">{showImage ? "Vis optegnet" : "Vis annoncens"}</button>}
              </figcaption>
              {p.plan.imageUrl && showImage
                ? <img src={p.plan.imageUrl} alt={`Annoncens plantegning af ${p.title}`} className="block h-auto max-h-[60vh] w-full rounded-lg bg-white object-contain" />
                : <PlanCanvas label="Plan før" plan={before} mode="view" highlight={{ removedWalls: diff.removedWalls, changed, dimUntouched: changed.size > 0 || diff.removedWalls.length > 0 }} bearing={before.bearing} className="block h-auto max-h-[60vh] w-full" />}
            </figure>
            <figure className={clsx("min-w-0 rounded-xl border border-blue-200 bg-white p-2", view === "foer" && "hidden lg:block")}>
              <figcaption className="px-1 pb-1 text-[12px] font-semibold text-blue-700">Efter</figcaption>
              <PlanCanvas label="Plan efter" plan={after} onChange={setAfter} mode={mode} selected={mergeFirst ?? sel} onSelect={onSelectRoom} selectedWall={wall} onSelectWall={setWall} onNotice={setMsg}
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
          <ArchitectCheck p={p} d={d} update={update} onFix={onFix} aiPicks={aiPicks} />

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
                    <label key={x.key} className={clsx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px]", on ? "border-blue-300 bg-blue-50 text-blue-900" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
                      <input type="checkbox" checked={on} onChange={(e) => setWork(room.id, x.key, e.target.checked)} className="accent-blue-600" />
                      {x.label} <span className="text-[12px] text-slate-500">{pr ? `${pr.price.toLocaleString("da-DK")} ${UNIT_LABEL[pr.unit]}` : ""}</span>
                    </label>
                  );
                })}
              </div>
              {(room.kind === "koekken" || room.kind === "alrum") && (
                <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-700"><input type="checkbox" className="accent-blue-600" checked={p.selection.movedKitchen} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, movedKitchen: e.target.checked } }))} /> Køkkenet flyttes hertil (nyt afløb og vand)</label>
              )}
              {(room.kind === "bad" || room.kind === "toilet") && (
                <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-700"><input type="checkbox" className="accent-blue-600" checked={p.selection.movedBath} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, movedBath: e.target.checked } }))} /> Badet flyttes hertil (afløb, faldstamme, vådrum)</label>
              )}
              <Illustration p={p} roomId={room.id} roomName={room.name} kind={room.kind} work={d.selection.rooms[room.id] ?? []} update={update} />
            </div>
          )}

          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-[14px] font-semibold text-slate-900">Hele boligen</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {HOME_WORK.map((k) => k === "vinduer" ? (
                <label key={k} className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 px-3 text-[14px] text-slate-700">
                  {HOME_LABEL[k]}
                  <NumberInput aria-label="Antal vinduer" value={p.selection.home.vinduer ?? 0} onValueChange={(v) => update((x) => ({ ...x, selection: { ...x.selection, home: { ...x.selection.home, vinduer: Math.min(60, Math.max(0, v ?? 0)) } } }))} className="h-8 w-16 rounded-md border border-slate-300 px-2 tabular-nums" />
                </label>
              ) : (
                <label key={k} className={clsx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px]", p.selection.home[k] ? "border-blue-300 bg-blue-50 text-blue-900" : "border-slate-200 text-slate-700")}>
                  <input type="checkbox" className="accent-blue-600" checked={!!p.selection.home[k]} onChange={(e) => update((x) => ({ ...x, selection: { ...x.selection, home: { ...x.selection.home, [k]: e.target.checked ? 1 : 0 } } }))} />{HOME_LABEL[k]}
                </label>
              ))}
            </div>
          </div>
        </Panel>
      )}

      <ConditionReport p={p} update={update} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Budget" action={<Link href="/app/prisliste" className="text-[13px] font-medium text-blue-700 hover:underline">Ret priserne</Link>}>
          {d.lines.length === 0 ? <p className="text-[14px] text-slate-500">Intet valgt endnu. Tilføj forslag, vælg arbejde i rummene, eller ændr planen.</p> : (
            <table className="w-full text-[13px]">
              <tbody className="tabular-nums">
                {d.lines.map((l, i) => (
                  <tr key={`${l.key}-${i}`} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2">
                      <span className="text-slate-800">{l.label}</span>
                      {l.mandatory && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-900">Påkrævet</span>}
                      <span className="block text-[12px] text-slate-500">{l.qty.toLocaleString("da-DK")} × {l.price.toLocaleString("da-DK")} {UNIT_LABEL[l.unit]}{l.source ? ` · ${l.source}` : ""}</span>
                    </td>
                    <td className="py-2 text-right font-medium text-slate-900">{kr(l.amount)}</td>
                  </tr>
                ))}
                <tr className="border-b border-slate-100"><td className="py-2 text-slate-600">Uforudset ({p.assumptions.contingencyPct} %)</td><td className="py-2 text-right text-slate-700">{kr(contingency)}</td></tr>
                <tr><td className="py-2 font-semibold text-slate-900">I alt inkl. moms</td><td className="py-2 text-right text-[15px] font-semibold text-slate-900">{kr(d.renovation + contingency)}</td></tr>
              </tbody>
            </table>
          )}
          {unpriced.length > 0 && <div className="mt-3"><Missing text={`${unpriced.length} K2/K3-skade${unpriced.length === 1 ? "" : "r"} fra tilstandsrapporten mangler en pris. Indtil I får et tilbud, er de regnet som 0 kr, så budgettet er for lavt.`} /></div>}
          <Source text="Jeres prisliste (standardpriser er NordInvests skøn inkl. moms og arbejdsløn 2026, til I erstatter dem med håndværkerens)." />
        </Panel>

        <Panel title="Værdi efter renovering">
          {!d.value ? <p className="text-[14px] text-slate-500">Kræver en markedsværdi fra handler i området (trin 1).</p> : (
            <div>
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-[12px] text-slate-500">Som den står</p><p className="text-[16px] font-semibold tabular-nums text-slate-900">{range(d.value.asIs.low, d.value.asIs.high)}</p></div>
                <div><p className="text-[12px] text-slate-500">Efter jeres plan</p><p className="text-[16px] font-semibold tabular-nums text-blue-800">{range(d.value.after.low, d.value.after.high)}</p></div>
              </div>
              {d.value.lines.length > 0 && (
                <ul className="mt-3 divide-y divide-slate-100 text-[13px]">
                  {d.value.lines.map((l) => <li key={l.key} className="flex justify-between gap-2 py-1.5"><span className="text-slate-700">{l.label} {l.share > 0 && <span className="text-slate-400">({Math.round(l.share * 100)} % af forskellen)</span>}</span><span className="whitespace-nowrap tabular-nums text-slate-900">{approx(l.amount, true)}</span></li>)}
                </ul>
              )}
              {net != null && d.renovation > 0 && (
                <p className={clsx("mt-3 rounded-lg px-3 py-2 text-[14px] font-medium", net >= 0 ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900")}>
                  Midt i spændet giver planen {approx(net, true)} efter renovering og uforudset.
                </p>
              )}
              <p className="mt-3 text-[12px] text-slate-500">{d.value.note} Planen dækker {Math.round(d.value.coveredShare * 100)} % af forskellen op til et fuldt renoveret niveau.</p>
            </div>
          )}
        </Panel>
      </div>

      <MarketPanel p={p} d={d} update={update} />

      <div className="flex justify-end"><button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til leje <ArrowRight size={16} /></button></div>
    </div>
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
    <Panel title="Tilstandsrapport" action={
      <button type="button" onClick={() => file.current?.click()} disabled={busy} className={btn.ghost}>{busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} {rep ? "Ny PDF" : "Upload PDF"}</button>
    }>
      <input ref={file} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ""; }} />
      {!rep && <p className="text-[14px] text-slate-600">Upload tilstandsrapporten. K2- og K3-skader kommer automatisk med i budgettet og kan kun fravælges med en advarsel. PDF&apos;en læses i jeres browser og gemmes ikke.</p>}
      {err && <div className="mt-2"><Missing text={err} /></div>}
      {rep && (
        <div>
          <p className="text-[13px] text-slate-500">{rep.fileName} · {rep.items.filter((i) => i.grade === "K3").length} K3 · {rep.items.filter((i) => i.grade === "K2").length} K2 · {rep.items.filter((i) => i.grade === "K1").length} K1</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {rep.items.filter((i) => i.grade !== "K0").map((i) => {
              const serious = i.grade === "K2" || i.grade === "K3";
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
                  <input type="checkbox" aria-label="Med i budgettet" className="accent-blue-600" checked={i.included}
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
    </Panel>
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
