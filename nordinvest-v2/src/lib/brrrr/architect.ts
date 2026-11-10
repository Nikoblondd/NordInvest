/*
 * The architect: checks the plan after renovation and finds layout ideas, all in code.
 *
 *  - checkPlan: what is unrealistic or missing in the drawn plan (a bedroom under 7 m²,
 *    a living room without an outer wall for a window, a new bath far from the drains,
 *    no kitchen). Each issue can carry one fix that the page applies on a click.
 *  - layoutPremium: what more or fewer bedrooms and baths do to the value (an assumption,
 *    shown on the page), so ideas and the value panel use the same number.
 *  - ideas: rooms that can become a bedroom or an extra bath, with cost from the price list
 *    and value from layoutPremium.
 *
 * The AI review on top only chooses and explains among these. It never edits the plan.
 */
import { overlapArea as planOverlap, planArea, roomArea, walls, ROOM_LABEL, type Plan, type Rect, type Room, type RoomKind } from "./floorplan";
import { RENT_SHARE, type PriceList, type Suggestion } from "./renovation";

export type ArchFix =
  | { kind: "kind"; roomId: string; to: RoomKind; label: string }
  | { kind: "flag"; key: "movedBath" | "movedKitchen"; label: string }
  | { kind: "work"; roomId: string; work: string; label: string }
  | { kind: "overlap"; label: string };
export type ArchIssue = { id: string; level: "fejl" | "advarsel"; roomId?: string; text: string; fix?: ArchFix };
export type Counts = { bedrooms: number; baths: number; kitchens: number };

const HABITABLE: RoomKind[] = ["stue", "vaerelse", "alrum", "kontor"];
const WET: RoomKind[] = ["bad", "toilet", "koekken", "bryggers", "alrum"];
export const MIN_BEDROOM = 7;
const num = (n: number) => n.toLocaleString("da-DK", { maximumFractionDigits: 1 });

const overlapArea = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)), Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h)));
const largest = (r: Room) => r.rects.reduce((b, q) => (q.w * q.h > b.w * b.h ? q : b), r.rects[0]);
/** The usable width: the short side of the room's largest rectangle. */
export const minDim = (r: Room) => (r.rects.length ? Math.min(largest(r).w, largest(r).h) : 0);

/** Metres of outer wall per room (where a window can go, as far as the drawing shows). */
export function outerWall(p: Plan): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of walls(p)) if (w.outer) for (const id of w.rooms) m.set(id, (m.get(id) ?? 0) + w.length);
  return m;
}

export function counts(p: Plan): Counts {
  return {
    bedrooms: p.rooms.filter((r) => r.kind === "vaerelse" && roomArea(r) >= MIN_BEDROOM).length,
    baths: p.rooms.filter((r) => r.kind === "bad").length,
    kitchens: p.rooms.filter((r) => r.kind === "koekken" || r.kind === "alrum").length,
  };
}

/** Did this spot hold one of these kinds before (more than 0,5 m² overlap)? */
const wasKind = (before: Plan, room: Room, kinds: RoomKind[]) =>
  before.rooms.some((b) => kinds.includes(b.kind) && b.rects.some((q) => room.rects.some((r) => overlapArea(q, r) > 0.5)));
/** Is it next to (within 30 cm of) a room that had water and drains before? */
const nearWet = (before: Plan, room: Room) =>
  before.rooms.some((b) => WET.includes(b.kind) && b.rects.some((q) => room.rects.some((r) => gap(q, r) < 0.3)));

/** A room that is the same kind in the same place as before is the owner's existing room: not judged by today's rules. */
const unchanged = (before: Plan, room: Room) => before.rooms.some((b) => b.id === room.id && b.kind === room.kind && Math.abs(roomArea(b) - roomArea(room)) < 0.3);

export function checkPlan(before: Plan, after: Plan, ctx: { isFlat: boolean; movedBath: boolean; movedKitchen: boolean; work?: Record<string, string[]> }): ArchIssue[] {
  const out: ArchIssue[] = [];
  if (!after.rooms.length) return out;
  const ov = planOverlap(after);
  if (ov > 0.1) out.push({ id: "overlap", level: "fejl", text: `${num(ov)} m² er tegnet to gange (rum oven i hinanden). Det giver forkert areal, pris og værdi.`, fix: { kind: "overlap", label: "Ret overlap" } });
  const outer = outerWall(after);
  for (const r of after.rooms) {
    const a = roomArea(r);
    const same = unchanged(before, r);
    if (r.kind === "vaerelse" && a < MIN_BEDROOM && !same) {
      out.push({ id: `lille-${r.id}`, level: "fejl", roomId: r.id, text: `${r.name} er ${num(a)} m². Under ${MIN_BEDROOM} m² regner købere og mæglere det sjældent som et værelse, så det tæller ikke med i værdien.`, fix: { kind: "kind", roomId: r.id, to: "kontor", label: "Regn det som kontor" } });
    }
    if ((r.kind === "vaerelse" || r.kind === "stue" || r.kind === "alrum") && !same && minDim(r) < (r.kind === "vaerelse" ? 2.1 : 2.6)) {
      out.push({ id: `smal-${r.id}`, level: "advarsel", roomId: r.id, text: `${r.name} er kun ${num(minDim(r))} m bred. Det er svært at møblere${r.kind === "vaerelse" ? " med en dobbeltseng (kræver ca. 2,1 m)" : ""}.` });
    }
    if (HABITABLE.includes(r.kind) && !same && (outer.get(r.id) ?? 0) < 0.8) {
      out.push({
        id: `vindue-${r.id}`, level: ctx.isFlat ? "advarsel" : "fejl", roomId: r.id,
        text: `${r.name} har ingen ydervæg på tegningen, så der kan ikke sidde et vindue. Et rum til ophold skal have dagslys og en redningsåbning (BR18).${ctx.isFlat ? " I en lejlighed kan tegningen mangle ydervæggene: tjek det på stedet." : ""}`,
        fix: { kind: "kind", roomId: r.id, to: "depot", label: "Lav det til depot eller walk-in" },
      });
    }
    if (r.kind === "bad" && a < 2.5) out.push({ id: `badlille-${r.id}`, level: "advarsel", roomId: r.id, text: `${r.name} er ${num(a)} m². Under 2,5 m² er der sjældent plads til bruser, toilet og håndvask.` });
    if (r.kind === "bad" && a > 10 && !same) out.push({ id: `badstor-${r.id}`, level: "advarsel", roomId: r.id, text: `${r.name} er ${num(a)} m². Et bad prissættes pr. m², så et så stort bad bliver dyrt. 5–7 m² er nok: del rummet, og brug resten til fx bryggers eller depot.` });
    if (r.kind === "toilet" && a < 1) out.push({ id: `toiletlille-${r.id}`, level: "advarsel", roomId: r.id, text: `${r.name} er under 1 m². Det er for lidt til et toilet.` });
    if ((r.kind === "bad" || r.kind === "toilet") && !wasKind(before, r, ["bad", "toilet"]) && !ctx.movedBath) {
      const near = nearWet(before, r);
      out.push({
        id: `afloeb-${r.id}`, level: near ? "advarsel" : "fejl", roomId: r.id,
        text: near ? `${r.name} er nyt, men ligger op ad et rum med vand og afløb. Der skal stadig nyt afløb og vådrumssikring til.` : `${r.name} ligger langt fra boligens afløb. Et bad her kræver nyt afløb, eventuelt ny faldstamme og vådrum, og det er ikke med i budgettet endnu.`,
        fix: { kind: "flag", key: "movedBath", label: "Regn afløb og vådrum med" },
      });
    }
    // A room that becomes a bath or kitchen needs the bath or kitchen itself in the budget, not just paint.
    const work = ctx.work?.[r.id] ?? [];
    if ((r.kind === "bad" || r.kind === "toilet") && !wasKind(before, r, ["bad", "toilet"]) && ctx.work && !work.includes("bad")) {
      out.push({ id: `badpris-${r.id}`, level: "fejl", roomId: r.id, text: `${r.name} er nyt, men der er ikke regnet med selve badeværelset (vådrumsmembran, fliser, VVS). Uden det er budgettet for lavt.`, fix: { kind: "work", roomId: r.id, work: "bad", label: "Regn nyt bad med" } });
    }
    if (r.kind === "koekken" && !wasKind(before, r, ["koekken", "alrum"]) && ctx.work && !work.includes("koekken")) {
      out.push({ id: `koekkenpris-${r.id}`, level: "fejl", roomId: r.id, text: `${r.name} er nyt, men der er ikke regnet med et køkken. Uden det er budgettet for lavt.`, fix: { kind: "work", roomId: r.id, work: "koekken", label: "Regn nyt køkken med" } });
    }
    if (r.kind === "koekken" && !wasKind(before, r, ["koekken", "alrum"]) && !ctx.movedKitchen) {
      out.push({ id: `koekkenflyt-${r.id}`, level: "advarsel", roomId: r.id, text: `Køkkenet er flyttet til ${r.name.toLowerCase()}. Det kræver nyt afløb og vand, som ikke er med i budgettet endnu.`, fix: { kind: "flag", key: "movedKitchen", label: "Regn flytning af køkken med" } });
    }
  }
  const cb = counts(before), ca = counts(after);
  if (cb.kitchens > 0 && ca.kitchens === 0) out.push({ id: "intet-koekken", level: "fejl", text: "Planen har intet køkken eller køkkenalrum længere. Marker det rum, køkkenet skal stå i." });
  if (cb.baths > 0 && ca.baths === 0) out.push({ id: "intet-bad", level: "fejl", text: "Planen har intet badeværelse længere. Marker det rum, badet skal være i." });
  if (ca.bedrooms > 0 && ca.baths === 1 && ca.bedrooms >= 4) out.push({ id: "et-bad", level: "advarsel", text: `${ca.bedrooms} værelser og ét bad: købere og deleboere forventer typisk to badeværelser i en bolig af den størrelse.` });
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "fejl" ? -1 : 1));
}

/**
 * Value effect of the layout, as a share of the home's value. NordInvest's assumption,
 * shown on the page: an extra bedroom matters most in small homes, a second bath in big ones.
 * A bedroom that leaves under 18 m² of home per bedroom counts half (too cramped).
 */
export function layoutPremium(b: Counts, a: Counts, area: number): number {
  const step = (n: number) => (n <= 0 ? 0.06 : n === 1 ? 0.05 : n === 2 ? 0.03 : n === 3 ? 0.015 : 0);
  let pct = 0;
  for (let n = b.bedrooms; n < a.bedrooms; n++) pct += step(n) * (area / (n + 2) < 18 ? 0.5 : 1);
  for (let n = a.bedrooms; n < b.bedrooms; n++) pct -= step(n);
  const bath = (n: number) => (n <= 0 ? 0.05 : n === 1 ? (area >= 100 ? 0.03 : area >= 75 ? 0.015 : 0.005) : 0.005);
  for (let n = b.baths; n < a.baths; n++) pct += bath(n);
  for (let n = a.baths; n < b.baths; n++) pct -= bath(n);
  return Math.max(-0.12, Math.min(0.12, pct));
}

export function layoutLabel(b: Counts, a: Counts): string {
  const parts: string[] = [];
  if (a.bedrooms !== b.bedrooms) parts.push(`${b.bedrooms} → ${a.bedrooms} værelser`);
  if (a.baths !== b.baths) parts.push(`${b.baths} → ${a.baths} bad`);
  return parts.length ? `Indretning: ${parts.join(", ")}` : "Indretning";
}

const CONVERTIBLE: RoomKind[] = ["andet", "depot", "kontor", "bryggers", "entre"];

/**
 * Layout ideas for the plan as it is now: rooms that can become a bedroom, or an extra
 * bath. Cost from the price list, value from layoutPremium on the value as it stands.
 */
export function ideas(before: Plan, after: Plan, ctx: { prices: PriceList; value: number | null; isFlat: boolean }): Suggestion[] {
  const { prices, value } = ctx;
  if (!value || !after.rooms.length) return [];
  const area = planArea(after) || 1;
  const outer = outerWall(after);
  const now = counts(after);
  const out: Suggestion[] = [];
  const judge = (cost: number, v: { low: number; mid: number }): Suggestion["verdict"] => (v.low >= cost ? "god" : v.mid >= cost ? "tvivlsom" : "dårlig");
  const val = (pct: number) => ({ low: value * pct * 0.7, mid: value * pct, high: value * pct * 1.25 });

  for (const r of after.rooms) {
    const a = roomArea(r);
    const name = r.name.toLowerCase();
    // 1. A room that can be a bedroom: big enough, wide enough, an outer wall for the window.
    if ((CONVERTIBLE.includes(r.kind) || (r.kind === "stue" && after.rooms.filter((x) => x.kind === "stue" || x.kind === "alrum").length > 1)) && a >= MIN_BEDROOM && minDim(r) >= 2.1 && (outer.get(r.id) ?? 0) >= 0.8) {
      const pct = layoutPremium(now, { ...now, bedrooms: now.bedrooms + 1 }, area);
      const habitable = r.kind === "kontor" || r.kind === "stue";
      const c = prices.maling.price * a + (habitable ? 0 : prices.gulv.price * a + prices.doere.price);
      const v = val(pct);
      const flags = ["Værelset skal have et vindue, der kan åbnes som redningsåbning, og varme."];
      if (r.kind === "bryggers") flags.push("Vaskemaskine og tørretumbler skal så have en ny plads.");
      if (pct > 0) out.push({
        id: `arch-vaerelse-${r.id}`, title: `Lav ${name} om til værelse (${now.bedrooms} → ${now.bedrooms + 1})`,
        why: `${r.name} er ${num(a)} m² og ${num(minDim(r))} m bred med ydervæg. Et værelse mere ${now.bedrooms <= 2 ? "flytter prisen mest i en bolig af denne størrelse" : "gør boligen lettere at sælge og leje ud til deleboere"}.`,
        cost: { low: c * 0.8, mid: c, high: c * 1.3 }, value: v, rentPct: RENT_SHARE.ekstra_vaerelse * 100, flags, verdict: judge(c, v),
        apply: { kind: "convert", roomId: r.id, to: "vaerelse", work: habitable ? ["maling"] : ["maling", "gulv"] },
      });
    }
    // 2. A second bath: a toilet or small side room, best next to the drains.
    if (now.baths === 1 && area >= 75 && (r.kind === "toilet" ? a >= 2.5 : CONVERTIBLE.includes(r.kind) && a >= 3 && a <= 9)) {
      const pct = layoutPremium(now, { ...now, baths: 2 }, area);
      const wet = r.kind === "toilet" || wasKind(before, r, ["bad", "toilet"]);
      const near = wet || nearWet(before, r);
      const c = prices.bad.price * a + (near ? 0 : prices.flyt_bad.price);
      const v = val(pct);
      if (pct > 0) out.push({
        id: `arch-bad-${r.id}`, title: `Lav ${name} om til ekstra badeværelse`,
        why: `Boligen har ${num(area)} m² og ét bad. ${wet ? "Der er allerede vand og afløb." : near ? "Rummet ligger op ad vand og afløb." : "Rummet ligger langt fra afløbet, så nyt afløb er regnet med."}`,
        cost: { low: c * 0.85, mid: c, high: c * 1.3 }, value: v, rentPct: 2, verdict: judge(c, v),
        flags: ["Vådrum efter BR18 og By og Byg anvisning 252.", ...(ctx.isFlat && !wet ? ["I en ejerlejlighed skal ejerforeningen godkende nye afløb."] : [])],
        apply: { kind: "convert", roomId: r.id, to: "bad", work: ["bad"], moved: wet ? undefined : "movedBath" },
      });
    }
  }
  return out.sort((a, b) => (b.value.mid - b.cost.mid) - (a.value.mid - a.cost.mid)).slice(0, 4);
}

/** Short text of the plan for the AI review: rooms, sizes, windows, changes. */
export function describePlan(before: Plan, after: Plan): string {
  const ob = outerWall(before), oa = outerWall(after);
  const line = (r: Room, o: Map<string, number>) => `- ${r.name} (${ROOM_LABEL[r.kind]}): ${num(roomArea(r))} m², bredde ${num(minDim(r))} m, ydervæg ${num(o.get(r.id) ?? 0)} m`;
  return `FØR:\n${before.rooms.map((r) => line(r, ob)).join("\n")}\n\nEFTER:\n${after.rooms.map((r) => line(r, oa)).join("\n")}`;
}

/** A short fingerprint of the plan and choices, so an AI review is only redone when something changed. */
export function planHash(after: Plan, sel: unknown, condition: string): string {
  const s = JSON.stringify([after.rooms.map((r) => [r.kind, r.rects.map((q) => [q.x, q.y, q.w, q.h].map((n) => Math.round(n * 10)))]), sel, condition]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
