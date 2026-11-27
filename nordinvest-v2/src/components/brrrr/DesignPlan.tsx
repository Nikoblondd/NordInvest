"use client";

/*
 * The plan as a drawing, rendered from geometry only (never an image model):
 * walls derived from the rooms, doors with their swing, windows, open passages,
 * room names with m² and measurements. In "efter" mode, walls that go are dashed
 * red, new walls and doors are green, and changed rooms are tinted.
 */
import { useMemo } from "react";
import { bounds, floorsIn, onFloor, roomArea, walls, FLOOR_LABEL, type Plan, type Rect, type Room, type RoomKind, type Wall } from "@/lib/brrrr/floorplan";
import { openingSeg } from "@/lib/brrrr/design";

const FILL: Partial<Record<RoomKind, string>> = { koekken: "#F6EFD9", alrum: "#F3EAD0", bad: "#E3ECF7", toilet: "#E3ECF7", stue: "#F4F3EF", vaerelse: "#EEF4EE", kontor: "#EEF4EE", altan: "#F8F8F6", gang: "#F7F6F3", entre: "#F7F6F3" };
const INK = "#0F1311", GREEN = "#17603A", RED = "#C2410C", BLUE = "#2F62D0";
const n1 = (x: number) => x.toLocaleString("da-DK", { maximumFractionDigits: 1 });
const n2 = (x: number) => x.toLocaleString("da-DK", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
type Line = { x1: number; y1: number; x2: number; y2: number; key: string };
/** Parts of the walls in `a` that no wall in `b` covers (1-D, per line). A wall split in two is not "removed". */
function minus(a: Wall[], b: Wall[]): Line[] {
  const out: Line[] = [];
  for (const w of a) {
    const v = Math.abs(w.x1 - w.x2) < 0.03;
    const c = v ? w.x1 : w.y1;
    let parts: [number, number][] = [v ? [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)] : [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]];
    for (const o of b) {
      if ((Math.abs(o.x1 - o.x2) < 0.03) !== v || Math.abs((v ? o.x1 : o.y1) - c) > 0.03) continue;
      const lo = v ? Math.min(o.y1, o.y2) : Math.min(o.x1, o.x2), hi = v ? Math.max(o.y1, o.y2) : Math.max(o.x1, o.x2);
      parts = parts.flatMap(([p, q]) => (hi <= p || lo >= q ? [[p, q]] : [[p, Math.max(p, lo)], [Math.min(q, hi), q]].filter(([x, y]) => y - x > 0.05) as [number, number][]));
    }
    parts.forEach(([p, q], i) => out.push(v ? { x1: c, x2: c, y1: p, y2: q, key: `${w.key}-${i}` } : { y1: c, y2: c, x1: p, x2: q, key: `${w.key}-${i}` }));
  }
  return out;
}

const largest = (r: Room): Rect => r.rects.reduce((b, q) => (q.w * q.h > b.w * b.h ? q : b), r.rects[0]);

export function DesignPlan({ plan, before, mode, focus, label, className }: { plan: Plan; before?: Plan; mode: "før" | "efter"; focus?: string | null; label: string; className?: string }) {
  const floors = floorsIn(plan);
  return (
    <div className={className}>
      {floors.map((f) => (
        <div key={f}>
          {floors.length > 1 && <p className="mb-1 text-[12px] font-semibold text-slate-600">{FLOOR_LABEL(f)}</p>}
          <Floor plan={onFloor(plan, f)} before={before ? onFloor(before, f) : undefined} mode={mode} focus={focus} label={`${label}${floors.length > 1 ? `, ${FLOOR_LABEL(f).toLowerCase()}` : ""}`} />
        </div>
      ))}
    </div>
  );
}

function Floor({ plan, before, mode, focus, label }: { plan: Plan; before?: Plan; mode: "før" | "efter"; focus?: string | null; label: string }) {
  const b = bounds(plan);
  const pad = Math.max(b.w, b.h) * 0.05 + 0.4;
  const vb = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 + 0.6 };
  const fs = Math.max(0.2, Math.min(0.36, Math.max(b.w, b.h) / 34));
  const all = useMemo(() => walls(plan), [plan]);
  const diff = useMemo(() => {
    if (mode !== "efter" || !before) return null;
    const wb = walls(before);
    const sig = (r: Room) => `${r.kind}|${r.rects.map((q) => [q.x, q.y, q.w, q.h].map((n) => Math.round(n * 100)).join(",")).sort().join(";")}`;
    const bs = new Map(before.rooms.map((r) => [r.id, sig(r)]));
    return { removed: minus(wb.filter((w) => !w.outer), all), added: minus(all.filter((w) => !w.outer), wb), changed: new Set(plan.rooms.filter((r) => bs.get(r.id) !== sig(r)).map((r) => r.id)) };
  }, [mode, before, plan, all]);
  const changed = diff?.changed ?? new Set<string>();
  const beforeDoors = new Set((before?.openings ?? []).map((o) => o.id));
  const closed = mode === "efter" && before ? before.openings.filter((o) => o.kind !== "vindue" && !plan.openings.some((x) => x.id === o.id)).map((o) => openingSeg(before, o)).filter((x): x is NonNullable<typeof x> => !!x) : [];
  const T_OUT = 0.2, T_IN = 0.1;

  return (
    <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label={label} className="block h-auto w-full">
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#FFFFFF" />
      {plan.rooms.map((r) => r.rects.map((q, i) => (
        <rect key={`${r.id}-${i}`} x={q.x} y={q.y} width={q.w} height={q.h} fill={changed.has(r.id) ? "#DDF2E5" : FILL[r.kind] ?? "#F5F5F2"} opacity={focus && focus !== r.id ? 0.45 : 1} />
      )))}
      {focus && plan.rooms.filter((r) => r.id === focus).flatMap((r) => r.rects).map((q, i) => <rect key={`f${i}`} x={q.x} y={q.y} width={q.w} height={q.h} fill="none" stroke={GREEN} strokeWidth={0.08} strokeDasharray="0.25 0.12" />)}
      {all.map((w) => (
        <line key={w.key} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={INK} strokeWidth={w.outer ? T_OUT : T_IN} strokeLinecap="square" />
      ))}
      {(diff?.added ?? []).map((w) => <line key={`nw-${w.key}`} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={GREEN} strokeWidth={0.14} strokeLinecap="square" />)}
      {(diff?.removed ?? []).map((w) => (
        <line key={`rm-${w.key}`} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={RED} strokeWidth={0.09} strokeDasharray="0.22 0.14" />
      ))}
      {closed.map((s, i) => <line key={`cl-${i}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={RED} strokeWidth={0.16} strokeOpacity={0.85} />)}
      {plan.openings.map((o) => {
        const s = openingSeg(plan, o);
        if (!s) return null;
        const outer = all.some((w) => w.outer && (Math.abs(w.x1 - w.x2) < 0.03 ? Math.abs(w.x1 - s.x1) < 0.03 && Math.abs(s.x1 - s.x2) < 0.03 : Math.abs(w.y1 - s.y1) < 0.03 && Math.abs(s.y1 - s.y2) < 0.03) && Math.min(s.x1, s.x2) >= Math.min(w.x1, w.x2) - 0.03 && Math.max(s.x1, s.x2) <= Math.max(w.x1, w.x2) + 0.03 && Math.min(s.y1, s.y2) >= Math.min(w.y1, w.y2) - 0.03 && Math.max(s.y1, s.y2) <= Math.max(w.y1, w.y2) + 0.03);
        const gapW = (outer ? T_OUT : T_IN) + 0.04;
        const isNew = mode === "efter" && before && !beforeDoors.has(o.id);
        const color = isNew ? GREEN : o.kind === "vindue" ? BLUE : INK;
        const gap = <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#FFFFFF" strokeWidth={gapW} />;
        if (o.kind === "vindue") {
          const hz = Math.abs(s.y1 - s.y2) < 0.03, d = 0.05;
          return (
            <g key={o.id}>{gap}
              <line x1={s.x1} y1={s.y1 - (hz ? d : 0)} x2={s.x2} y2={s.y2 - (hz ? d : 0)} transform={hz ? undefined : `translate(${-d} 0)`} stroke={color} strokeWidth={0.03} />
              <line x1={s.x1} y1={s.y1 + (hz ? d : 0)} x2={s.x2} y2={s.y2 + (hz ? d : 0)} transform={hz ? undefined : `translate(${d} 0)`} stroke={color} strokeWidth={0.03} />
            </g>
          );
        }
        if (o.kind === "åbning") return <g key={o.id}>{gap}<line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={color} strokeWidth={0.02} strokeDasharray="0.08 0.08" /></g>;
        // A door: leaf and quarter arc on the side of the room it is stored on.
        const room = plan.rooms.find((r) => r.id === o.roomId);
        const q = room?.rects[o.rect];
        const hz = Math.abs(s.y1 - s.y2) < 0.03;
        const w = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        const inward = q ? (hz ? (q.y + q.h / 2 > s.y1 ? 1 : -1) : (q.x + q.w / 2 > s.x1 ? 1 : -1)) : 1;
        const hx = Math.min(s.x1, s.x2), hy = Math.min(s.y1, s.y2);
        const leaf = hz ? { x2: hx, y2: hy + inward * w } : { x2: hx + inward * w, y2: hy };
        const end = hz ? { x: hx + w, y: hy } : { x: hx, y: hy + w };
        const sweep = hz ? (inward > 0 ? 0 : 1) : (inward > 0 ? 1 : 0);
        return (
          <g key={o.id}>{gap}
            <line x1={hx} y1={hy} x2={leaf.x2} y2={leaf.y2} stroke={color} strokeWidth={0.04} />
            <path d={`M${leaf.x2} ${leaf.y2} A${w} ${w} 0 0 ${sweep} ${end.x} ${end.y}`} fill="none" stroke={color} strokeWidth={0.02} />
          </g>
        );
      })}
      {plan.rooms.map((r) => {
        const q = largest(r);
        const small = Math.min(q.w, q.h) < 1.6;
        const f = small ? fs * 0.78 : fs;
        return (
          <g key={`l-${r.id}`} fontFamily="var(--font-geist), system-ui, sans-serif" textAnchor="middle" fill={INK} opacity={focus && focus !== r.id ? 0.5 : 1}>
            <text x={q.x + q.w / 2} y={q.y + q.h / 2 - f * 0.4} fontSize={f} fontWeight={600}>{r.name}</text>
            <text x={q.x + q.w / 2} y={q.y + q.h / 2 + f * 0.85} fontSize={f * 0.82} fillOpacity={0.7}>{n1(roomArea(r))} m²{small || q.w < 2.6 || r.rects.length > 1 ? "" : ` · ${n2(q.w)} × ${n2(q.h)} m`}</text>
          </g>
        );
      })}
      {/* scale bar */}
      <g transform={`translate(${b.x} ${b.y + b.h + pad * 0.55})`} fontFamily="var(--font-geist), system-ui, sans-serif" fontSize={fs * 0.7} fill={INK}>
        <rect x={0} y={0} width={1} height={0.08} fill={INK} /><rect x={1} y={0} width={1} height={0.08} fill="#FFFFFF" stroke={INK} strokeWidth={0.02} />
        <text x={2.15} y={0.1}>2 m</text>
      </g>
    </svg>
  );
}

export function PlanLegend({ after }: { after?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
      <li className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded bg-[#0F1311]" /> Væg</li>
      <li className="flex items-center gap-1.5"><span className="h-[6px] w-5 border-y border-[#2F62D0]" /> Vindue</li>
      <li className="flex items-center gap-1.5"><svg width="16" height="12" aria-hidden="true"><path d="M2 11 L2 1 A10 10 0 0 1 12 11" fill="none" stroke="#0F1311" strokeWidth="1.2" /></svg> Dør</li>
      {after && <>
        <li className="flex items-center gap-1.5"><span className="h-0 w-5 border-t-2 border-dashed border-[#C2410C]" /> Væg fjernes</li>
        <li className="flex items-center gap-1.5"><span className="h-[4px] w-5 rounded bg-[#C2410C]" /> Dør lukkes</li>
        <li className="flex items-center gap-1.5"><span className="h-[3px] w-5 rounded bg-[#17603A]" /> Ny væg eller dør</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-[#DDF2E5] ring-1 ring-inset ring-[#17603A]/30" /> Ændret rum</li>
      </>}
    </ul>
  );
}
