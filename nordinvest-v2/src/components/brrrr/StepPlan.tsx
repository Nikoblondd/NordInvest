"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Combine, ImagePlus, Loader2, Plus, RefreshCw, MousePointer2, Ruler, Scissors, Sparkles, Square, SquarePlus, Trash2, Undo2 } from "lucide-react";
import { Segmented, btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { EMPTY_PLAN, FLOOR_LABEL, adjacent, floorsIn, onFloor, withFloor, areaCheck, fitToBbr, innerWalls, mergeRooms, overlapArea, planArea, resolveOverlaps, roomArea, scalePlan, ROOM_LABEL, type Bearing, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas, type Mode } from "./PlanCanvas";
import { Missing, Panel, Source } from "./parts";
import { LayoutChoice } from "./LayoutChoice";
import { planImageUrl } from "@/lib/brrrr/plan-image";
import { m2 } from "./fmt";
import { NumberInput } from "@/components/ui/NumberInput";

const KINDS = Object.keys(ROOM_LABEL) as RoomKind[];

/**
 * Shrink a picture in the browser before upload: longest side at most 1600 px,
 * WebP (JPEG where WebP is missing), white behind transparent PNGs. A phone
 * photo of 4 MB ends at a few hundred KB, which keeps storage small.
 */
async function compress(file: Blob): Promise<{ blob: Blob; aspect: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    if (!im.naturalWidth || !im.naturalHeight) return null;
    for (const [max, q] of [[1600, 0.82], [1200, 0.7]] as const) {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext("2d");
      if (!g) return null;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      let blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", q));
      if (!blob || blob.type !== "image/webp") blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
      if (blob && blob.size <= 1_400_000) return { blob, aspect: c.height / c.width };
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

export function StepPlan({ p, d, update, aiReady, next }: { p: Project; d: Derived; update: Update; aiReady: boolean; next: () => void }) {
  const [draw] = useState(false);
  const before = p.plan.before ?? EMPTY_PLAN;
  const ownPrefix = `/api/projekter/${p.id}/plantegning/billede`;
  const own = p.plan.imageUrl?.startsWith(ownPrefix) ? p.plan.imageUrl : null;
  const images = useMemo(() => Array.from(new Set([...(own ? [own] : []), ...p.listing.floorPlanImages].map(planImageUrl).filter((u): u is string => !!u))), [own, p.listing.floorPlanImages]);
  const [bad, setBad] = useState<string[]>([]);
  const shown = images.filter((u) => !bad.includes(u));
  const chosen = planImageUrl(p.plan.imageUrl);
  const keepImg = chosen && shown.includes(chosen) ? chosen : shown[0] ?? null;
  const [floor, setFloor] = useState<number>(() => floorsIn(before)[0] ?? 0);
  const view = useMemo(() => onFloor(before, floor), [before, floor]);
  const floors = floorsIn(before);
  const multi = floors.length > 1 || floor !== 0 || p.listing.type !== "lejlighed";
  const fi = floor === 0 ? null : p.plan.floorImages?.[String(floor)];
  const img = floor === 0 ? planImageUrl(p.plan.imageUrl) ?? images[0] ?? null : fi?.url ?? null;
  const widthM = (floor === 0 ? p.plan.imageWidthM : fi?.widthM ?? p.plan.imageWidthM) ?? 12;
  /** Set the drawing (and its width) for the floor being drawn. */
  const imgPatch = (pl: Project["plan"], url: string | null, w?: number | null): Project["plan"] => floor === 0
    ? { ...pl, imageUrl: url, imageWidthM: w === undefined ? pl.imageWidthM : w }
    : { ...pl, floorImages: { ...pl.floorImages, [String(floor)]: { url, widthM: w === undefined ? pl.floorImages?.[String(floor)]?.widthM ?? pl.imageWidthM : w } } };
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
  const [upload, setUpload] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [dragging, setDragging] = useState(false);
  const [finding, setFinding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // A sensible first size for a new image: a floor plan fills roughly half the picture, so area ≈ 0,55 · width² · aspect.
  const defaultWidth = (a: number) => (d.area ? Math.min(60, Math.max(4, Math.round(Math.sqrt(d.area / (0.55 * a)) * 10) / 10)) : 12);

  const takeFile = useCallback(async (file: Blob | null | undefined) => {
    if (!file || !file.type.startsWith("image/")) { setUpload({ busy: false, error: "Det er ikke et billede. Brug JPG, PNG eller WebP (fx et skærmbillede)." }); return; }
    setUpload({ busy: true, error: null });
    const c = await compress(file);
    if (!c) return setUpload({ busy: false, error: "Billedet kunne ikke læses. Prøv et skærmbillede i stedet." });
    const r = await fetch(`/api/projekter/${p.id}/plantegning/billede`, { method: "POST", headers: { "content-type": c.blob.type }, body: c.blob }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
    if (!j?.ok || !j.url) return setUpload({ busy: false, error: j?.error ?? "Billedet kunne ikke gemmes. Prøv igen." });
    const url = j.url;
    update((x) => ({ ...x, plan: imgPatch(x.plan, url, view.rooms.length ? widthM : defaultWidth(c.aspect)) }));
    setShowImage(true);
    setUpload({ busy: false, error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, update, d.area, floor, view.rooms.length, widthM]);

  // Paste a screenshot anywhere on this step (not while typing in a field).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const file = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void takeFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  // Projects imported before the broker's page was searched: look for the plan once.
  const findPlans = useCallback(async () => {
    setFinding(true);
    const r = await fetch(`/api/projekter/${p.id}/plantegning`).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { floorPlans?: string[] } | null;
    const found = (j?.floorPlans ?? []).filter((u) => !p.listing.floorPlanImages.includes(u));
    if (found.length) update((x) => ({ ...x, listing: { ...x.listing, floorPlanImages: [...x.listing.floorPlanImages, ...found] }, plan: { ...x.plan, imageUrl: x.plan.imageUrl ?? found[0] } }));
    else setNotice("Vi fandt stadig ingen plantegning i annoncen. Indsæt et billede af den, eller tegn på gitteret.");
    setFinding(false);
  }, [p.id, p.listing.floorPlanImages, update]);
  useEffect(() => {
    if (images.length || !p.listing.url) return;
    const k = `ni_fp_${p.id}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* private mode: just look */ }
    void findPlans();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);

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
  const setView = (sub: Plan) => setBefore(withFloor(before, floor, sub));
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
    const sc = (w: number | null | undefined) => (w ? Math.round(w * k * 100) / 100 : w);
    update((x) => ({ ...x, plan: { ...x.plan, before: scalePlan(before, k), after: x.plan.after ? scalePlan(x.plan.after, k) : null, imageWidthM: sc(x.plan.imageWidthM ?? 12),
      floorImages: x.plan.floorImages ? Object.fromEntries(Object.entries(x.plan.floorImages).map(([f, v]) => [f, { ...v, widthM: sc(v.widthM ?? x.plan.imageWidthM) }])) : undefined } }));
  };

  const readAi = async () => {
    if (!img) return;
    setAi({ busy: true, error: null });
    const r = await fetch(`/api/projekter/${p.id}/plantegning`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ imageUrl: img, area: d.area, aspect }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; plan?: Plan; widthM?: number; error?: string } | null;
    if (!j?.ok || !j.plan) return setAi({ busy: false, error: j?.error ?? "Plantegningen kunne ikke læses. Tegn rummene selv." });
    setHistory((h) => [...h, before]);
    update((x) => ({ ...x, plan: { ...imgPatch(x.plan, img, j.widthM ?? widthM), before: withFloor(x.plan.before ?? EMPTY_PLAN, floor, j.plan!), after: null } }));
    setAi({ busy: false, error: null });
    setMode("select");
  };

  return (
    <div className="space-y-5">
    <LayoutChoice p={p} d={d} update={update} next={next} />
    {p.plan.keep === true && !draw && (
      <>
        <Panel title="Plantegning" action={
          <button type="button" onClick={() => fileRef.current?.click()} disabled={upload.busy} className={clsx(btn.ghost, "text-[13px]")}>
            {upload.busy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} strokeWidth={1.8} />} {shown.length ? "Læg en anden ind" : "Læg plantegning ind"}
          </button>
        }>
          {keepImg ? (
            <>
              <img src={keepImg} referrerPolicy="no-referrer" onError={() => setBad((b) => [...b, keepImg])} alt={`Plantegning af ${p.title}`} className="block max-h-[72vh] w-full rounded-lg bg-white object-contain" />
              {shown.length > 1 && (
                <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                  {shown.map((u, i) => (
                    <button key={u} type="button" onClick={() => update((x) => ({ ...x, plan: { ...x.plan, imageUrl: u } }))} aria-label={`Plantegning ${i + 1}`} aria-pressed={u === keepImg}
                      className={clsx("h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-white", u === keepImg ? "border-blue-600" : "border-slate-200")}>
                      <img src={u} referrerPolicy="no-referrer" onError={() => setBad((b) => [...b, u])} alt="" className="h-full w-full object-contain" />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center">
              <p className="text-[15px] font-medium text-slate-900">{finding ? "Leder efter plantegningen i annoncen" : "Der er ingen plantegning i annoncen"}</p>
              <p className="mt-1 text-[14px] text-slate-600">Læg et billede ind, hvis I har den. Det er ikke nødvendigt for at regne videre.</p>
            </div>
          )}
          {upload.error && <p className="mt-2 text-[13px] text-rose-700">{upload.error}</p>}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ""; }} />
        </Panel>
        <div className="flex justify-end">
          <button type="button" onClick={next} className={clsx(btn.primary, "shadow-btn ring-1 ring-inset ring-white/10")}>Videre til renovering <ArrowRight size={16} /></button>
        </div>
      </>
    )}
    {!(p.plan.keep === true && !draw) && (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <Panel title="Plantegning som den er i dag" action={
          <div className="flex items-center gap-1">
            <button type="button" onClick={undo} disabled={!history.length} className={btn.ghost} aria-label="Fortryd"><Undo2 size={15} /></button>
          </div>
        }>
          <div className="-mx-1 mb-3 flex items-stretch gap-2 overflow-x-auto px-1 pb-1">
            {images.length > 1 && images.map((u, i) => (
              <button key={u} type="button" onClick={() => update((x) => ({ ...x, plan: imgPatch(x.plan, u) }))}
                className={clsx("relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-white", u === img ? "border-blue-600" : "border-slate-200")} aria-label={u === own ? "Eget billede" : `Plantegning ${i + 1}`}>
                <img src={u} referrerPolicy="no-referrer" alt="" className="h-full w-full object-contain" />
                {u === own && <span className="absolute inset-x-0 bottom-0 bg-slate-900/70 py-0.5 text-center text-[10px] font-medium text-white">Eget</span>}
              </button>
            ))}
            <button type="button" onClick={() => fileRef.current?.click()} disabled={upload.busy}
              className={clsx("flex shrink-0 items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50", images.length > 1 ? "h-16" : "min-h-[40px]")}>
              {upload.busy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} strokeWidth={1.8} />}
              {own ? "Skift eget billede" : "Indsæt eget billede"}
            </button>
            {!images.length && p.listing.url && (
              <button type="button" onClick={findPlans} disabled={finding} className={clsx(btn.ghost, "shrink-0 text-[13px]")}>
                {finding ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Søg i annoncen igen
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {upload.error && <p className="-mt-1 mb-2 text-[13px] text-rose-700">{upload.error}</p>}

          {multi && (
            <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
              <Segmented label="Etage" size="sm" value={String(floor)} onChange={(v) => { setFloor(Number(v)); setSel(null); setWall(null); setMergeFirst(null); setHistory([]); }}
                options={Array.from(new Set([...floors, 0, floor])).sort((a, b) => a - b).map((f) => {
                  const a = planArea(onFloor(before, f));
                  return { id: String(f), label: <>{FLOOR_LABEL(f)}{a > 0 && <span className="font-normal text-slate-400">{Math.round(a)} m²</span>}</> };
                })} />
              {!floors.includes(-1) && floor !== -1 && <button type="button" onClick={() => { setFloor(-1); setSel(null); setWall(null); setHistory([]); }} className={clsx(btn.ghost, "text-[13px]")}><Plus size={14} /> Kælder</button>}
              <button type="button" onClick={() => { setFloor(Math.max(0, ...floors, floor) + 1); setSel(null); setWall(null); setHistory([]); }} className={clsx(btn.ghost, "text-[13px]")}><Plus size={14} /> {FLOOR_LABEL(Math.max(0, ...floors, floor) + 1)}</button>
            </div>
          )}
          {multi && floor !== 0 && !img && images.length > 0 && <p className="-mt-1 mb-2 text-[13px] text-slate-500">Vælg tegningen af {FLOOR_LABEL(floor).toLowerCase()} ovenfor, eller tegn på gitteret.</p>}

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
            {mode === "draw" ? "Træk en firkant for hvert rum."
              : mode === "select" ? "Tryk på et rum eller en væg for at rette den."
              : mode === "extend" ? (room ? `Træk et stykke ud fra ${room.name.toLowerCase()}.` : "Tryk først på det rum, der skal udvides.")
              : mode === "merge" ? (mergeFirst ? "Tryk nu på rummet ved siden af." : "Tryk på det første rum.")
              : "Tryk, hvor rummet skal deles."}
          </p>
          {notice && <p className="mt-1 text-[13px] font-medium text-amber-800">{notice}</p>}
          {overlap > 0.1 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950">
              <span className="min-w-0 flex-1">{overlap.toFixed(1).replace(".", ",")} m² er tegnet to gange (rum oven i hinanden). Det giver forkert areal.</span>
              <button type="button" onClick={() => setBefore(resolveOverlaps(before))} className={clsx(btn.secondary, "min-h-[34px] px-2.5 text-[13px]")}>Ret overlap</button>
            </div>
          )}

          <div
            onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes("Files")) { e.preventDefault(); setDragging(true); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void takeFile(e.dataTransfer.files?.[0]); }}
            className="relative mt-3 overflow-hidden rounded-xl border border-slate-200 bg-[linear-gradient(#f1f5f9_1px,transparent_1px),linear-gradient(90deg,#f1f5f9_1px,transparent_1px)] bg-[size:24px_24px]">
            {img && aspect == null ? (
              <div className="flex h-64 items-center justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
            ) : (
              <PlanCanvas label={`Plantegning før, ${FLOOR_LABEL(floor).toLowerCase()}`} plan={view} onChange={setView} mode={mode} selected={mergeFirst ?? sel} onSelect={onSelectRoom} selectedWall={wall} onSelectWall={setWall} onNotice={setNotice}
                image={img && showImage ? { url: img, widthM, aspect: aspect ?? 0.75, opacity: 0.6 } : img ? { url: "data:,", widthM, aspect: aspect ?? 0.75, opacity: 0 } : null}
                bearing={before.bearing} splitAxis={axis} drawKind={kind} className="block h-auto max-h-[70vh] w-full touch-none select-none" />
            )}
            {(dragging || upload.busy) && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80 ring-2 ring-inset ring-blue-500">
                <p className="flex items-center gap-2 text-[14px] font-medium text-slate-800">{upload.busy ? <><Loader2 size={16} className="animate-spin" /> Lægger billedet ind…</> : <><ImagePlus size={16} /> Slip billedet her</>}</p>
              </div>
            )}
          </div>
          {img && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <label htmlFor="imgw" className="text-[13px] font-medium text-slate-700">Tegningens størrelse</label>
              <input id="imgw" type="range" min={3} max={60} step={0.1} value={widthM}
                onChange={(e) => { const v = Number(e.target.value); update((x) => ({ ...x, plan: imgPatch(x.plan, img, v) })); }}
                className="min-w-[140px] flex-1 accent-blue-600" />
              <span className="w-24 text-right text-[13px] tabular-nums text-slate-600">{widthM.toFixed(1).replace(".", ",")} m bred</span>
            </div>
          )}
          {!img && !(floor !== 0 && images.length) && <p className="mt-2 text-[13px] text-slate-500">{finding ? "Leder efter plantegningen i annoncen og på mæglerens side…" : "Ingen plantegning i annoncen. Indsæt et billede (⌘/Ctrl+V eller træk det ind), eller tegn på gitteret."}</p>}
          {before.rooms.length > 0 && <Source text={`${before.source === "ai" ? "AI-aflæsning af annoncens plantegning, rettet af jer" : "Tegnet af jer"} oven på ${img ? (img === own ? "jeres eget billede" : "annoncens plantegning") : "et tomt gitter"}. Areal kontrolleret mod ${d.areaSource}.`} />}
        </Panel>
      </div>

      <aside className="min-w-0 space-y-4">
        <Panel title="AI-aflæsning">
          <p className="text-[14px] text-slate-600">Læser rum og mål fra tegningen. Tjek resultatet bagefter.</p>
          <button type="button" onClick={readAi} disabled={!aiReady || !img || ai.busy} className={clsx(btn.secondary, "mt-3 w-full")}>
            {ai.busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} strokeWidth={1.8} />} Læs plantegningen
          </button>
          {!aiReady && <p className="mt-2 text-[12px] text-slate-500">AI-nøglen (OPENAI_API_KEY) er ikke sat på serveren endnu. Indtil da tegner I rummene selv; det tager et par minutter.</p>}
          {!img && aiReady && <p className="mt-2 text-[12px] text-slate-500">Indsæt først et billede af plantegningen.</p>}
          {ai.error && <p className="mt-2 text-[13px] text-rose-700">{ai.error}</p>}
        </Panel>

        <Panel title="Areal">
          <p className="text-[14px] text-slate-700">Tegnet: <b className="tabular-nums">{m2(Math.round(planArea(before) * 10) / 10)}</b> · {d.areaSource}: <b className="tabular-nums">{m2(d.area)}</b></p>
          {floors.length > 1 && <p className="mt-1 text-[13px] text-slate-500">{floors.map((f) => `${FLOOR_LABEL(f)} ${Math.round(planArea(onFloor(before, f)))} m²`).join(" · ")}</p>}
          {before.rooms.length > 0 && (check.ok ? <p className="mt-2 text-[13px] text-emerald-800">{check.message}</p> : <div className="mt-2"><Missing text={check.message} /></div>)}
          <button type="button" onClick={fit} disabled={!d.area || !before.rooms.length} className={clsx(btn.secondary, "mt-3 w-full")}><Ruler size={15} strokeWidth={1.8} /> Ret målestokken til arealet</button>
          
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
    )}
    </div>
  );
}
