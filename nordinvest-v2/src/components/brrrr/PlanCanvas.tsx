"use client";

/*
 * The floor plan on screen: rooms as rectangles in metres, walls derived from
 * them. One component draws a plan read-only (before/after), lets you trace
 * rooms on top of the listing's floor plan image, and is the architect editor
 * (select, merge, split, move walls). All edits go through lib/brrrr/floorplan.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { bounds, innerWalls, moveWall, newId, roomArea, splitRoom, subtractAll, walls, ROOM_LABEL, type Plan, type Rect, type RoomKind, type Wall } from "@/lib/brrrr/floorplan";

export type Mode = "view" | "select" | "draw" | "extend" | "split" | "merge";
export type Highlight = { changed?: Set<string>; removedWalls?: Wall[]; newWalls?: Wall[]; dimUntouched?: boolean };

const KIND_FILL: Partial<Record<RoomKind, string>> = {
  koekken: "#fef3c7", alrum: "#fde68a", bad: "#dbeafe", toilet: "#dbeafe", stue: "#f1f5f9", vaerelse: "#ecfdf5", altan: "#f8fafc",
};

export function PlanCanvas({
  plan, onChange, mode = "view", selected, onSelect, selectedWall, onSelectWall, image, highlight, bearing, splitAxis = "x", drawKind = "vaerelse", className, label, onNotice,
}: {
  plan: Plan;
  onChange?: (p: Plan) => void;
  mode?: Mode;
  selected?: string | null;
  onSelect?: (roomId: string | null) => void;
  selectedWall?: string | null;
  onSelectWall?: (key: string | null) => void;
  image?: { url: string; widthM: number; aspect: number; opacity?: number; crop?: [number, number, number, number] | null } | null;
  highlight?: Highlight;
  bearing?: Record<string, string>;
  splitAxis?: "x" | "y";
  drawKind?: RoomKind;
  className?: string;
  label: string;
  /** Short message to the user, e.g. when a drawn shape lands entirely on other rooms. */
  onNotice?: (msg: string | null) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ kind: "draw"; x: number; y: number } | { kind: "wall"; key: string; base: Plan; vertical: boolean } | null>(null);

  const box = useMemo(() => {
    const b = bounds(plan);
    if (image) {
      // The image's frame, grown to take in rooms drawn outside it (e.g. after the image was scaled down).
      // With a crop, only the part of the picture with the drawing on it (broker plans have wide white margins).
      const iw = image.widthM, ih = image.widthM * image.aspect;
      const c = image.crop;
      const f = c ? { x: c[0] * iw, y: c[1] * ih, w: c[2] * iw, h: c[3] * ih } : { x: 0, y: 0, w: iw, h: ih };
      if (!plan.rooms.length) return f;
      const x0 = Math.min(f.x, b.x), y0 = Math.min(f.y, b.y), x1 = Math.max(f.x + f.w, b.x + b.w), y1 = Math.max(f.y + f.h, b.y + b.h);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const pad = Math.max(b.w, b.h) * 0.06 + 0.3;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }, [plan, image]);
  // Labels at least ~10 px on screen, also on a narrow phone.
  const [px, setPx] = useState(0);
  useEffect(() => {
    const el = svg.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setPx(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fs = Math.max(Math.max(box.w, box.h) / 42, px ? (10 * box.w) / px : 0);
  const all = useMemo(() => walls(plan), [plan]);
  const inner = useMemo(() => new Set(innerWalls(plan).map((w) => w.key)), [plan]);

  // Snap to existing room edges (so neighbouring rooms share a wall exactly), else to 5 cm.
  const snap = (v: number, axis: "x" | "y") => {
    const lines = plan.rooms.flatMap((r) => r.rects.flatMap((q) => (axis === "x" ? [q.x, q.x + q.w] : [q.y, q.y + q.h])));
    // At most 15 cm, so a narrow room (a hallway, a toilet) is not swallowed by the neighbour's line.
    const tol = Math.min(fs * 0.5, 0.15);
    let best: number | null = null;
    for (const l of lines) if (Math.abs(l - v) < tol && (best === null || Math.abs(l - v) < Math.abs(best - v))) best = l;
    return best ?? Math.round(v * 20) / 20;
  };
  const toPlan = (e: React.PointerEvent | React.MouseEvent) => {
    const s = svg.current;
    if (!s) return { x: 0, y: 0 };
    const pt = s.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const m = s.getScreenCTM()?.inverse();
    const r = m ? pt.matrixTransform(m) : pt;
    return { x: r.x, y: r.y };
  };
  const roomAt = (x: number, y: number) => plan.rooms.find((r) => r.rects.some((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h));

  const onDown = (e: React.PointerEvent) => {
    const t = e.target as Element;
    const p = toPlan(e);
    const wallKey = t.getAttribute("data-wall");
    if ((mode === "draw" || (mode === "extend" && selected)) && onChange) {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      const x = snap(p.x, "x"), y = snap(p.y, "y");
      drag.current = { kind: "draw", x, y };
      setDraft({ x, y, w: 0, h: 0 });
      return;
    }
    if (wallKey && mode === "select") {
      onSelectWall?.(wallKey);
      onSelect?.(null);
      const w = all.find((x) => x.key === wallKey);
      if (w && !w.outer && onChange) {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: "wall", key: wallKey, base: plan, vertical: Math.abs(w.x1 - w.x2) < 0.02 };
      }
      return;
    }
    const room = roomAt(p.x, p.y);
    if (mode === "split" && room && onChange) {
      const ri = room.rects.findIndex((q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h);
      const at = splitAxis === "x" ? Math.round(p.x * 20) / 20 : Math.round(p.y * 20) / 20;
      const res = splitRoom(plan, room.id, ri, splitAxis, at);
      if (res.newRoomId) { onChange(res.plan); onSelect?.(res.newRoomId); }
      return;
    }
    onSelectWall?.(null);
    onSelect?.(room?.id ?? null);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = toPlan(e);
    if (mode === "split") setHover(p);
    const d = drag.current;
    if (!d) return;
    if (d.kind === "draw") {
      const x2 = snap(p.x, "x"), y2 = snap(p.y, "y");
      setDraft({ x: Math.min(d.x, x2), y: Math.min(d.y, y2), w: Math.abs(x2 - d.x), h: Math.abs(y2 - d.y) });
    } else if (d.kind === "wall" && onChange) {
      const to = Math.round((d.vertical ? p.x : p.y) * 20) / 20;
      const next = moveWall(d.base, d.key, to);
      if (next !== d.base) onChange(next);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "draw") {
      // Computed from the release point, not from state: a fast drag can release before the last move has rendered.
      const p = toPlan(e);
      const x2 = snap(p.x, "x"), y2 = snap(p.y, "y");
      let r = { x: Math.min(d.x, x2), y: Math.min(d.y, y2), w: Math.abs(x2 - d.x), h: Math.abs(y2 - d.y) };
      // Snapping can pull a small room shut; then the drawn size is used as it was.
      if (r.w < 0.4 || r.h < 0.4) {
        const rx = Math.round(p.x * 20) / 20, ry = Math.round(p.y * 20) / 20;
        r = { x: Math.min(d.x, rx), y: Math.min(d.y, ry), w: Math.abs(rx - d.x), h: Math.abs(ry - d.y) };
      }
      // In "extend", a plain tap (no drag) picks which room to extend.
      if (mode === "extend" && (r.w < 0.4 || r.h < 0.4)) {
        const hit = roomAt(p.x, p.y);
        if (hit) { onSelect?.(hit.id); onNotice?.(null); }
        setDraft(null);
        return;
      }
      if (onChange && r.w >= 0.4 && r.h >= 0.4) {
        // Never on top of another room: only the free floor inside the drawn shape is used.
        const target = mode === "extend" ? plan.rooms.find((x) => x.id === selected) : null;
        const parts = subtractAll(r, plan.rooms.flatMap((x) => x.rects));
        if (!parts.length) onNotice?.("Der er allerede rum på hele det sted. Tegn på et tomt område.");
        else if (target) {
          onChange({ ...plan, rooms: plan.rooms.map((x) => (x.id === target.id ? { ...x, rects: [...x.rects, ...parts] } : x)) });
          onNotice?.(null);
        } else {
          const id = newId("r");
          onChange({ ...plan, source: plan.source === "tom" ? "tegnet" : plan.source, rooms: [...plan.rooms, { id, name: ROOM_LABEL[drawKind], kind: drawKind, rects: parts }] });
          onSelect?.(id);
          onNotice?.(parts.length > 1 || parts[0].w * parts[0].h < r.w * r.h - 0.05 ? "Den del, der lå oven på andre rum, er skåret fra." : null);
        }
      }
      setDraft(null);
    }
    if (d?.kind === "wall") {
      // The wall's key changes when it moves; keep it selected by finding the wall nearest to where it ended.
      onSelectWall?.(null);
    }
  };

  const changed = highlight?.changed;
  const fmt = (n: number) => n.toFixed(1).replace(".", ",");
  const hoverRoom = mode === "split" && hover ? roomAt(hover.x, hover.y) : null;
  const hoverRect = hoverRoom?.rects.find((q) => hover && hover.x >= q.x && hover.x <= q.x + q.w && hover.y >= q.y && hover.y <= q.y + q.h);

  return (
    <svg ref={svg} role="img" aria-label={label} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      className={className ?? "h-auto w-full touch-none select-none"} style={{ cursor: mode === "draw" || mode === "extend" ? "crosshair" : mode === "split" ? "col-resize" : mode === "view" ? "default" : "pointer" }}
      onPointerDown={mode === "view" ? undefined : onDown} onPointerMove={mode === "view" ? undefined : onMove} onPointerUp={onUp} onPointerLeave={() => setHover(null)}>
      {image && <image href={image.url} data-crop={image.crop?.join(",")} x={0} y={0} width={image.widthM} height={image.widthM * image.aspect} opacity={image.opacity ?? 0.55} preserveAspectRatio="none" />}

      {plan.rooms.map((r) => {
        const isSel = selected === r.id;
        const dim = highlight?.dimUntouched && changed && !changed.has(r.id);
        const hot = changed?.has(r.id);
        return (
          <g key={r.id} data-room={r.id} opacity={dim ? 0.45 : 1}>
            {r.rects.map((q, i) => (
              <rect key={i} data-room={r.id} x={q.x} y={q.y} width={q.w} height={q.h}
                fill={isSel ? "rgba(37,99,235,0.18)" : hot ? "#dbeafe" : image ? "rgba(255,255,255,0.35)" : KIND_FILL[r.kind] ?? "#f8fafc"} />
            ))}
          </g>
        );
      })}

      {all.map((w) => {
        const b = bearing?.[w.key];
        const isSel = selectedWall === w.key;
        return (
          <line key={w.key} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} strokeLinecap="square"
            stroke={isSel ? "#2563eb" : b === "ja" ? "#b45309" : b === "måske" ? "#d97706" : "#0f172a"}
            strokeWidth={w.outer ? fs * 0.32 : b === "ja" ? fs * 0.3 : fs * 0.16} strokeDasharray={b === "måske" ? `${fs * 0.5} ${fs * 0.3}` : undefined} />
        );
      })}
      {highlight?.removedWalls?.map((w) => (
        <line key={`rm-${w.key}`} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="#e11d48" strokeWidth={fs * 0.28} strokeDasharray={`${fs * 0.45} ${fs * 0.3}`} />
      ))}
      {highlight?.newWalls?.map((w) => (
        <line key={`nw-${w.key}`} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="#059669" strokeWidth={fs * 0.3} />
      ))}

      {/* Wide invisible hit areas for inner walls, on top, so walls are easy to grab on a phone. */}
      {mode === "select" && all.filter((w) => inner.has(w.key)).map((w) => (
        <line key={`hit-${w.key}`} data-wall={w.key} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="transparent" strokeWidth={fs * 1.1} style={{ cursor: Math.abs(w.x1 - w.x2) < 0.02 ? "ew-resize" : "ns-resize" }} />
      ))}

      {plan.rooms.map((r) => {
        const big = r.rects.reduce((a, q) => (q.w * q.h > a.w * a.h ? q : a), r.rects[0]);
        if (!big) return null;
        const dim = highlight?.dimUntouched && changed && !changed.has(r.id);
        const small = Math.min(big.w, big.h) < fs * 3.2;
        return (
          <g key={`t-${r.id}`} pointerEvents="none" opacity={dim ? 0.5 : 1}>
            <text x={big.x + big.w / 2} y={big.y + big.h / 2 - (small ? 0 : fs * 0.35)} textAnchor="middle" fontSize={small ? fs * 0.75 : fs} fontWeight={600} fill="#0f172a">{r.name}</text>
            {!small && <text x={big.x + big.w / 2} y={big.y + big.h / 2 + fs * 0.85} textAnchor="middle" fontSize={fs * 0.82} fill="#475569">{fmt(roomArea(r))} m²</text>}
          </g>
        );
      })}

      {hoverRect && hover && (
        splitAxis === "x"
          ? <line x1={hover.x} y1={hoverRect.y} x2={hover.x} y2={hoverRect.y + hoverRect.h} stroke="#2563eb" strokeWidth={fs * 0.16} strokeDasharray={`${fs * 0.4} ${fs * 0.25}`} pointerEvents="none" />
          : <line x1={hoverRect.x} y1={hover.y} x2={hoverRect.x + hoverRect.w} y2={hover.y} stroke="#2563eb" strokeWidth={fs * 0.16} strokeDasharray={`${fs * 0.4} ${fs * 0.25}`} pointerEvents="none" />
      )}
      {draft && <rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} fill="rgba(37,99,235,0.12)" stroke="#2563eb" strokeWidth={fs * 0.12} pointerEvents="none" />}
      {draft && draft.w > 0.3 && <text x={draft.x + draft.w / 2} y={draft.y + draft.h / 2} textAnchor="middle" fontSize={fs} fill="#1d4ed8" fontWeight={600} pointerEvents="none">{fmt(draft.w)} × {fmt(draft.h)} m</text>}
    </svg>
  );
}
