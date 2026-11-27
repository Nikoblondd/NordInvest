/*
 * Arkitektforslag: the shared, approved design that the architect agent and the
 * visualisation agent both work from.
 *
 * The rule of this file: the AI never draws a plan. The architect agent only
 * proposes operations on today's plan (change use, remove a wall, split a room,
 * move a wall, add or close a door). This file applies them in code, the same way
 * every time, and then validates the result. A proposal with a geometric error or
 * contradictory source data is blocked and never shown as a plan. Doors and
 * windows come from the floor plan reading only; a window can never be added.
 */
import {
  floorOf, floorsIn, innerWalls, mergeRooms, moveWall, onFloor, overlapArea, planArea, roomArea, splitRoom, walls, areaCheck, ROOM_LABEL,
  type Opening, type Plan, type Rect, type Room, type RoomKind, type Wall,
} from "./floorplan";

const EPS = 0.03;
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: number, d = 1) => n.toLocaleString("da-DK", { maximumFractionDigits: d, minimumFractionDigits: d > 0 && n % 1 ? 1 : 0 });

/* ---------- What the architect agent read from the listing ---------- */

export type Fixture = { roomId: string; kind: "køkken" | "bad" | "toilet" | "faldstamme" | "skorsten" | "trappe" | "skakt" | "andet"; note: string };
/** One listing photo bound to a room and a camera position. */
export type PhotoBinding = { url: string; roomId: string | null; camera: string; shows: string; confidence: number };
export type SourceReading = {
  /** Doors, windows and open passages placed on today's plan (checked in code before use). */
  openings: Opening[];
  /** Openings the reading proposed that did not sit on a wall of the plan: dropped, never guessed. */
  dropped: string[];
  /** Did the floor plan show doors and windows clearly enough to read them? */
  doorsKnown: boolean;
  windowsKnown: boolean;
  fixtures: Fixture[];
  photos: PhotoBinding[];
  /** m² written on the drawing, per room (to check the scale against). */
  labels: { roomId: string; areaM2: number }[];
  /** What the source does not show, in plain words. */
  missing: string[];
};

/* ---------- The proposal ---------- */

export type DesignOp =
  | { op: "use"; roomId: string; kind: RoomKind; name?: string }
  | { op: "merge"; a: string; b: string; kind?: RoomKind; name?: string }
  | { op: "split"; roomId: string; axis: "x" | "y"; at: number; newKind: RoomKind; newName?: string; /** The id later operations use for the new room. */ newId?: string }
  | { op: "moveWall"; a: string; b: string; to: number }
  | { op: "door"; a: string; b: string; at: number; width: number }
  | { op: "closeDoor"; openingId: string };

export type FinishArea = "gulv" | "vægge" | "loft" | "lys" | "køkken" | "bad" | "opbevaring" | "møbler" | "døre" | "farver";
export type Finish = { roomId: string | null; area: FinishArea; text: string };
/** A number the architect gives only with a source the data supports. */
export type Figure = { label: string; value: string; source: string };

export type Direction = {
  id: string;
  title: string;
  /** The idea in two or three sentences. */
  idea: string;
  /** Room quality, daylight, access, privacy, everyday function. */
  quality: string;
  ops: DesignOp[];
  finishes: Finish[];
  buyerAppeal: string;
  /** Where an expensive intervention eats the gain (or null). */
  costWarning: string | null;
  figures: Figure[];
  /** The architect's own reason for not recommending this direction (or null). */
  critique: string | null;
};

export type Check = { key: "omrids" | "overlap" | "rum" | "adgang" | "doere" | "vinduer" | "maal" | "installationer"; label: string; status: "ok" | "fejl" | "usikker" | "ikke relevant"; text: string };
export type Condition = { kind: "statik" | "vådrum" | "installationer" | "myndighed" | "forening" | "redningsåbning"; text: string };
export type Report = { ok: boolean; checks: Check[]; blocking: string[]; uncertain: string[]; conditions: Condition[] };
export type Evaluated = Direction & { plan: Plan | null; report: Report; changed: string[] };

export type StoredDirection = Direction & { ok?: boolean; bad?: string[] };

export type Concept = { expression: string; palette: string; materials: string; light: string };

export type Visual = {
  id: string;
  roomId: string;
  photoUrl: string;
  camera: string;
  prompt: string;
  /** Only set when the check passed. A failed or unchecked image is never kept as an after picture. */
  url: string | null;
  status: "godkendt" | "afvist" | "ikke kontrolleret" | "blokeret" | "fejl";
  reasons: string[];
  attempts: number;
  provider: string | null;
  checkedBy: string | null;
  at: string;
};

export type Design = {
  at: string;
  /** Fingerprint of today's plan it was made for; a changed plan makes the design stale. */
  hash: string;
  model: string;
  reading: SourceReading;
  concept: Concept;
  /**
   * Stored lean: only the operations and the texts. The plan and the checks are rebuilt in code with
   * `hydrate` (deterministic), so the project row and every autosave stay small.
   */
  directions: StoredDirection[];
  /** What the checks need besides the plans. */
  ctx?: { bbrArea: number | null; isFlat: boolean; estimated: boolean };
  recommendedId: string | null;
  /** "tilbageholdt": no new layout could be shown safely; only ideas without wall changes. */
  status: "klar" | "tilbageholdt";
  withheld: string[];
  approved: { id: string; at: string; hash: string } | null;
  visuals: Visual[];
};

/* ---------- Openings in absolute coordinates ---------- */

export type Seg = { x1: number; y1: number; x2: number; y2: number; floor: number };

function edgeOf(r: Rect, side: Opening["side"]): Seg {
  if (side === "n") return { x1: r.x, y1: r.y, x2: r.x + r.w, y2: r.y, floor: 0 };
  if (side === "s") return { x1: r.x, y1: r.y + r.h, x2: r.x + r.w, y2: r.y + r.h, floor: 0 };
  if (side === "w") return { x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.h, floor: 0 };
  return { x1: r.x + r.w, y1: r.y, x2: r.x + r.w, y2: r.y + r.h, floor: 0 };
}

/** An opening as a segment on the plan (null if its room or rectangle is gone). */
export function openingSeg(p: Plan, o: Opening): Seg | null {
  const room = p.rooms.find((r) => r.id === o.roomId);
  const r = room?.rects[o.rect];
  if (!room || !r) return null;
  const e = edgeOf(r, o.side);
  const horiz = o.side === "n" || o.side === "s";
  const s = horiz ? { x1: e.x1 + o.at, y1: e.y1, x2: e.x1 + o.at + o.width, y2: e.y1 } : { x1: e.x1, y1: e.y1 + o.at, x2: e.x1, y2: e.y1 + o.at + o.width };
  return { ...s, floor: floorOf(room) };
}

const horizontal = (s: { y1: number; y2: number }) => Math.abs(s.y1 - s.y2) < EPS;
/** Is segment s inside segment e (same line, within its span)? */
function within(s: Seg, e: { x1: number; y1: number; x2: number; y2: number }, margin = 0): boolean {
  if (horizontal(s) !== horizontal(e)) return false;
  if (horizontal(s)) return Math.abs(s.y1 - e.y1) < EPS && Math.min(s.x1, s.x2) >= Math.min(e.x1, e.x2) + margin - EPS && Math.max(s.x1, s.x2) <= Math.max(e.x1, e.x2) - margin + EPS;
  return Math.abs(s.x1 - e.x1) < EPS && Math.min(s.y1, s.y2) >= Math.min(e.y1, e.y2) + margin - EPS && Math.max(s.y1, s.y2) <= Math.max(e.y1, e.y2) - margin + EPS;
}

/** Put a segment back on a room's rectangle edge. Prefer `prefer`, then any room on that floor. */
export function anchor(p: Plan, s: Seg, base: Omit<Opening, "roomId" | "rect" | "side" | "at" | "width">, prefer?: string[]): Opening | null {
  const order = [...p.rooms].filter((r) => floorOf(r) === s.floor).sort((a, b) => Number(!(prefer ?? []).includes(a.id)) - Number(!(prefer ?? []).includes(b.id)) || (prefer ?? []).indexOf(a.id) - (prefer ?? []).indexOf(b.id));
  for (const room of order) {
    for (let i = 0; i < room.rects.length; i++) {
      for (const side of ["n", "s", "e", "w"] as const) {
        const e = edgeOf(room.rects[i], side);
        if (!within(s, e)) continue;
        const at = horizontal(e) ? Math.min(s.x1, s.x2) - e.x1 : Math.min(s.y1, s.y2) - e.y1;
        const width = horizontal(e) ? Math.abs(s.x2 - s.x1) : Math.abs(s.y2 - s.y1);
        return { ...base, roomId: room.id, rect: i, side, at: r2(at), width: r2(width) };
      }
    }
  }
  return null;
}

/** The wall an opening sits in, and the rooms on both sides of it. */
export function openingWall(p: Plan, o: Opening): { wall: Wall | null; rooms: string[]; outer: boolean } {
  const s = openingSeg(p, o);
  if (!s) return { wall: null, rooms: [], outer: false };
  const w = walls(p).find((x) => x.floor === s.floor && within(s, x)) ?? null;
  return { wall: w, rooms: w?.rooms ?? [o.roomId], outer: w?.outer ?? false };
}

/* ---------- Applying the operations, in code ---------- */

export type Applied = { plan: Plan | null; errors: string[]; changed: Set<string>; newRooms: Set<string>; removedWallRooms: [string, string][]; movedWallRooms: [string, string][]; newDoors: Set<string> };

const roomName = (p: Plan, id: string) => p.rooms.find((r) => r.id === id)?.name ?? id;
const nextId = (p: Plan, prefix: string) => { let i = p.rooms.length + p.openings.length + 1; while (p.rooms.some((r) => r.id === `${prefix}${i}`) || p.openings.some((o) => o.id === `${prefix}${i}`)) i++; return `${prefix}${i}`; };

/** Re-seat every opening after a geometry change. An opening that no longer sits on any edge is reported. */
function reseat(prev: Plan, next: Plan, errors: string[], shift?: { vertical: boolean; from: number; to: number; lo: number; hi: number; floor: number }): Plan {
  const out: Opening[] = [];
  for (const o of prev.openings) {
    let s = openingSeg(prev, o);
    if (!s) continue;
    if (shift && s.floor === shift.floor) {
      const onLine = shift.vertical ? !horizontal(s) && Math.abs(s.x1 - shift.from) < EPS && Math.min(s.y1, s.y2) >= shift.lo - EPS && Math.max(s.y1, s.y2) <= shift.hi + EPS
        : horizontal(s) && Math.abs(s.y1 - shift.from) < EPS && Math.min(s.x1, s.x2) >= shift.lo - EPS && Math.max(s.x1, s.x2) <= shift.hi + EPS;
      if (onLine) s = shift.vertical ? { ...s, x1: shift.to, x2: shift.to } : { ...s, y1: shift.to, y2: shift.to };
    }
    const prefer = [o.roomId, ...next.rooms.filter((r) => !prev.rooms.some((q) => q.id === r.id)).map((r) => r.id)];
    const a = anchor(next, s, { id: o.id, kind: o.kind }, prefer);
    if (a) out.push(a);
    else errors.push(`${o.kind === "vindue" ? "Et vindue" : "En dør"} i ${roomName(prev, o.roomId).toLowerCase()} sidder ikke længere på en væg efter ændringen.`);
  }
  return { ...next, openings: out };
}

/** The longest inner wall between two rooms (null if they do not touch). */
function wallBetween(p: Plan, a: string, b: string): Wall | null {
  return innerWalls(p).filter((w) => w.rooms.includes(a) && w.rooms.includes(b)).sort((x, y) => y.length - x.length)[0] ?? null;
}

export function applyOps(before: Plan, ops: DesignOp[]): Applied {
  const errors: string[] = [];
  const changed = new Set<string>(), newRooms = new Set<string>(), newDoors = new Set<string>();
  const removedWallRooms: [string, string][] = [], movedWallRooms: [string, string][] = [];
  let p: Plan = JSON.parse(JSON.stringify(before));
  const has = (id: string) => p.rooms.some((r) => r.id === id);
  for (const op of ops) {
    if (op.op === "use") {
      if (!has(op.roomId)) { errors.push(`Forslaget henviser til et rum, der ikke findes (${op.roomId}).`); continue; }
      if (!ROOM_LABEL[op.kind]) { errors.push(`Ukendt rumtype "${op.kind}".`); continue; }
      p = { ...p, rooms: p.rooms.map((r) => (r.id === op.roomId ? { ...r, kind: op.kind, name: op.name?.slice(0, 40) || ROOM_LABEL[op.kind] } : r)) };
      changed.add(op.roomId);
    } else if (op.op === "merge") {
      if (!has(op.a) || !has(op.b)) { errors.push("Forslaget vil slå et rum sammen, der ikke findes."); continue; }
      const w = wallBetween(p, op.a, op.b);
      if (!w || w.length < 0.3) { errors.push(`${roomName(p, op.a)} og ${roomName(p, op.b).toLowerCase()} ligger ikke op ad hinanden, så væggen mellem dem kan ikke fjernes.`); continue; }
      // Doors and passages in the wall that goes away disappear with it.
      const inWall = new Set(innerWalls(p).filter((x) => x.rooms.includes(op.a) && x.rooms.includes(op.b)).flatMap((x) => p.openings.filter((o) => { const s = openingSeg(p, o); return s && within(s, x); }).map((o) => o.id)));
      const pre = { ...p, openings: p.openings.filter((o) => !inWall.has(o.id)) };
      const next = mergeRooms(pre, op.a, op.b, op.kind, op.name);
      p = reseat(pre, { ...next, openings: [] }, errors);
      removedWallRooms.push([op.a, op.b]);
      changed.add(op.a);
    } else if (op.op === "split") {
      const room = p.rooms.find((r) => r.id === op.roomId);
      if (!room) { errors.push("Forslaget vil dele et rum, der ikke findes."); continue; }
      const idx = room.rects.findIndex((q) => (op.axis === "x" ? op.at > q.x && op.at < q.x + q.w : op.at > q.y && op.at < q.y + q.h));
      if (idx < 0) { errors.push(`Snittet i ${room.name.toLowerCase()} ligger uden for rummet.`); continue; }
      const q = room.rects[idx];
      // A new wall cannot land in a window or a door.
      const hit = p.openings.find((o) => { const s = openingSeg(p, o); if (!s || s.floor !== floorOf(room)) return false; return op.axis === "x" ? horizontal(s) && Math.min(s.x1, s.x2) < op.at - EPS && Math.max(s.x1, s.x2) > op.at + EPS && (Math.abs(s.y1 - q.y) < EPS || Math.abs(s.y1 - q.y - q.h) < EPS) : !horizontal(s) && Math.min(s.y1, s.y2) < op.at - EPS && Math.max(s.y1, s.y2) > op.at + EPS && (Math.abs(s.x1 - q.x) < EPS || Math.abs(s.x1 - q.x - q.w) < EPS); });
      if (hit) { errors.push(`Den nye væg i ${room.name.toLowerCase()} ved ${num(op.at, 2)} m rammer ${hit.kind === "vindue" ? "et vindue" : "en dør"}. Væggen skal stå ved siden af.`); continue; }
      const res = splitRoom(p, op.roomId, idx, op.axis, op.at, op.newKind);
      if (!res.newRoomId) { errors.push(`${room.name} kan ikke deles der: et af de to rum bliver under 40 cm.`); continue; }
      const nid = op.newId && /^[\w-]{1,24}$/.test(op.newId) && !p.rooms.some((r) => r.id === op.newId) ? op.newId : nextId(res.plan, "n");
      const renamed: Plan = { ...res.plan, rooms: res.plan.rooms.map((r) => (r.id === res.newRoomId ? { ...r, id: nid, name: op.newName?.slice(0, 40) || ROOM_LABEL[op.newKind] } : r)) };
      p = reseat(p, { ...renamed, openings: [] }, errors);
      changed.add(op.roomId); newRooms.add(nid);
    } else if (op.op === "moveWall") {
      const w = wallBetween(p, op.a, op.b);
      if (!w) { errors.push(`Der er ingen væg mellem ${roomName(p, op.a).toLowerCase()} og ${roomName(p, op.b).toLowerCase()} at flytte.`); continue; }
      const vertical = Math.abs(w.x1 - w.x2) < EPS;
      const next = moveWall(p, w.key, op.to);
      if (next === p) { errors.push(`Væggen mellem ${roomName(p, op.a).toLowerCase()} og ${roomName(p, op.b).toLowerCase()} kan ikke flyttes til ${num(op.to, 2)} m: et rum bliver for smalt.`); continue; }
      const [lo, hi] = vertical ? [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)] : [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)];
      p = reseat(p, { ...next, openings: [] }, errors, { vertical, from: vertical ? w.x1 : w.y1, to: op.to, lo, hi, floor: w.floor });
      movedWallRooms.push([op.a, op.b]);
      changed.add(op.a); changed.add(op.b);
    } else if (op.op === "door") {
      if (!has(op.a) || !has(op.b)) { errors.push("Forslaget sætter en dør i et rum, der ikke findes."); continue; }
      const w = wallBetween(p, op.a, op.b);
      if (!w) { errors.push(`${roomName(p, op.a)} og ${roomName(p, op.b).toLowerCase()} har ingen fælles væg til en dør.`); continue; }
      const vertical = Math.abs(w.x1 - w.x2) < EPS;
      const start = vertical ? Math.min(w.y1, w.y2) : Math.min(w.x1, w.x2);
      const s: Seg = vertical ? { x1: w.x1, x2: w.x1, y1: start + op.at, y2: start + op.at + op.width, floor: w.floor } : { y1: w.y1, y2: w.y1, x1: start + op.at, x2: start + op.at + op.width, floor: w.floor };
      if (!within(s, w, 0.1)) { errors.push(`Døren mellem ${roomName(p, op.a).toLowerCase()} og ${roomName(p, op.b).toLowerCase()} passer ikke i væggen (${num(w.length, 2)} m lang, mindst 10 cm til hjørnerne).`); continue; }
      const id = nextId(p, "d");
      const o = anchor(p, s, { id, kind: "dør" }, [op.a, op.b]);
      if (!o) { errors.push("Døren kunne ikke placeres på væggen."); continue; }
      p = { ...p, openings: [...p.openings, o] };
      newDoors.add(id); changed.add(op.a);
    } else if (op.op === "closeDoor") {
      if (!p.openings.some((o) => o.id === op.openingId && o.kind !== "vindue")) { errors.push("Forslaget lukker en dør, der ikke findes."); continue; }
      const o = p.openings.find((x) => x.id === op.openingId)!;
      p = { ...p, openings: p.openings.filter((x) => x.id !== op.openingId) };
      changed.add(o.roomId);
    }
  }
  return { plan: errors.length ? null : p, errors, changed, newRooms, removedWallRooms, movedWallRooms, newDoors };
}

/* ---------- Validation ---------- */

const HABITABLE: RoomKind[] = ["stue", "vaerelse", "alrum", "kontor"];
const WET_KIND: RoomKind[] = ["bad", "toilet", "koekken", "alrum", "bryggers"];
const PASS_THROUGH_FORBIDDEN: RoomKind[] = ["vaerelse", "bad", "toilet"];
const CIRCULATION: RoomKind[] = ["entre", "gang"];

const rectArea = (r: Rect) => r.w * r.h;
const ov = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const largest = (r: Room) => r.rects.reduce((b, q) => (rectArea(q) > rectArea(b) ? q : b), r.rects[0]);
const minDim = (r: Room) => (r.rects.length ? Math.min(largest(r).w, largest(r).h) : 0);
const dims = (r: Room) => { const q = largest(r); return `${num(q.w, 2)} × ${num(q.h, 2)} m`; };

/** Rooms that share a door or an open passage (by geometry, not by the roomId the opening is stored on). */
export function connections(p: Plan): { a: string; b: string | null; id: string; kind: Opening["kind"] }[] {
  return p.openings.filter((o) => o.kind !== "vindue").map((o) => {
    const w = openingWall(p, o);
    const other = w.rooms.find((r) => r !== o.roomId) ?? null;
    return { a: o.roomId, b: w.outer ? null : other, id: o.id, kind: o.kind };
  });
}

/** Rooms reachable from the entrance, and the rooms passed through on the way to each. */
function reach(p: Plan): { root: string | null; via: Map<string, string[]> } {
  const links = connections(p);
  const entrance = links.find((l) => l.b === null)?.a ?? p.rooms.find((r) => r.kind === "entre")?.id ?? p.rooms.find((r) => r.kind === "gang")?.id ?? null;
  const via = new Map<string, string[]>();
  if (!entrance) return { root: null, via };
  via.set(entrance, []);
  const queue = [entrance];
  // Breadth first, but rooms one should not walk through are expanded last, so a path around them wins.
  while (queue.length) {
    queue.sort((x, y) => Number(PASS_THROUGH_FORBIDDEN.includes(kindOf(p, x))) - Number(PASS_THROUGH_FORBIDDEN.includes(kindOf(p, y))));
    const cur = queue.shift()!;
    for (const l of links) {
      const next = l.a === cur ? l.b : l.b === cur ? l.a : null;
      if (!next || via.has(next)) continue;
      via.set(next, cur === entrance ? [] : [...via.get(cur)!, cur]);
      queue.push(next);
    }
  }
  return { root: entrance, via };
}
const kindOf = (p: Plan, id: string) => p.rooms.find((r) => r.id === id)?.kind ?? "andet";

const windowsOf = (p: Plan, id: string) => p.openings.filter((o) => o.kind === "vindue" && o.roomId === id);
const segKey = (s: Seg) => `${s.floor}:${[r2(Math.min(s.x1, s.x2)), r2(Math.min(s.y1, s.y2)), r2(Math.max(s.x1, s.x2)), r2(Math.max(s.y1, s.y2))].join(",")}`;

/** Square in front of a door where it swings, on the side of `into`. Null if the door's wall is not on that room. */
function swing(p: Plan, o: Opening, into: string): Rect | null {
  const s = openingSeg(p, o);
  const room = p.rooms.find((r) => r.id === into);
  if (!s || !room) return null;
  const w = Math.max(0.6, Math.abs(s.x2 - s.x1) + Math.abs(s.y2 - s.y1));
  const cands: Rect[] = horizontal(s)
    ? [{ x: Math.min(s.x1, s.x2), y: s.y1, w, h: w }, { x: Math.min(s.x1, s.x2), y: s.y1 - w, w, h: w }]
    : [{ x: s.x1, y: Math.min(s.y1, s.y2), w, h: w }, { x: s.x1 - w, y: Math.min(s.y1, s.y2), w, h: w }];
  // The candidate on the room's side is the one that overlaps the room.
  return cands.sort((a, b) => room.rects.reduce((t, q) => t + ov(b, q), 0) - room.rects.reduce((t, q) => t + ov(a, q), 0))[0];
}
const coveredBy = (r: Rect, rects: Rect[]) => rects.reduce((t, q) => t + ov(r, q), 0) >= rectArea(r) - 0.02;

export type ValidateCtx = {
  bbrArea: number | null;
  reading: SourceReading;
  isFlat: boolean;
  estimated: boolean;
};

export function validate(before: Plan, applied: Applied, ctx: ValidateCtx): Report {
  const checks: Check[] = [];
  const blocking: string[] = [], uncertain: string[] = [];
  const conditions: Condition[] = [];
  const add = (c: Check) => { checks.push(c); if (c.status === "fejl") blocking.push(c.text); else if (c.status === "usikker") uncertain.push(c.text); };
  const after = applied.plan;
  if (!after) {
    add({ key: "omrids", label: "Forslaget kan bygges i planen", status: "fejl", text: applied.errors.join(" ") });
    return { ok: false, checks, blocking, uncertain, conditions };
  }
  const geometryChanged = applied.newRooms.size > 0 || applied.removedWallRooms.length > 0 || applied.movedWallRooms.length > 0 || applied.newDoors.size > 0;
  const touched = new Set([...applied.changed, ...applied.newRooms]);

  // 0. The source itself.
  if (ctx.estimated && geometryChanged) add({ key: "maal", label: "Mål og arealer", status: "fejl", text: "Planen er et skøn ud fra areal og antal værelser. Vægge flyttes ikke på et skøn." });

  // 1. Outline: same footprint, nothing built outside it.
  let outlineOk = true;
  for (const f of new Set([...floorsIn(before), ...floorsIn(after)])) {
    const b = onFloor(before, f), a = onFloor(after, f);
    if (Math.abs(planArea(a) - planArea(b)) > 0.1) outlineOk = false;
    const brects = b.rooms.flatMap((r) => r.rects);
    if (a.rooms.some((r) => r.rects.some((q) => !coveredBy(q, brects)))) outlineOk = false;
  }
  add({ key: "omrids", label: "Omrids", status: outlineOk ? "ok" : "fejl", text: outlineOk ? "Boligens omrids og samlede areal er uændret." : "Forslaget ændrer boligens omrids eller areal. Det må det ikke uden en tilbygning." });

  // 2. Overlap.
  const o = overlapArea(after);
  add({ key: "overlap", label: "Rumgrænser", status: o > 0.05 ? "fejl" : "ok", text: o > 0.05 ? `${num(o)} m² gulv hører til to rum på én gang.` : "Hvert stykke gulv hører til præcis ét rum." });

  // 3. Rooms: size and shape of new and changed rooms.
  const roomIssues: string[] = [];
  for (const id of touched) {
    const r = after.rooms.find((x) => x.id === id);
    if (!r) continue;
    const a = roomArea(r), m = minDim(r);
    if (r.kind === "vaerelse" && (a < 7 || m < 2.1)) roomIssues.push(`${r.name} bliver ${num(a)} m² (${dims(r)}). Et værelse skal have mindst 7 m² og 2,1 m bredde for at kunne bruges og sælges som værelse.`);
    if ((r.kind === "stue" || r.kind === "alrum") && m < 2.7) roomIssues.push(`${r.name} bliver kun ${num(m, 2)} m bred. Det er for smalt til en stue.`);
    if (r.kind === "bad" && (a < 2.5 || m < 1.2)) roomIssues.push(`${r.name} bliver ${num(a)} m² (${dims(r)}). Det er for lidt til bruser, toilet og håndvask.`);
    if (r.kind === "toilet" && (a < 1 || m < 0.8)) roomIssues.push(`${r.name} bliver under 1 m² eller 80 cm bredt.`);
  }
  const cb = { k: before.rooms.filter((r) => r.kind === "koekken" || r.kind === "alrum").length, b: before.rooms.filter((r) => r.kind === "bad").length };
  if (cb.k && !after.rooms.some((r) => r.kind === "koekken" || r.kind === "alrum")) roomIssues.push("Planen har intet køkken længere.");
  if (cb.b && !after.rooms.some((r) => r.kind === "bad")) roomIssues.push("Planen har intet badeværelse længere.");
  add({ key: "rum", label: "Rummenes størrelse", status: roomIssues.length ? "fejl" : "ok", text: roomIssues.length ? roomIssues.join(" ") : touched.size ? "De nye og ændrede rum har brugbare mål." : "Ingen rum ændres." });

  // 4. Access: every room reachable, a new bedroom not through another bedroom or a bath.
  if (!geometryChanged) add({ key: "adgang", label: "Adgang", status: "ikke relevant", text: "Ingen vægge eller døre ændres." });
  else if (!ctx.reading.doorsKnown) add({ key: "adgang", label: "Adgang", status: "fejl", text: "Dørene kan ikke aflæses på tegningen, så adgangen til rummene kan ikke tjekkes." });
  else {
    const ra = reach(after), rb = reach(before);
    const issues: string[] = [], soft: string[] = [];
    for (const r of after.rooms) {
      if (r.kind === "altan") continue;
      const isNew = touched.has(r.id);
      if (!ra.via.has(r.id)) {
        if (isNew || rb.via.has(r.id)) issues.push(`${r.name} kan ikke nås fra entréen efter ændringen.`);
        else soft.push(`${r.name} har ingen dør på tegningen (også i dag).`);
        continue;
      }
      const path = (ra.via.get(r.id) ?? []).filter((id) => id !== r.id);
      const bad = path.filter((id) => PASS_THROUGH_FORBIDDEN.includes(kindOf(after, id)));
      if (bad.length && (isNew || bad.some((id) => touched.has(id)))) issues.push(`${r.name} kan kun nås gennem ${bad.map((id) => roomName(after, id).toLowerCase()).join(" og ")}. Det er ikke en realistisk adgang.`);
      else if (r.kind === "vaerelse" && isNew && path.some((id) => !CIRCULATION.includes(kindOf(after, id)))) soft.push(`${r.name} nås gennem ${path.filter((id) => !CIRCULATION.includes(kindOf(after, id))).map((id) => roomName(after, id).toLowerCase()).join(" og ")} (gennemgangsrum). Mindre privat end fra gang eller entré.`);
    }
    if (!ra.root) issues.push("Planen har ingen entré eller indgangsdør at regne adgangen fra.");
    add({ key: "adgang", label: "Adgang", status: issues.length ? "fejl" : soft.length ? "usikker" : "ok", text: issues.length ? issues.join(" ") : soft.length ? soft.join(" ") : "Alle rum kan nås fra entréen uden at gå gennem et værelse eller bad." });
  }

  // 5. Doors: on a wall, usable width, room to swing.
  const doorIssues: string[] = [], doorSoft: string[] = [];
  const swings: { id: string; r: Rect }[] = [];
  for (const d of after.openings.filter((x) => x.kind === "dør")) {
    const w = openingWall(after, d);
    if (!w.wall) { doorIssues.push(`En dør i ${roomName(after, d.roomId).toLowerCase()} sidder ikke på en væg.`); continue; }
    const isNew = applied.newDoors.has(d.id);
    if (isNew && d.width < 0.7) doorIssues.push(`Den nye dør til ${roomName(after, d.roomId).toLowerCase()} er kun ${num(d.width * 100, 0)} cm. Mindst 70 cm, helst 80 cm.`);
    if (!isNew) continue;
    // A new door must open into a room where it fits; we try both sides.
    const sides = w.rooms.length ? w.rooms : [d.roomId];
    const fits = sides.map((id) => ({ id, r: swing(after, d, id) })).filter((x) => x.r && coveredBy(x.r, after.rooms.find((q) => q.id === x.id)!.rects));
    if (!fits.length) { doorIssues.push(`Den nye dør mellem ${sides.map((id) => roomName(after, id).toLowerCase()).join(" og ")} har ikke plads til at slå op i nogen af rummene.`); continue; }
    swings.push({ id: d.id, r: fits[0].r! });
  }
  for (const s of swings) for (const t of after.openings.filter((x) => x.kind === "dør" && x.id !== s.id)) {
    const tw = openingWall(after, t);
    for (const id of tw.rooms) { const r = swing(after, t, id); if (r && ov(r, s.r) > 0.05) doorSoft.push(`Den nye dør kan ramme en anden dør i ${roomName(after, id).toLowerCase()}. Vælg slagretning, så de ikke støder sammen.`); }
  }
  add({ key: "doere", label: "Døre", status: doorIssues.length ? "fejl" : doorSoft.length ? "usikker" : applied.newDoors.size ? "ok" : "ikke relevant", text: doorIssues.length ? doorIssues.join(" ") : doorSoft.length ? Array.from(new Set(doorSoft)).join(" ") : applied.newDoors.size ? "Nye døre sidder på en væg, er brede nok og kan slå op i et rum." : "Ingen nye døre." });

  // 6. Windows and daylight. Windows never change; habitable rooms that change need daylight.
  const winB = new Set(before.openings.filter((x) => x.kind === "vindue").map((x) => openingSeg(before, x)).filter((s): s is Seg => !!s).map(segKey));
  const winA = new Set(after.openings.filter((x) => x.kind === "vindue").map((x) => openingSeg(after, x)).filter((s): s is Seg => !!s).map(segKey));
  const winIssues: string[] = [], winSoft: string[] = [];
  if (winB.size !== winA.size || [...winA].some((k) => !winB.has(k))) winIssues.push("Forslaget ændrer vinduerne. Facaden røres ikke.");
  for (const id of touched) {
    const r = after.rooms.find((x) => x.id === id);
    if (!r || !HABITABLE.includes(r.kind)) continue;
    // Same walls as today (only a new use or name): the daylight is what it is now, nothing to check.
    const was = before.rooms.find((x) => x.id === r.id);
    if (was && JSON.stringify(was.rects) === JSON.stringify(r.rects)) continue;
    if (!ctx.reading.windowsKnown) { winIssues.push(`Vinduerne kan ikke aflæses på tegningen, så det kan ikke kontrolleres, at ${r.name.toLowerCase()} får dagslys.`); continue; }
    const ws = windowsOf(after, r.id);
    if (!ws.length) { winIssues.push(`${r.name} får intet vindue. Et opholdsrum eller værelse skal have dagslys og udsyn.`); continue; }
    const width = ws.reduce((t, w) => t + w.width, 0);
    // BR18: glass area about 10 % of floor; window height is not on a plan, assume 1,2 m and say so.
    if (width * 1.2 < roomArea(r) * 0.1) winSoft.push(`${r.name} har ${num(width, 1)} m vindue til ${num(roomArea(r))} m². Med en vindueshøjde på 1,2 m er det under 10 % af gulvarealet; højden står ikke på tegningen.`);
    else winSoft.push(`${r.name} har vindue (${num(width, 1)} m bredt). Vindueshøjden og om det kan bruges som redningsåbning, står ikke på tegningen.`);
  }
  add({ key: "vinduer", label: "Vinduer og dagslys", status: winIssues.length ? "fejl" : winSoft.length ? "usikker" : "ok", text: winIssues.length ? Array.from(new Set(winIssues)).join(" ") : winSoft.length ? winSoft.join(" ") : "Vinduerne er uændrede." });

  // 7. Dimensions: the drawing's scale against BBR and against m² written on the drawing.
  const maal: string[] = [], maalSoft: string[] = [];
  const ac = areaCheck(before, ctx.bbrArea);
  if (!ac.ok && ac.bbr != null && geometryChanged) maal.push(`${ac.message} Med en usikker målestok kan nye rum ikke måles.`);
  else if (!ac.ok) maalSoft.push(ac.message);
  for (const l of ctx.reading.labels) {
    const r = before.rooms.find((x) => x.id === l.roomId);
    if (!r) continue;
    const diff = Math.abs(roomArea(r) - l.areaM2) / l.areaM2;
    if (diff > 0.2) (touched.has(r.id) ? maal : maalSoft).push(`${r.name} står med ${num(l.areaM2)} m² på tegningen, men måler ${num(roomArea(r))} m² i planen.`);
  }
  add({ key: "maal", label: "Mål og arealer", status: maal.length ? "fejl" : maalSoft.length ? "usikker" : "ok", text: maal.length ? maal.join(" ") : maalSoft.length ? maalSoft.join(" ") : ac.bbr ? `Tegningen passer med BBR (${ac.message.split(".")[0].toLowerCase()}).` : "Arealet er kontrolleret." });

  // 8. Installations, structure and authorities: never blocking, always named.
  for (const [a, b] of [...applied.removedWallRooms, ...applied.movedWallRooms]) {
    const w = wallBetween(before, a, b);
    const bearing = w ? before.bearing[w.key] : undefined;
    const what = `Væggen mellem ${roomName(before, a).toLowerCase()} og ${roomName(before, b).toLowerCase()}`;
    if (bearing === "ja") conditions.push({ kind: "statik", text: `${what} er markeret som bærende. Den kan kun fjernes eller flyttes med en ingeniørs beregning og en bjælke, og det kræver byggetilladelse.` });
    else if (bearing !== "nej") conditions.push({ kind: "statik", text: `${what}: det vides ikke, om den er bærende. En ingeniør skal se den, før den fjernes eller flyttes.` });
  }
  if (applied.removedWallRooms.length || applied.movedWallRooms.length) {
    const unk = [...applied.removedWallRooms, ...applied.movedWallRooms].filter(([a, b]) => { const w = wallBetween(before, a, b); return !w || !before.bearing[w.key]; });
    if (unk.length) uncertain.push("Væggenes type (bærende, let skillevæg, installationer i væggen) står ikke på plantegningen.");
  }
  const wetNow = (id: string) => { const r = after.rooms.find((x) => x.id === id); return r && WET_KIND.includes(r.kind) && r.kind !== "alrum"; };
  for (const id of touched) {
    const r = after.rooms.find((x) => x.id === id);
    if (!r) continue;
    const was = before.rooms.find((x) => x.id === id);
    const fixture = ctx.reading.fixtures.some((f) => f.roomId === id && (f.kind === "bad" || f.kind === "toilet" || f.kind === "køkken" || f.kind === "faldstamme"));
    if ((r.kind === "bad" || r.kind === "toilet") && !(was && (was.kind === "bad" || was.kind === "toilet")) && !fixture) conditions.push({ kind: "vådrum", text: `${r.name} bliver vådrum: nyt afløb, fald, membran efter BR18 og By og Byg anvisning 252. Afløb og faldstamme skal findes og vurderes af VVS-installatør og kloakmester.` });
    if (r.kind === "koekken" && !(was && (was.kind === "koekken" || was.kind === "alrum")) && !fixture) conditions.push({ kind: "installationer", text: `Køkkenet flyttes til ${r.name.toLowerCase()}: nyt vand, afløb, emhætte og el til komfur. Kræver VVS og autoriseret el-installatør.` });
    if (r.kind === "vaerelse" && applied.newRooms.has(id)) conditions.push({ kind: "redningsåbning", text: `${r.name} skal have et vindue, der kan åbnes som redningsåbning (BR18), og varme. Vinduets mål står ikke på tegningen.` });
    void wetNow;
  }
  if (ctx.isFlat && geometryChanged) conditions.push({ kind: "forening", text: "I en ejer- eller andelslejlighed skal foreningen normalt godkende ændringer i vægge og installationer." });
  if (conditions.some((c) => c.kind === "statik" && /bærende\. Den/.test(c.text))) conditions.push({ kind: "myndighed", text: "Ændring af bærende konstruktioner kræver byggetilladelse fra kommunen." });
  const inst = conditions.filter((c) => c.kind === "vådrum" || c.kind === "installationer" || c.kind === "statik");
  add({ key: "installationer", label: "Konstruktion og installationer", status: inst.length ? "usikker" : "ok", text: inst.length ? `${inst.length} ændring${inst.length === 1 ? "" : "er"} afhænger af faglig afklaring.` : "Ingen bærende vægge, vådrum eller installationer flyttes." });

  return { ok: blocking.length === 0, checks, blocking, uncertain: Array.from(new Set(uncertain)), conditions };
}

/** Evaluate every direction against today's plan. */
export function evaluate(before: Plan, directions: Direction[], ctx: ValidateCtx): Evaluated[] {
  return directions.map((d) => {
    const applied = applyOps({ ...before, openings: ctx.reading.openings }, d.ops);
    const report = validate({ ...before, openings: ctx.reading.openings }, applied, ctx);
    return { ...d, plan: report.ok ? applied.plan : null, report, changed: [...applied.changed, ...applied.newRooms] };
  });
}

/** Rebuild plans and checks for a stored design. Only valid while the plan is the one it was made for. */
export function hydrate(design: Design, before: Plan): Evaluated[] {
  const ctx = { bbrArea: design.ctx?.bbrArea ?? null, isFlat: design.ctx?.isFlat ?? false, estimated: design.ctx?.estimated ?? /anslået/i.test(before.note ?? ""), reading: design.reading };
  return evaluate(before, design.directions, ctx).map((d) => {
    const bad = (d as StoredDirection).bad ?? [];
    return bad.length ? { ...d, plan: null, report: { ...d.report, ok: false, blocking: [...bad, ...d.report.blocking] } } : d;
  });
}

/** Whether a stored direction passed the checks (older designs kept the whole report). */
export const dirOk = (d: StoredDirection): boolean => d.ok ?? !!(d as Partial<Evaluated>).report?.ok;

/** Strip what `hydrate` can rebuild. */
export function lean(e: Evaluated, bad: string[] = []): StoredDirection {
  const { plan: _p, report, changed: _c, ...d } = e;
  void _p; void _c;
  return { ...d, ok: report.ok && !bad.length, ...(bad.length ? { bad } : {}) };
}

/** The before plan together with the openings that were read (what the drawings show as "i dag"). */
export const withOpenings = (before: Plan, reading: SourceReading): Plan => ({ ...before, openings: reading.openings });

/** Fingerprint of today's plan (rooms and their geometry). */
export function planKey(p: Plan | null): string {
  if (!p) return "0";
  const s = JSON.stringify(p.rooms.map((r) => [r.id, r.kind, floorOf(r), r.rects.map((q) => [q.x, q.y, q.w, q.h].map((n) => Math.round(n * 20)))]));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Today's plan for the architect agent: room ids, sizes, coordinates, walls and their known type. */
export function describeForAgent(p: Plan): string {
  const lines = p.rooms.map((r) => `- ${r.id} "${r.name}" (${r.kind}${floorOf(r) ? `, etage ${floorOf(r)}` : ""}): ${num(roomArea(r))} m², rektangler ${r.rects.map((q) => `[x ${r2(q.x)}–${r2(q.x + q.w)}, y ${r2(q.y)}–${r2(q.y + q.h)}]`).join(" ")}`);
  const ws = innerWalls(p).map((w) => `- væg ${w.rooms.join("|")}: ${Math.abs(w.x1 - w.x2) < EPS ? `lodret x=${r2(w.x1)}, y ${r2(Math.min(w.y1, w.y2))}–${r2(Math.max(w.y1, w.y2))}` : `vandret y=${r2(w.y1)}, x ${r2(Math.min(w.x1, w.x2))}–${r2(Math.max(w.x1, w.x2))}`} (${num(w.length, 2)} m), bærende: ${p.bearing[w.key] ?? "ukendt"}`);
  const outer = walls(p).filter((w) => w.outer).map((w) => `- ${w.rooms[0]}: ${Math.abs(w.x1 - w.x2) < EPS ? `x=${r2(w.x1)}, y ${r2(Math.min(w.y1, w.y2))}–${r2(Math.max(w.y1, w.y2))}` : `y=${r2(w.y1)}, x ${r2(Math.min(w.x1, w.x2))}–${r2(Math.max(w.x1, w.x2))}`}`);
  return `RUM:\n${lines.join("\n")}\n\nINDERVÆGGE (mellem to rum):\n${ws.join("\n") || "(ingen)"}\n\nYDRE KANTER (ingen nabo-rum på tegningen; kan være facade, trappeopgang eller nabolejlighed):\n${outer.join("\n")}`;
}

/** Turn openings the agent read (in metres, absolute) into openings on the plan. Anything off a wall is dropped. */
export function placeReadOpenings(p: Plan, raw: { kind: string; room?: string; x1: number; y1: number; x2: number; y2: number }[]): { openings: Opening[]; dropped: string[] } {
  const openings: Opening[] = [], dropped: string[] = [];
  const all = walls(p);
  raw.forEach((o, i) => {
    const kind = o.kind === "vindue" ? "vindue" : o.kind === "åbning" ? "åbning" : "dør";
    if (![o.x1, o.y1, o.x2, o.y2].every(Number.isFinite)) return;
    // Snap the short axis onto the nearest wall line within 30 cm, so a reading a few cm off still lands on the wall.
    const hz = Math.abs(o.y1 - o.y2) <= Math.abs(o.x1 - o.x2);
    const room = p.rooms.find((r) => r.id === o.room);
    const fl = room ? floorOf(room) : 0;
    const line = hz ? (o.y1 + o.y2) / 2 : (o.x1 + o.x2) / 2;
    const lo = hz ? Math.min(o.x1, o.x2) : Math.min(o.y1, o.y2), hi = hz ? Math.max(o.x1, o.x2) : Math.max(o.y1, o.y2);
    const cand = all.filter((w) => w.floor === fl && horizontal(w) === hz && Math.abs((hz ? w.y1 : w.x1) - line) < 0.3 && (hz ? Math.min(w.x1, w.x2) - EPS <= lo && Math.max(w.x1, w.x2) + EPS >= hi : Math.min(w.y1, w.y2) - EPS <= lo && Math.max(w.y1, w.y2) + EPS >= hi))
      .filter((w) => (kind === "vindue" ? w.outer : true))
      .sort((a, b) => Math.abs((hz ? a.y1 : a.x1) - line) - Math.abs((hz ? b.y1 : b.x1) - line));
    const w = cand[0];
    const label = `${kind === "vindue" ? "Vindue" : kind === "åbning" ? "Åbning" : "Dør"}${room ? ` i ${room.name.toLowerCase()}` : ""}`;
    if (!w || hi - lo < 0.4 || hi - lo > (kind === "vindue" ? 6 : 3)) { dropped.push(`${label} lå ikke på en væg i planen og er ikke brugt.`); return; }
    const s: Seg = hz ? { x1: lo, x2: hi, y1: w.y1, y2: w.y1, floor: fl } : { y1: lo, y2: hi, x1: w.x1, x2: w.x1, floor: fl };
    const a = anchor(p, s, { id: `${kind === "vindue" ? "v" : "d"}${i + 1}`, kind: kind as Opening["kind"] }, [o.room ?? "", ...w.rooms]);
    if (a) openings.push(a); else dropped.push(`${label} kunne ikke placeres på væggen.`);
  });
  return { openings, dropped };
}

/** Rooms of the approved plan that a photo can show, with what changed in each (for the visualisation agent). */
export function roomBrief(design: Design, before: Plan, roomId: string): { room: Room | null; changes: string[]; finishes: Finish[]; keep: string[] } {
  const d = hydrate(design, before).find((x) => x.id === design.approved?.id);
  if (!d?.plan) return { room: null, changes: [], finishes: [], keep: [] };
  const room = d.plan.rooms.find((r) => r.id === roomId) ?? null;
  const prev = before.rooms.find((r) => r.id === roomId);
  const changes: string[] = [];
  for (const op of d.ops) {
    if (op.op === "merge" && (op.a === roomId || op.b === roomId)) changes.push(`Væggen mellem ${roomName(before, op.a).toLowerCase()} og ${roomName(before, op.b).toLowerCase()} fjernes, så de bliver ét rum.`);
    if (op.op === "split" && op.roomId === roomId) changes.push(`Rummet deles med en ny let væg; den nye del bliver ${op.newName ?? ROOM_LABEL[op.newKind]}.`);
    if (op.op === "moveWall" && (op.a === roomId || op.b === roomId)) changes.push(`Væggen mellem ${roomName(before, op.a).toLowerCase()} og ${roomName(before, op.b).toLowerCase()} flyttes.`);
    if (op.op === "use" && op.roomId === roomId) changes.push(`Rummet bruges som ${(op.name ?? ROOM_LABEL[op.kind]).toLowerCase()}.`);
    if (op.op === "door" && (op.a === roomId || op.b === roomId)) changes.push(`Ny dør mellem ${roomName(before, op.a).toLowerCase()} og ${roomName(before, op.b).toLowerCase()}.`);
  }
  const keep = [
    ...(room ? [`Rummet er ${num(roomArea(room))} m², ${dims(room)}.`] : []),
    `${windowsOf(d.plan, roomId).length} vindue${windowsOf(d.plan, roomId).length === 1 ? "" : "r"} i rummet, uændret placering og størrelse.`,
    ...design.reading.fixtures.filter((f) => f.roomId === roomId && (f.kind === "skorsten" || f.kind === "faldstamme" || f.kind === "trappe" || f.kind === "skakt")).map((f) => `${f.kind}: ${f.note}`),
  ];
  void prev;
  return { room, changes, finishes: d.finishes.filter((f) => f.roomId === roomId || f.roomId === null), keep };
}
