/*
 * The architect's proposal: a realistic plan for the home, built only from the
 * floor plan drawn on the Plantegning step.
 *
 * Realism by construction. Every step is an operation on the existing rooms:
 * change what a room is used for, take down the wall between two neighbours,
 * put up one partition wall, or renovate a room. The outer walls never move,
 * so the home keeps its shape and its area. A step that makes the architect's
 * check fail (a bedroom without a window, a bath far from drains) is left out.
 *
 * Honest numbers. Each step is tried on the project and run through `derive`,
 * the same model as the rest of the project, so what a step "adds" here is
 * exactly what the value and budget show after it is used. Steps are picked
 * greedily by what they add after their own cost (incl. contingency), and only
 * if they add more than they cost.
 */
import { EMPTY_PLAN, innerWalls, mergeRooms, splitRoom, ROOM_LABEL, type Plan } from "./floorplan";
import { EMPTY_SELECTION, normalizeSelection, suggest, type PriceList, type Selection, type Suggestion } from "./renovation";
import { checkPlan, ideas } from "./architect";
import { derive } from "./model";
import type { Project } from "./project";

/** Apply one suggestion to a project. Null when it no longer fits (e.g. the room was merged away). */
export function applySuggestion(p: Project, s: Suggestion): Project | null {
  const before = p.plan.before ?? EMPTY_PLAN;
  const after = p.plan.after ?? before;
  const a = s.apply;
  const withWork = (proj: Project, roomId: string, works: string[]): Project => {
    const sel = normalizeSelection(proj.selection, before, proj.plan.after ?? before);
    let cur = sel.rooms[roomId] ?? [];
    // A new bath includes the floor tiles: a floor price in the same room would count twice.
    if (works.includes("bad")) cur = cur.filter((k) => k !== "gulv" && k !== "gulvslib");
    return { ...proj, selection: { ...sel, rooms: { ...sel.rooms, [roomId]: Array.from(new Set([...cur, ...works])) } } };
  };
  const setAfter = (plan: Plan): Project => ({ ...p, plan: { ...p.plan, after: plan } });

  if (a.kind === "convert") {
    if (!after.rooms.some((r) => r.id === a.roomId)) return null;
    let next = setAfter({ ...after, rooms: after.rooms.map((r) => (r.id === a.roomId ? { ...r, kind: a.to, name: ROOM_LABEL[a.to] } : r)) });
    next = withWork(next, a.roomId, a.work);
    if (a.moved) next = { ...next, selection: { ...next.selection, [a.moved]: true } };
    return next;
  }
  if (a.kind === "merge") {
    const ra = after.rooms.find((r) => r.id === a.a), rb = after.rooms.find((r) => r.id === a.b);
    if (!ra || !rb) return null;
    const wall = innerWalls(after).find((w) => w.rooms.includes(a.a) && w.rooms.includes(a.b));
    if (!wall) return null;
    const kitchenLiving = [ra.kind, rb.kind].includes("koekken") && [ra.kind, rb.kind].some((k) => k === "stue" || k === "alrum");
    const next = setAfter(mergeRooms(after, a.a, a.b, kitchenLiving ? "alrum" : undefined));
    const rooms = { ...next.selection.rooms, [a.a]: Array.from(new Set([...(next.selection.rooms[a.a] ?? []), ...(next.selection.rooms[a.b] ?? [])])) };
    delete rooms[a.b];
    // Unknown walls are priced as load-bearing (steel beam, engineer, permit): the safe side.
    const bearing = before.bearing[wall.key];
    const bearingRemoved = bearing === "nej" ? next.selection.bearingRemoved : Array.from(new Set([...next.selection.bearingRemoved, wall.key]));
    return { ...next, selection: { ...next.selection, rooms, bearingRemoved } };
  }
  if (a.kind === "work") {
    if (!after.rooms.some((r) => r.id === a.roomId)) return null;
    return withWork(p, a.roomId, [a.work]);
  }
  if (a.kind === "home") {
    if (a.work === "vinduer" || a.work === "el" || a.work === "vvs" || a.work === "isolering") return { ...p, selection: { ...p.selection, home: { ...p.selection.home, [a.work]: a.qty } } };
    let next = p;
    for (const r of after.rooms) next = withWork(next, r.id, [a.work]);
    return next;
  }
  const room = after.rooms.find((r) => r.id === a.roomId);
  if (!room) return null;
  const ri = room.rects.reduce((bi, q, i, arr) => (q.w * q.h > arr[bi].w * arr[bi].h ? i : bi), 0);
  const q = room.rects[ri];
  const ax = q.w >= q.h ? "x" : "y";
  const res = splitRoom(after, room.id, ri, ax, ax === "x" ? q.x + q.w / 2 : q.y + q.h / 2, "vaerelse");
  return res.newRoomId ? setAfter(res.plan) : null;
}

export type ProposalStep = {
  id: string;
  title: string;
  why: string;
  flags: string[];
  /** Change from this step alone, measured on the plan as it was before the step. */
  cost: number;
  value: number;
  net: number;
  rentPct: number;
  layout: boolean;
};

export type Proposal = {
  steps: ProposalStep[];
  /** The project with every step applied (plan after + selection). */
  project: Project;
  base: { value: number; renovation: number };
  total: { value: number; cost: number; net: number };
};

const LAYOUT = new Set(["convert", "merge", "split"]);

function candidates(p: Project, prices: PriceList): Suggestion[] {
  const d = derive(p, prices);
  const before = p.plan.before ?? EMPTY_PLAN;
  const after = p.plan.after ?? before;
  const isFlat = p.listing.type === "lejlighed";
  const own = [
    ...ideas(before, after, { prices, value: d.value?.asIs.mid ?? null, isFlat }),
    ...(d.ppmAt ? suggest({ plan: after, prices, ppmAt: d.ppmAt, condition: p.condition, yearBuilt: p.bbr?.yearBuilt ?? p.listing.yearBuilt, floors: p.bbr?.floors, isFlat, energyLabel: p.listing.energyLabel, rooms: p.listing.rooms, anchorPpm: d.anchor.ppm }) : []),
  ];
  const seen = new Set<string>();
  return own.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

/** Total cost incl. contingency, and the value in the middle of the range. */
function score(p: Project, prices: PriceList) {
  const d = derive(p, prices);
  const cost = d.renovation * (1 + p.assumptions.contingencyPct / 100);
  const errors = checkPlan(d.before, d.after, { isFlat: p.listing.type === "lejlighed", movedBath: p.selection.movedBath, movedKitchen: p.selection.movedKitchen, work: d.selection.rooms }).filter((i) => i.level === "fejl").length;
  return { value: d.value?.after.mid ?? null, cost, errors };
}

/**
 * Build the proposal from the plan as it is today. `skip` leaves steps out (the
 * member untoggled them, or the AI review called them unrealistic).
 */
export function buildProposal(p0: Project, prices: PriceList, skip: string[] = [], maxSteps = 6): Proposal | null {
  const before = p0.plan.before;
  if (!before?.rooms.length) return null;
  // Start clean from today's plan: nothing chosen yet. Damage from the condition report stays (it is not a choice).
  let cur: Project = { ...p0, plan: { ...p0.plan, after: null }, selection: { ...EMPTY_SELECTION } as Selection };
  const start = score(cur, prices);
  if (start.value == null) return null;
  const base = { value: start.value, renovation: start.cost };
  let curScore = start;
  const steps: ProposalStep[] = [];
  const tried = new Set(skip);

  for (let n = 0; n < maxSteps; n++) {
    let best: { s: Suggestion; next: Project; sc: ReturnType<typeof score>; net: number } | null = null;
    for (const s of candidates(cur, prices)) {
      if (tried.has(s.id)) continue;
      const next = applySuggestion(cur, s);
      if (!next) continue;
      const sc = score(next, prices);
      if (sc.value == null || sc.errors > curScore.errors) continue;
      const dv = sc.value - curScore.value!, dc = sc.cost - curScore.cost;
      // Must pay for itself, and by a margin worth the trouble (5 % of the cost, at least 10.000 kr).
      const net = dv - dc;
      if (dc <= 0 && dv <= 0) continue;
      if (net < Math.max(10_000, dc * 0.05)) continue;
      // Layout changes first among near-equals: they are what the plan is for.
      const rank = net * (LAYOUT.has(s.apply.kind) ? 1.15 : 1);
      if (!best || rank > best.net * (LAYOUT.has(best.s.apply.kind) ? 1.15 : 1)) best = { s, next, sc, net };
    }
    if (!best) break;
    tried.add(best.s.id);
    steps.push({
      id: best.s.id, title: best.s.title, why: best.s.why, flags: best.s.flags, rentPct: best.s.rentPct, layout: LAYOUT.has(best.s.apply.kind),
      cost: Math.round(best.sc.cost - curScore.cost), value: Math.round(best.sc.value! - curScore.value!), net: Math.round(best.net),
    });
    cur = best.next;
    curScore = best.sc;
  }
  const total = { value: Math.round(curScore.value! - base.value), cost: Math.round(curScore.cost - base.renovation), net: 0 };
  total.net = total.value - total.cost;
  return { steps, project: cur, base, total };
}

/** Hash of what the proposal depends on: today's plan and condition. */
export function proposalHash(p: Project): string {
  const s = JSON.stringify([(p.plan.before?.rooms ?? []).map((r) => [r.kind, r.rects.map((q) => [q.x, q.y, q.w, q.h].map((n) => Math.round(n * 10)))]), p.plan.before?.bearing ?? {}, p.condition, p.listing.type]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
