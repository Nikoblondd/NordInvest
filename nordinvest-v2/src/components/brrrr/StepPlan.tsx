"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Combine, ImagePlus, Loader2, Plus, RefreshCw, MousePointer2, Ruler, Scissors, Sparkles, Square, SquarePlus, Trash2, Undo2 } from "lucide-react";
import { Segmented, btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";
import { chosenFor, drawingFloors, drawingFor, firstFloor, floorInText, isStandIn } from "@/lib/brrrr/plan-floors";
import { EMPTY_PLAN, FLOOR_LABEL, adjacent, floorsIn, onFloor, withFloor, areaCheck, fitToBbr, innerWalls, mergeRooms, overlapArea, planArea, resolveOverlaps, roomArea, scalePlan, ROOM_LABEL, type Bearing, type Plan, type RoomKind } from "@/lib/brrrr/floorplan";
import type { Derived } from "@/lib/brrrr/model";
import type { Project } from "@/lib/brrrr/project";
import type { Update } from "./ProjectApp";
import { PlanCanvas, type Mode } from "./PlanCanvas";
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
  const editing = p.plan.keep !== true;
  // The plan "Behold" made from the area is not drawn over a real drawing: drawing starts from scratch.
  const before = editing && isStandIn(p.plan.before) ? EMPTY_PLAN : p.plan.before ?? EMPTY_PLAN;
  const ownPrefix = `/api/projekter/${p.id}/plantegning/billede`;
  const own = p.plan.imageUrl?.startsWith(ownPrefix) ? p.plan.imageUrl : null;
  const listingImgs = useMemo(() => Array.from(new Set(p.listing.floorPlanImages.map(planImageUrl).filter((u): u is string => !!u))), [p.listing.floorPlanImages]);
  const images = useMemo(() => (own && !listingImgs.includes(own) ? [own, ...listingImgs] : listingImgs), [own, listingImgs]);
  const [bad, setBad] = useState<string[]>([]);
  // Which floor each of the listing's drawings shows (printed on it). A floor never borrows another floor's drawing.
  const dFloors = useMemo(() => drawingFloors(listingImgs, p.listing.planFloors, p.listing.type), [listingImgs, p.listing.planFloors, p.listing.type]);
  const [floor, setFloor] = useState<number>(() => (editing && before.rooms.length ? floorsIn(before)[0] : firstFloor(listingImgs, dFloors, planImageUrl(p.plan.imageUrl))));
  const view = useMemo(() => onFloor(before, floor), [before, floor]);
  const floors = floorsIn(before);
  const chosenFloors = [...(p.plan.imageUrl ? [0] : []), ...Object.entries(p.plan.floorImages ?? {}).filter(([, v]) => v.url).map(([k]) => Number(k))];
  const floorChoices = Array.from(new Set([...(editing ? [...floors, 0] : []), ...Object.values(dFloors), ...chosenFloors, floor])).sort((a, b) => a - b);
  const multi = editing ? floorChoices.length > 1 || p.listing.type !== "lejlighed" : floorChoices.length > 1;
  const fi = floor === 0 ? null : p.plan.floorImages?.[String(floor)];
  const img = (() => { const u = drawingFor(floor, planImageUrl(chosenFor(p.plan, floor)), listingImgs, dFloors); return u && !bad.includes(u) ? u : null; })();
  const imgCrop = !img ? null : img === own ? p.plan.ownCrop ?? null : p.listing.planCrops?.[img] ?? null;
  // No size set yet: guess it from the official area, assuming the drawing (crop) covers about the home plus walls.
  const guessW = imgCrop && d.area ? Math.round(Math.sqrt((d.area * 1.15) / (imgCrop[2] * imgCrop[3] * 0.667)) * 10) / 10 : 12;
  const widthM = (floor === 0 ? p.plan.imageWidthM : fi?.widthM ?? p.plan.imageWidthM) ?? guessW;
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
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; url?: string; crop?: [number, number, number, number] | null; error?: string } | null;
    if (!j?.ok || !j.url) return setUpload({ busy: false, error: j?.error ?? "Billedet kunne ikke gemmes. Prøv igen." });
    const url = j.url;
    update((x) => ({ ...x, plan: { ...imgPatch(x.plan, url, view.rooms.length ? widthM : defaultWidth(c.aspect)), ownCrop: j.crop ?? null } }));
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
    const j = (await r?.json().catch(() => null)) as { floorPlans?: string[]; crops?: Record<string, [number, number, number, number]>; floors?: Record<string, number | null> } | null;
    const found = (j?.floorPlans ?? []).filter((u) => !p.listing.floorPlanImages.includes(u));
    if (found.length) update((x) => ({ ...x, listing: { ...x.listing, floorPlanImages: [...x.listing.floorPlanImages, ...found], plansChecked: true, planCrops: { ...x.listing.planCrops, ...j?.crops }, planFloors: { ...x.listing.planFloors, ...j?.floors } } }));
    else setNotice("Vi fandt stadig ingen plantegning i annoncen. Indsæt et billede af den, eller tegn på gitteret.");
    setFinding(false);
  }, [p.id, p.listing.floorPlanImages, update]);
  // Older projects kept every picture the broker called a plan: sort them once (dead links, doubles and 3D renders out).
  useEffect(() => {
    if ((p.listing.plansChecked && p.listing.planFloors) || !p.listing.floorPlanImages.length) return;
    let live = true;
    void fetch(`/api/projekter/${p.id}/plantegning?check=1`).then((r) => r.json()).then((j: { ok?: boolean; floorPlans?: string[]; crops?: Record<string, [number, number, number, number]>; floors?: Record<string, number | null> }) => {
      if (!live || !j.ok || !j.floorPlans) return;
      const keep = j.floorPlans;
      update((x) => {
        const cur = planImageUrl(x.plan.imageUrl);
        // A choice that is no longer among the drawings is dropped, never replaced by another drawing.
        const stays = !cur || cur.startsWith("/") || keep.includes(cur);
        return { ...x, listing: { ...x.listing, floorPlanImages: keep, plansChecked: true, planCrops: j.crops ?? {}, planFloors: j.floors ?? {} }, plan: stays ? x.plan : { ...x.plan, imageUrl: null } };
      });
    }).catch(() => null);
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, p.listing.plansChecked, !!p.listing.planFloors]);

  useEffect(() => {
    if (images.length || !p.listing.url) return;
    const k = `ni_fp_${p.id}`;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* private mode: just look */ }
    void findPlans();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);

  const current = img;
  const cropFor = (u: string | null) => (!u ? null : u === own ? p.plan.ownCrop ?? null : p.listing.planCrops?.[u] ?? null);
  useEffect(() => {
    if (!current) { setAspect(null); return; }
    setAspect(null);
    const im = new Image();
    im.onload = () => setAspect(im.naturalHeight / im.naturalWidth);
    im.onerror = () => setAspect(0.75);
    im.src = current;
  }, [current]);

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

  const thumbs = images.filter((u) => !bad.includes(u));
  const goFloor = (f: number) => { setFloor(f); setSel(null); setWall(null); setMergeFirst(null); setHistory([]); };
  // A drawing labelled with a floor opens that floor; an unlabelled one becomes this floor's drawing.
  const pick = (u: string) => (dFloors[u] !== undefined && dFloors[u] !== floor ? goFloor(dFloors[u]) : update((x) => ({ ...x, plan: imgPatch(x.plan, u) })));
  const tools: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "draw", label: "Tegn", icon: <Square size={17} strokeWidth={1.8} /> },
    { id: "select", label: "Vælg", icon: <MousePointer2 size={17} strokeWidth={1.8} /> },
    { id: "extend", label: "Udvid", icon: <SquarePlus size={17} strokeWidth={1.8} /> },
    { id: "merge", label: "Saml", icon: <Combine size={17} strokeWidth={1.8} /> },
    { id: "split", label: "Del", icon: <Scissors size={17} strokeWidth={1.8} /> },
  ];
  const hint = mode === "draw" ? "Træk en firkant for hvert rum."
    : mode === "select" ? "Tryk på et rum eller en væg."
    : mode === "extend" ? (room ? `Træk et stykke ud fra ${room.name.toLowerCase()}.` : "Tryk på det rum, der skal udvides.")
    : mode === "merge" ? (mergeFirst ? "Tryk på rummet ved siden af." : "Tryk på det første rum.")
    : "Tryk, hvor rummet skal deles.";
  const drawnArea = Math.round(planArea(before) * 10) / 10;
  const label = "text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400";

  return (
    <div className="space-y-4">
      <LayoutChoice p={p} d={d} update={update} />

      <section className="relative">
        {/* The stage: the plan fills most of the screen; the tools float in a glass panel at its side. */}
        <div
          onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes("Files")) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void takeFile(e.dataTransfer.files?.[0]); }}
          // Always white paper, also in the dark theme: plans are drawn black on white.
          style={{ background: editing ? "linear-gradient(#eef2ef 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, #eef2ef 1px, transparent 1px) 0 0 / 24px 24px, #fff" : "#fff" }}
          data-testid="plan-stage" className="relative h-[62dvh] min-h-[420px] overflow-hidden rounded-[26px] border border-slate-200 shadow-[0_18px_50px_-30px_rgba(15,19,17,0.35)] lg:h-[min(80dvh,900px)] lg:pr-[324px]">
          <div className="flex h-full w-full items-center justify-center p-3 sm:p-5">
            {!editing ? (
              current ? (
                aspect == null ? <Loader2 className="animate-spin text-slate-400" /> : (() => {
                  // The drawing itself, cut free of the picture's white margins.
                  const c = cropFor(current) ?? [0, 0, 1, 1];
                  return (
                    <svg role="img" aria-label={`Plantegning, ${FLOOR_LABEL(floor).toLowerCase()}`} viewBox={`${c[0]} ${c[1] * aspect} ${c[2]} ${c[3] * aspect}`} className="h-full w-full">
                      <image href={current} data-crop={c.join(",")} x={0} y={0} width={1} height={aspect} preserveAspectRatio="none" onError={() => setBad((b) => [...b, current])} />
                    </svg>
                  );
                })()
              ) : (
                <div className="max-w-sm text-center">
                  <p className="text-[16px] font-semibold text-slate-900">{finding ? "Leder efter plantegningen…" : listingImgs.length ? `Annoncen har ingen tegning af ${floorInText(floor)}` : "Ingen plantegning i annoncen"}</p>
                  <p className="mt-1 text-[14px] text-slate-500">{listingImgs.length ? "Vælg en anden etage, eller læg et billede ind." : "Læg et billede ind, hvis I har den. I kan godt regne videre uden."}</p>
                  <button type="button" onClick={() => fileRef.current?.click()} className={clsx(btn.secondary, "mt-4")}><ImagePlus size={15} strokeWidth={1.8} /> Læg plantegning ind</button>
                </div>
              )
            ) : img && aspect == null ? (
              <Loader2 className="animate-spin text-slate-400" />
            ) : (
              <PlanCanvas label={`Plantegning, ${FLOOR_LABEL(floor).toLowerCase()}`} plan={view} onChange={setView} mode={mode} selected={mergeFirst ?? sel} onSelect={onSelectRoom} selectedWall={wall} onSelectWall={setWall} onNotice={setNotice}
                image={img && showImage ? { url: img, widthM, aspect: aspect ?? 0.75, opacity: 0.6, crop: cropFor(img) } : img ? { url: "data:,", widthM, aspect: aspect ?? 0.75, opacity: 0, crop: cropFor(img) } : null}
                bearing={before.bearing} splitAxis={axis} drawKind={kind} className="block h-full max-h-full w-full touch-none select-none" />
            )}
          </div>
          {editing && !img && listingImgs.length > 0 && (
            <p className="pointer-events-none absolute left-4 top-4 max-w-[min(420px,calc(100%-2rem))] rounded-xl bg-white/90 px-3 py-2 text-[13px] text-slate-600 shadow-sm ring-1 ring-slate-200">
              <b className="font-semibold text-slate-900">Annoncen har ingen tegning af {floorInText(floor)}.</b> Tegn rummene på gitteret, eller læg et billede ind.
            </p>
          )}
          {(dragging || upload.busy) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80 ring-2 ring-inset ring-blue-500">
              <p className="flex items-center gap-2 text-[14px] font-medium text-slate-800">{upload.busy ? <><Loader2 size={16} className="animate-spin" /> Lægger billedet ind…</> : <><ImagePlus size={16} /> Slip billedet her</>}</p>
            </div>
          )}
        </div>

        <aside aria-label="Værktøjer" className="ni-pane mt-3 flex flex-col rounded-[22px] lg:absolute lg:inset-y-3 lg:right-3 lg:mt-0 lg:w-[300px]">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            {editing && (
              <div>
                <div className="flex items-center justify-between">
                  <p className={label}>Værktøj</p>
                  <button type="button" onClick={undo} disabled={!history.length} className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-900/5 disabled:opacity-40"><Undo2 size={14} /> Fortryd</button>
                </div>
                <div role="radiogroup" aria-label="Værktøj" className="mt-2 grid grid-cols-5 gap-1 rounded-2xl bg-slate-900/[0.04] p-1">
                  {tools.map((t) => (
                    <button key={t.id} type="button" role="radio" aria-checked={mode === t.id} onClick={() => { setMode(t.id); setMergeFirst(null); setNotice(null); }}
                      style={mode === t.id ? { background: "var(--g-active)", boxShadow: "var(--g-active-shadow)", color: "var(--g-icon-on)" } : undefined}
                      className={clsx("flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11.5px] font-semibold", mode === t.id ? "" : "text-slate-500 hover:text-slate-900")}>
                      {t.icon}{t.label}
                    </button>
                  ))}
                </div>
                {mode === "draw" && (
                  <select value={kind} onChange={(e) => setKind(e.target.value as RoomKind)} className={clsx(input, "mt-2 h-10 text-[14px]")} aria-label="Rumtype for nye rum">
                    {KINDS.map((k) => <option key={k} value={k}>{ROOM_LABEL[k]}</option>)}
                  </select>
                )}
                {mode === "split" && <div className="mt-2"><Segmented label="Retning" size="sm" value={axis} onChange={setAxis} options={[{ id: "x", label: "Lodret" }, { id: "y", label: "Vandret" }]} /></div>}
                <p className="mt-2 text-[13px] text-slate-500">{hint}</p>
                {notice && <p className="mt-1 text-[13px] font-medium text-amber-800">{notice}</p>}
              </div>
            )}

            {editing && room && (
              <div className="ni-well space-y-2.5 rounded-2xl p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[14px] font-semibold text-slate-900">{m2(Math.round(roomArea(room) * 10) / 10)}</p>
                  <button type="button" aria-label="Slet rum" onClick={() => { setBefore({ ...before, rooms: before.rooms.filter((r) => r.id !== room.id), openings: before.openings.filter((o) => o.roomId !== room.id) }); setSel(null); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                </div>
                <input aria-label="Navn" value={room.name} onChange={(e) => setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, name: e.target.value } : r)) })} className={clsx(input, "h-10 text-[14px]")} />
                <select aria-label="Type" value={room.kind} onChange={(e) => { const k = e.target.value as RoomKind; setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, kind: k, name: r.name === ROOM_LABEL[r.kind] ? ROOM_LABEL[k] : r.name } : r)) }); }} className={clsx(input, "h-10 text-[14px]")}>
                  {KINDS.map((k) => <option key={k} value={k}>{ROOM_LABEL[k]}</option>)}
                </select>
                {room.rects.length === 1 && (
                  <div className="grid grid-cols-2 gap-2">
                    {(["w", "h"] as const).map((dim) => (
                      <label key={dim} className="text-[12px] font-medium text-slate-500">{dim === "w" ? "Bredde" : "Dybde"} (m)
                        <NumberInput decimals={2} group={false} value={Math.round(room.rects[0][dim] * 100) / 100}
                          onValueChange={(v) => { if (v == null || v < 0.4) return; setBefore({ ...before, rooms: before.rooms.map((r) => (r.id === room.id ? { ...r, rects: [{ ...r.rects[0], [dim]: v }] } : r)) }); }}
                          className={clsx(input, "mt-1 h-10 text-[14px] tabular-nums")} />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {editing && w && (
              <div className="ni-well rounded-2xl p-3">
                <p className="text-[14px] font-semibold text-slate-900">Væg, {w.length.toFixed(1).replace(".", ",")} m</p>
                <p className="mt-0.5 text-[13px] text-slate-500">Mellem {w.rooms.map((id) => before.rooms.find((r) => r.id === id)?.name ?? "?").join(" og ").toLowerCase()}. Bærende?</p>
                <div className="mt-2"><Segmented label="Bærende" size="sm" value={(before.bearing[w.key] ?? "") as Bearing | ""} onChange={(b) => setBefore({ ...before, bearing: { ...before.bearing, [w.key]: b as Bearing } })}
                  options={[{ id: "ja", label: "Ja" }, { id: "nej", label: "Nej" }, { id: "måske", label: "Ved ikke" }]} /></div>
              </div>
            )}

            {multi && (
              <div>
                <p className={label}>Etage</p>
                <div role="group" aria-label="Etage" className="mt-2 flex flex-wrap gap-1.5">
                  {floorChoices.map((f) => (
                    <button key={f} type="button" aria-pressed={f === floor} onClick={() => goFloor(f)}
                      style={f === floor ? { background: "var(--g-active)", boxShadow: "var(--g-active-shadow)", color: "var(--g-icon-on)" } : undefined}
                      className={clsx("h-8 rounded-full px-3 text-[13px] font-semibold", f === floor ? "" : "bg-slate-900/[0.04] text-slate-600 hover:text-slate-900")}>{FLOOR_LABEL(f)}</button>
                  ))}
                  {editing && !floorChoices.includes(-1) && <button type="button" onClick={() => goFloor(-1)} className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-slate-500 hover:text-slate-900"><Plus size={13} /> Kælder</button>}
                  {editing && <button type="button" onClick={() => goFloor(Math.max(0, ...floorChoices) + 1)} className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-slate-500 hover:text-slate-900"><Plus size={13} /> Etage</button>}
                </div>
              </div>
            )}

            <div>
              <p className={label}>{editing ? "Tegning" : "Plantegninger"}</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {thumbs.map((u, i) => (
                  <button key={u} type="button" onClick={() => pick(u)} aria-label={u === own ? "Eget billede" : dFloors[u] !== undefined ? `Plantegning, ${FLOOR_LABEL(dFloors[u]).toLowerCase()}` : `Plantegning ${i + 1}`} aria-pressed={u === current}
                    className={clsx("relative aspect-[4/3] overflow-hidden rounded-xl bg-white ring-1", u === current ? "ring-2 ring-[var(--g-icon-on)]" : "ring-slate-200 hover:ring-slate-300")}>
                    <img src={u} referrerPolicy="no-referrer" onError={() => setBad((b) => [...b, u])} alt="" className="h-full w-full object-contain" />
                    {(u === own || dFloors[u] !== undefined) && <span className="absolute inset-x-0 bottom-0 bg-slate-900/70 py-0.5 text-center text-[10px] font-medium text-white">{u === own ? "Eget" : FLOOR_LABEL(dFloors[u])}</span>}
                  </button>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()} disabled={upload.busy} aria-label="Læg et billede ind"
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-slate-300 text-[11px] font-semibold text-slate-500 hover:border-slate-400 hover:text-slate-800">
                  {upload.busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} strokeWidth={1.8} />} Eget
                </button>
              </div>
              {!thumbs.length && p.listing.url && <button type="button" onClick={findPlans} disabled={finding} className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-slate-900">{finding ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Søg i annoncen igen</button>}
              {upload.error && <p className="mt-2 text-[13px] text-rose-700">{upload.error}</p>}
              {editing && img && (
                <div className="mt-3 space-y-2">
                  <label className="flex items-center justify-between text-[13px] text-slate-600">Vis tegningen <input type="checkbox" checked={showImage} onChange={(e) => setShowImage(e.target.checked)} className="h-4 w-4 accent-[var(--g-icon-on)]" /></label>
                  <label className="block text-[13px] text-slate-600">
                    <span className="flex justify-between"><span>Målestok</span><span className="tabular-nums">{(widthM * (imgCrop?.[2] ?? 1)).toFixed(1).replace(".", ",")} m bred</span></span>
                    <input type="range" min={3} max={60} step={0.1} value={widthM} onChange={(e) => { const v = Number(e.target.value); update((x) => ({ ...x, plan: imgPatch(x.plan, img, v) })); }} className="mt-1 w-full accent-[var(--g-icon-on)]" />
                  </label>
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ""; }} />
            </div>

            {editing && (
              <div>
                <p className={label}>Areal</p>
                <p className="mt-1.5 text-[14px] text-slate-700"><b className="tabular-nums text-slate-900">{m2(drawnArea)}</b> tegnet{d.area ? <> af {m2(d.area)}</> : null}</p>
                {before.rooms.length > 0 && !check.ok && <p className="mt-1 text-[13px] text-amber-800">{check.message}</p>}
                {overlap > 0.1 && <button type="button" onClick={() => setBefore(resolveOverlaps(before))} className="mt-1 text-[13px] font-semibold text-amber-800 underline underline-offset-2">Ret {overlap.toFixed(1).replace(".", ",")} m² overlap</button>}
                <div className="mt-2 grid gap-1.5">
                  {img && <button type="button" onClick={readAi} disabled={!aiReady || ai.busy} className={clsx(btn.secondary, "min-h-[38px] text-[13px]")}>{ai.busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} strokeWidth={1.8} />} {ai.busy ? "Læser tegningen…" : "Læs rummene automatisk"}</button>}
                  {before.rooms.length > 0 && d.area ? <button type="button" onClick={fit} className={clsx(btn.ghost, "min-h-[36px] text-[13px]")}><Ruler size={14} strokeWidth={1.8} /> Tilpas målestok til arealet</button> : null}
                </div>
                {ai.error && <p className="mt-2 text-[13px] text-rose-700">{ai.error}</p>}
              </div>
            )}

            {editing && afterStale && (
              <button type="button" onClick={() => update((x) => ({ ...x, plan: { ...x.plan, after: null }, selection: { ...x.selection, rooms: {}, bearingRemoved: [] } }))} className="text-[13px] font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">Start efter-planen forfra</button>
            )}
          </div>
          <div className="border-t border-slate-900/5 p-3">
            <button type="button" onClick={next} className={clsx(btn.primary, "w-full shadow-btn ring-1 ring-inset ring-white/10")}>Videre til arkitekten <ArrowRight size={16} /></button>
          </div>
        </aside>
      </section>
    </div>
  );
}
