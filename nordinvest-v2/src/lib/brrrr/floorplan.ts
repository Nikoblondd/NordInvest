/*
 * Floor plan model: rooms made of axis-aligned rectangles, in metres. Walls are
 * not stored, they are derived: every rectangle edge that touches another room
 * is an inner wall, every edge that touches nothing is an outer wall. That keeps
 * merging, splitting and moving walls simple and the m² always exact.
 *
 * Doors and windows sit on a room's rectangle edge. Wall-level facts the user
 * sets (bærende ja/nej/måske) are stored by the wall's key.
 */

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type RoomKind = "stue" | "koekken" | "alrum" | "bad" | "toilet" | "vaerelse" | "gang" | "entre" | "bryggers" | "kontor" | "depot" | "altan" | "andet";

export const ROOM_LABEL: Record<RoomKind, string> = {
  stue: "Stue", koekken: "Køkken", alrum: "Køkkenalrum", bad: "Bad", toilet: "Toilet", vaerelse: "Værelse", gang: "Gang", entre: "Entré",
  bryggers: "Bryggers", kontor: "Kontor", depot: "Depot", altan: "Altan", andet: "Andet",
};

/** `floor`: 0 = stueplan (default), 1 = 1. sal, -1 = kælder. Each floor is its own drawing on the same grid. */
export type Room = { id: string; name: string; kind: RoomKind; rects: Rect[]; floor?: number };
export type Opening = { id: string; roomId: string; kind: "dør" | "vindue"; side: "n" | "s" | "e" | "w"; rect: number; at: number; width: number };
export type Bearing = "ja" | "nej" | "måske";
export type Plan = { rooms: Room[]; openings: Opening[]; bearing: Record<string, Bearing>; source: "ai" | "tegnet" | "tom"; note?: string };

export const EMPTY_PLAN: Plan = { rooms: [], openings: [], bearing: {}, source: "tom" };

const EPS = 0.02; // 2 cm: coordinates closer than this are the same line
const r2 = (n: number) => Math.round(n * 100) / 100;
export const rectArea = (r: Rect) => Math.max(0, r.w) * Math.max(0, r.h);
export const roomArea = (room: Room) => room.rects.reduce((s, r) => s + rectArea(r), 0);
export const planArea = (p: Plan) => p.rooms.filter((r) => r.kind !== "altan").reduce((s, r) => s + roomArea(r), 0);

export type Seg = { x1: number; y1: number; x2: number; y2: number };
export type Wall = Seg & { key: string; rooms: string[]; outer: boolean; length: number; floor: number };

export const floorOf = (r: Room) => r.floor ?? 0;
export const FLOOR_LABEL = (f: number) => (f < 0 ? (f === -1 ? "Kælder" : `${-f}. kælder`) : f === 0 ? "Stueplan" : `${f}. sal`);
/** The floors that have rooms, lowest first. */
export const floorsIn = (p: Plan) => Array.from(new Set(p.rooms.map(floorOf))).sort((a, b) => a - b);
/** One floor of the plan, as a plan of its own (rooms keep their floor). */
export function onFloor(p: Plan, f: number): Plan {
  const rooms = p.rooms.filter((r) => floorOf(r) === f);
  const ids = new Set(rooms.map((r) => r.id));
  return { ...p, rooms, openings: p.openings.filter((o) => ids.has(o.roomId)) };
}
/** Put an edited floor back into the whole plan. Every room in `sub` lands on floor f. */
export function withFloor(p: Plan, f: number, sub: Plan): Plan {
  const others = p.rooms.filter((r) => floorOf(r) !== f);
  const otherIds = new Set(others.map((r) => r.id));
  const tag = (r: Room): Room => { const rest = { ...r }; delete rest.floor; return f === 0 ? rest : { ...rest, floor: f }; };
  const rooms = [...others, ...sub.rooms.map(tag)];
  return { ...sub, rooms, openings: [...p.openings.filter((o) => otherIds.has(o.roomId)), ...sub.openings.filter((o) => !otherIds.has(o.roomId))], bearing: { ...p.bearing, ...sub.bearing } };
}
const byFloor = (p: Plan) => floorsIn(p).map((f) => ({ f, plan: onFloor(p, f) }));

const segKey = (s: Seg) => {
  const a = `${r2(s.x1)},${r2(s.y1)}`, b = `${r2(s.x2)},${r2(s.y2)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
};

function edges(r: Rect): (Seg & { side: Opening["side"] })[] {
  return [
    { x1: r.x, y1: r.y, x2: r.x + r.w, y2: r.y, side: "n" },
    { x1: r.x, y1: r.y + r.h, x2: r.x + r.w, y2: r.y + r.h, side: "s" },
    { x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.h, side: "w" },
    { x1: r.x + r.w, y1: r.y, x2: r.x + r.w, y2: r.y + r.h, side: "e" },
  ];
}

/** 1-D overlap of [a1,a2] and [b1,b2]. */
const overlap = (a1: number, a2: number, b1: number, b2: number): [number, number] | null => {
  const lo = Math.max(Math.min(a1, a2), Math.min(b1, b2));
  const hi = Math.min(Math.max(a1, a2), Math.max(b1, b2));
  return hi - lo > EPS ? [lo, hi] : null;
};

/** Split one rectangle edge into the parts touching other rooms' rectangles and the parts touching nothing. */
function splitEdge(e: Seg, owner: string, rooms: Room[]): { seg: Seg; other: string | null }[] {
  const horizontal = Math.abs(e.y1 - e.y2) < EPS;
  const [a, b] = horizontal ? [Math.min(e.x1, e.x2), Math.max(e.x1, e.x2)] : [Math.min(e.y1, e.y2), Math.max(e.y1, e.y2)];
  const cuts: { lo: number; hi: number; other: string }[] = [];
  for (const room of rooms) {
    if (room.id === owner) continue;
    for (const r of room.rects) {
      for (const f of edges(r)) {
        const fh = Math.abs(f.y1 - f.y2) < EPS;
        if (fh !== horizontal) continue;
        if (horizontal ? Math.abs(f.y1 - e.y1) > EPS : Math.abs(f.x1 - e.x1) > EPS) continue;
        const o = horizontal ? overlap(a, b, f.x1, f.x2) : overlap(a, b, f.y1, f.y2);
        if (o) cuts.push({ lo: o[0], hi: o[1], other: room.id });
      }
    }
  }
  cuts.sort((p, q) => p.lo - q.lo);
  const out: { lo: number; hi: number; other: string | null }[] = [];
  let cur = a;
  for (const c of cuts) {
    if (c.lo > cur + EPS) out.push({ lo: cur, hi: c.lo, other: null });
    const lo = Math.max(cur, c.lo);
    if (c.hi > lo + EPS) out.push({ lo, hi: c.hi, other: c.other });
    cur = Math.max(cur, c.hi);
  }
  if (b > cur + EPS) out.push({ lo: cur, hi: b, other: null });
  return out.map((p) => ({
    seg: horizontal ? { x1: p.lo, y1: e.y1, x2: p.hi, y2: e.y1 } : { x1: e.x1, y1: p.lo, x2: e.x1, y2: p.hi },
    other: p.other,
  }));
}

/** Every wall in the plan: inner walls between two rooms (once), outer walls on the outline. Edges inside one room are not walls. */
export function walls(p: Plan): Wall[] {
  const fl = floorsIn(p);
  if (fl.length > 1) return byFloor(p).flatMap((x) => walls(x.plan));
  const floor = fl[0] ?? 0;
  const pre = floor === 0 ? "" : `${floor}:`;
  const map = new Map<string, Wall>();
  for (const room of p.rooms) {
    for (const r of room.rects) {
      for (const e of edges(r)) {
        for (const part of splitEdge(e, room.id, p.rooms)) {
          // Two rectangles of the same room meeting: no wall there.
          const sameRoom = room.rects.some((o) => o !== r && edges(o).some((f) => segKey(f) === segKey(part.seg) || touches(f, part.seg)));
          if (part.other === null && sameRoom) continue;
          const key = pre + segKey(part.seg);
          const length = Math.hypot(part.seg.x2 - part.seg.x1, part.seg.y2 - part.seg.y1);
          if (length < EPS) continue;
          const ex = map.get(key);
          if (ex) { if (!ex.rooms.includes(room.id)) ex.rooms.push(room.id); ex.outer = ex.outer && part.other === null; continue; }
          map.set(key, { ...part.seg, key, rooms: part.other ? [room.id, part.other] : [room.id], outer: part.other === null, length, floor });
        }
      }
    }
  }
  return Array.from(map.values());
}

/** Does segment f fully cover segment s on the same line? */
function touches(f: Seg, s: Seg): boolean {
  const fh = Math.abs(f.y1 - f.y2) < EPS, sh = Math.abs(s.y1 - s.y2) < EPS;
  if (fh !== sh) return false;
  if (fh) return Math.abs(f.y1 - s.y1) < EPS && Math.min(f.x1, f.x2) - EPS <= Math.min(s.x1, s.x2) && Math.max(f.x1, f.x2) + EPS >= Math.max(s.x1, s.x2);
  return Math.abs(f.x1 - s.x1) < EPS && Math.min(f.y1, f.y2) - EPS <= Math.min(s.y1, s.y2) && Math.max(f.y1, f.y2) + EPS >= Math.max(s.y1, s.y2);
}

export const innerWalls = (p: Plan) => walls(p).filter((w) => !w.outer && w.rooms.length === 2);

/** Length of the wall(s) between two rooms, in metres. */
export const sharedLength = (p: Plan, a: string, b: string) =>
  innerWalls(p).filter((w) => w.rooms.includes(a) && w.rooms.includes(b)).reduce((s, w) => s + w.length, 0);

export const adjacent = (p: Plan, a: string, b: string) => sharedLength(p, a, b) > 0.3;

let seq = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Merge room b into room a (the wall between them goes). */
export function mergeRooms(p: Plan, aId: string, bId: string, kind?: RoomKind, name?: string): Plan {
  const a = p.rooms.find((r) => r.id === aId), b = p.rooms.find((r) => r.id === bId);
  if (!a || !b || a === b) return p;
  const merged: Room = { ...a, rects: [...a.rects, ...b.rects], kind: kind ?? a.kind, name: name ?? (kind ? ROOM_LABEL[kind] : a.name) };
  return {
    ...p,
    rooms: p.rooms.filter((r) => r.id !== bId).map((r) => (r.id === aId ? merged : r)),
    openings: p.openings.map((o) => (o.roomId === bId ? { ...o, roomId: aId, rect: o.rect + a.rects.length } : o)),
  };
}

/** Split one rectangle of a room in two along x or y; the new part becomes a new room. */
export function splitRoom(p: Plan, roomId: string, rectIndex: number, axis: "x" | "y", at: number, kind: RoomKind = "vaerelse"): { plan: Plan; newRoomId: string | null } {
  const room = p.rooms.find((r) => r.id === roomId);
  const r = room?.rects[rectIndex];
  if (!room || !r) return { plan: p, newRoomId: null };
  const inside = axis === "x" ? at > r.x + 0.4 && at < r.x + r.w - 0.4 : at > r.y + 0.4 && at < r.y + r.h - 0.4;
  if (!inside) return { plan: p, newRoomId: null };
  const keep: Rect = axis === "x" ? { ...r, w: at - r.x } : { ...r, h: at - r.y };
  const cut: Rect = axis === "x" ? { x: at, y: r.y, w: r.x + r.w - at, h: r.h } : { x: r.x, y: at, w: r.w, h: r.y + r.h - at };
  const id = newId("r");
  const rooms = p.rooms.map((x) => (x.id === roomId ? { ...x, rects: x.rects.map((q, i) => (i === rectIndex ? keep : q)) } : x));
  rooms.push({ id, name: ROOM_LABEL[kind], kind, rects: [cut] });
  return { plan: { ...p, rooms }, newRoomId: id };
}

/** Move an inner wall: every rectangle edge on that line, within the wall's span, moves to the new coordinate. */
export function moveWall(p: Plan, wallKey: string, to: number): Plan {
  const w = walls(p).find((x) => x.key === wallKey);
  if (!w || w.outer) return p;
  const vertical = Math.abs(w.x1 - w.x2) < EPS;
  const from = vertical ? w.x1 : w.y1;
  const [lo, hi] = vertical ? [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)] : [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)];
  const within = (a: number, b: number) => overlap(a, b, lo, hi) !== null;
  const rooms = p.rooms.map((room) => {
    if (!w.rooms.includes(room.id)) return room;
    return {
      ...room,
      rects: room.rects.map((r) => {
        if (vertical && within(r.y, r.y + r.h)) {
          if (Math.abs(r.x + r.w - from) < EPS) return { ...r, w: to - r.x };
          if (Math.abs(r.x - from) < EPS) return { ...r, x: to, w: r.x + r.w - to };
        }
        if (!vertical && within(r.x, r.x + r.w)) {
          if (Math.abs(r.y + r.h - from) < EPS) return { ...r, h: to - r.y };
          if (Math.abs(r.y - from) < EPS) return { ...r, y: to, h: r.y + r.h - to };
        }
        return r;
      }),
    };
  });
  if (rooms.some((room) => room.rects.some((r) => r.w < 0.4 || r.h < 0.4))) return p; // a room cannot get thinner than 40 cm
  return { ...p, rooms };
}

export type PlanDiff = {
  removedWalls: Wall[];
  newWalls: Wall[];
  changedRooms: string[];
  newRooms: string[];
  untouchedRooms: string[];
  areaBefore: number;
  areaAfter: number;
};

/** What changed between the plan as bought and the plan after: walls out, walls in, rooms touched. */
export function diffPlans(before: Plan, after: Plan): PlanDiff {
  const wb = innerWalls(before), wa = innerWalls(after);
  const keysA = new Set(wa.map((w) => w.key)), keysB = new Set(wb.map((w) => w.key));
  const removed = wb.filter((w) => !keysA.has(w.key) && !coveredBy(w, wa));
  const added = wa.filter((w) => !keysB.has(w.key) && !coveredBy(w, wb));
  const sig = (r: Room) => `${r.kind}|${r.rects.map((q) => `${r2(q.x)},${r2(q.y)},${r2(q.w)},${r2(q.h)}`).sort().join(";")}`;
  const beforeSig = new Map(before.rooms.map((r) => [r.id, sig(r)]));
  const changed: string[] = [], fresh: string[] = [], same: string[] = [];
  for (const r of after.rooms) {
    const s = beforeSig.get(r.id);
    if (s == null) fresh.push(r.id);
    else if (s !== sig(r)) changed.push(r.id);
    else same.push(r.id);
  }
  return { removedWalls: removed, newWalls: added, changedRooms: changed, newRooms: fresh, untouchedRooms: same, areaBefore: planArea(before), areaAfter: planArea(after) };
}

/** A wall that is a sub-part of a longer wall in the other plan is not new or removed. */
function coveredBy(w: Wall, list: Wall[]): boolean {
  return list.some((o) => o.floor === w.floor && touches(o, w));
}

/** Check the drawn m² against BBR. Inner area is normally 5–15 % under BBR's gross area (walls). */
export function areaCheck(plan: Plan, bbrArea: number | null | undefined): { ok: boolean; drawn: number; bbr: number | null; diffPct: number | null; message: string } {
  const drawn = planArea(plan);
  if (!bbrArea) return { ok: false, drawn, bbr: null, diffPct: null, message: "BBR-arealet mangler, så tegningen kan ikke tjekkes." };
  const diffPct = ((drawn - bbrArea) / bbrArea) * 100;
  const ok = diffPct <= 3 && diffPct >= -18;
  const d = Math.abs(diffPct).toFixed(0);
  const message = ok
    ? `Tegningen giver ${drawn.toFixed(1).replace(".", ",")} m² mod BBR's ${bbrArea} m². Forskellen (${d} %) svarer til vægge og skakte.`
    : diffPct > 3
      ? `Tegningen giver ${drawn.toFixed(1).replace(".", ",")} m², ${d} % mere end BBR's ${bbrArea} m². Målestokken er sandsynligvis for stor, eller altan/kælder er talt med.`
      : `Tegningen giver ${drawn.toFixed(1).replace(".", ",")} m², ${d} % mindre end BBR's ${bbrArea} m². Der mangler sandsynligvis rum, eller målestokken er for lille.`;
  return { ok, drawn, bbr: bbrArea, diffPct, message };
}

/** Scale every coordinate (used to fit a traced plan to the BBR area). */
export function scalePlan(p: Plan, k: number): Plan {
  return { ...p, rooms: p.rooms.map((r) => ({ ...r, rects: r.rects.map((q) => ({ x: q.x * k, y: q.y * k, w: q.w * k, h: q.h * k })) })) };
}

/** The factor that makes the drawn inner area equal BBR × (1 − wallShare). */
export function fitToBbr(p: Plan, bbrArea: number, wallShare = 0.08): number {
  const a = planArea(p);
  return a > 0 ? Math.sqrt((bbrArea * (1 - wallShare)) / a) : 1;
}

export function bounds(p: Plan): { x: number; y: number; w: number; h: number } {
  const rs = p.rooms.flatMap((r) => r.rects);
  if (!rs.length) return { x: 0, y: 0, w: 10, h: 8 };
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}

/** Coordinates within 20 cm of each other become one line, so neighbouring rooms share their wall exactly. */
export function snapLines(vals: number[], tol = 0.2): (v: number) => number {
  const s = Array.from(new Set(vals)).sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const v of s) { const g = groups[groups.length - 1]; if (g && v - g[g.length - 1] <= tol) g.push(v); else groups.push([v]); }
  const means = groups.map((g) => ({ lo: g[0], hi: g[g.length - 1], m: Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 100) / 100 }));
  return (v: number) => means.find((g) => v >= g.lo - 1e-9 && v <= g.hi + 1e-9)?.m ?? v;
}

/* ---------- Shapes without overlap ---------- */

const MIN_PIECE = 0.3;

/** The parts of r outside o (0–4 rectangles). */
export function subtractRect(r: Rect, o: Rect): Rect[] {
  const x1 = Math.max(r.x, o.x), y1 = Math.max(r.y, o.y), x2 = Math.min(r.x + r.w, o.x + o.w), y2 = Math.min(r.y + r.h, o.y + o.h);
  if (x2 - x1 <= EPS || y2 - y1 <= EPS) return [r];
  const out: Rect[] = [];
  if (y1 - r.y > EPS) out.push({ x: r.x, y: r.y, w: r.w, h: y1 - r.y });
  if (r.y + r.h - y2 > EPS) out.push({ x: r.x, y: y2, w: r.w, h: r.y + r.h - y2 });
  if (x1 - r.x > EPS) out.push({ x: r.x, y: y1, w: x1 - r.x, h: y2 - y1 });
  if (r.x + r.w - x2 > EPS) out.push({ x: x2, y: y1, w: r.x + r.w - x2, h: y2 - y1 });
  return out;
}

/** r minus every rectangle in `others`; slivers thinner than 30 cm are dropped. */
export function subtractAll(r: Rect, others: Rect[], min = MIN_PIECE): Rect[] {
  let parts = [r];
  for (const o of others) parts = parts.flatMap((q) => subtractRect(q, o));
  return parts.filter((q) => q.w >= min && q.h >= min).map((q) => ({ x: r2(q.x), y: r2(q.y), w: r2(q.w), h: r2(q.h) }));
}

const rectOverlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** m² where two different rooms (or two parts of one room) cover the same floor. */
export function overlapArea(p: Plan): number {
  if (floorsIn(p).length > 1) return byFloor(p).reduce((s, x) => s + overlapArea(x.plan), 0);
  const all = p.rooms.flatMap((r) => r.rects);
  let s = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) s += rectOverlap(all[i], all[j]);
  return s;
}

/**
 * Remove overlaps: small rooms are usually drawn most precisely, so they keep their floor
 * and bigger rooms lose the part they share. Parts of one room never overlap each other either.
 * A room left with nothing is dropped.
 */
export function resolveOverlaps(p: Plan): Plan {
  if (floorsIn(p).length > 1) return byFloor(p).reduce((acc, x) => withFloor(acc, x.f, resolveOverlaps(x.plan)), p);
  const order = [...p.rooms].sort((a, b) => roomArea(a) - roomArea(b));
  const taken: Rect[] = [];
  const kept = new Map<string, Rect[]>();
  for (const room of order) {
    const rects: Rect[] = [];
    for (const q of [...room.rects].sort((a, b) => rectArea(b) - rectArea(a))) {
      const parts = subtractAll(q, [...taken, ...rects]);
      rects.push(...parts);
    }
    kept.set(room.id, rects);
    taken.push(...rects);
  }
  const rooms = p.rooms.map((r) => ({ ...r, rects: kept.get(r.id) ?? [] })).filter((r) => r.rects.length);
  const ids = new Set(rooms.map((r) => r.id));
  return { ...p, rooms, openings: p.openings.filter((o) => ids.has(o.roomId)) };
}

/**
 * A plain stand-in plan when the layout is kept and nobody drew it: the usual rooms of a Danish home,
 * sized from the official area and the number of rooms. Enough to choose work room by room and to value it.
 */
export function simplePlan(area: number, rooms: number | null): Plan {
  const A = Math.max(20, area);
  const n = Math.max(1, Math.min(8, Math.round(rooms ?? Math.max(1, Math.round(A / 25)))));
  const beds = Math.max(0, n - 1);
  const spec: { kind: RoomKind; share: number }[] = [
    { kind: "stue", share: beds ? 0.28 : 0.5 },
    { kind: "koekken", share: 0.11 },
    { kind: "bad", share: A > 110 ? 0.05 : 0.06 },
    { kind: "entre", share: 0.08 },
    ...(A > 110 ? [{ kind: "toilet" as RoomKind, share: 0.02 }] : []),
  ];
  const left = 1 - spec.reduce((s, r) => s + r.share, 0);
  if (beds) for (let i = 0; i < beds; i++) spec.push({ kind: "vaerelse", share: left / beds });
  else spec[0].share += left;
  // Two rows of equal depth; rooms split between them so both rows are about half the area.
  const W = Math.sqrt(A * 1.6), H = A / W, rowH = H / 2;
  const rowsOf: (typeof spec)[] = [[], []];
  const fill = [0, 0];
  for (const r of spec) { const i = fill[0] <= fill[1] ? 0 : 1; rowsOf[i].push(r); fill[i] += r.share; }
  const out: Room[] = [];
  const count: Partial<Record<RoomKind, number>> = {};
  rowsOf.forEach((row, ri) => {
    const tot = row.reduce((s, r) => s + r.share, 0) || 1;
    let x = 0;
    for (const r of row) {
      const w = r2((W * r.share) / tot);
      count[r.kind] = (count[r.kind] ?? 0) + 1;
      const name = r.kind === "vaerelse" ? `Værelse ${count[r.kind]}` : ROOM_LABEL[r.kind];
      out.push({ id: `s${out.length + 1}`, name, kind: r.kind, rects: [{ x: r2(x), y: r2(ri * rowH), w, h: r2(rowH) }] });
      x += w;
    }
  });
  return { rooms: out, openings: [], bearing: {}, source: "tegnet", note: "Skabelon ud fra boligens areal og antal værelser. Tegn den rigtige plan, hvis I vil ændre rummene." };
}
