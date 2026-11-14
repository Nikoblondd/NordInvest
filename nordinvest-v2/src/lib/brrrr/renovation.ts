/*
 * Renovation: the price list, what a plan costs, what it adds in value and rent,
 * and the suggestions. Pure and deterministic; the AI only adds wording on top.
 *
 * Value logic. Sales in the area span homes in every condition. A home in poor
 * condition sells in the lower part of that span, a newly renovated one in the
 * upper part. So:
 *   value as it stands  = the comparable kr/m² at the percentile for its condition
 *   value fully renovated = the comparable kr/m² at the 80–90 % percentile
 * The gap between the two is the most renovation can add. Each kind of work
 * gets a share of that gap (kitchen and bath the most), and only work the home
 * actually needs counts. Those shares are assumptions, shown as such.
 */

import { ROOM_LABEL, adjacent, diffPlans, planArea, roomArea, sharedLength, type Plan, type Room, type RoomKind } from "./floorplan";

export type Unit = "m2" | "stk" | "lbm" | "fast";
export const UNIT_LABEL: Record<Unit, string> = { m2: "kr/m²", stk: "kr/stk", lbm: "kr/lbm", fast: "kr" };

export type PriceItem = { key: string; label: string; unit: Unit; price: number; note?: string; group: "rum" | "bolig" | "planløsning" | "tillæg" };

/**
 * Standard prices, incl. moms and labour, 2026 level, for a standard quality.
 * They are NordInvest estimates, not quotes: replace them with your carpenter's prices.
 */
export const DEFAULT_PRICES: PriceItem[] = [
  { key: "koekken", label: "Nyt køkken inkl. hvidevarer og montering", unit: "stk", price: 95_000, group: "rum" },
  { key: "bad", label: "Nyt badeværelse (vådrumsmembran, fliser, VVS)", unit: "m2", price: 24_000, group: "rum", note: "Pr. m² gulv i badet" },
  { key: "gulv", label: "Nyt gulv (lamelparket, lagt)", unit: "m2", price: 650, group: "rum" },
  { key: "gulvslib", label: "Slibning og lakering af trægulv", unit: "m2", price: 260, group: "rum" },
  { key: "maling", label: "Maling af vægge og loft", unit: "m2", price: 320, group: "rum", note: "Pr. m² gulv i rummet" },
  { key: "doere", label: "Ny indvendig dør", unit: "stk", price: 6_500, group: "rum" },
  { key: "vinduer", label: "Nyt vindue (udskiftning)", unit: "stk", price: 9_500, group: "bolig" },
  { key: "el", label: "Ny el-installation", unit: "m2", price: 850, group: "bolig", note: "Pr. m² bolig" },
  { key: "vvs", label: "Nye vandrør og radiatorer", unit: "m2", price: 750, group: "bolig", note: "Pr. m² bolig" },
  { key: "isolering", label: "Efterisolering af loft", unit: "m2", price: 320, group: "bolig", note: "Pr. m² bolig (etageplan)" },
  { key: "vaeg_ned", label: "Nedrivning af ikke-bærende væg inkl. reparation", unit: "lbm", price: 4_800, group: "planløsning" },
  { key: "vaeg_baerende", label: "Ekstra for bærende væg: stålbjælke og montage", unit: "lbm", price: 9_000, group: "planløsning" },
  { key: "ingenioer", label: "Ingeniør: statisk beregning", unit: "fast", price: 18_000, group: "planløsning" },
  { key: "tilladelse", label: "Byggetilladelse: ansøgning og gebyr", unit: "fast", price: 6_000, group: "planløsning" },
  { key: "vaeg_ny", label: "Ny let skillevæg inkl. spartel og maling", unit: "lbm", price: 6_200, group: "planløsning" },
  { key: "flyt_koekken", label: "Flytning af køkken: nyt afløb og vand", unit: "fast", price: 28_000, group: "planløsning" },
  { key: "flyt_bad", label: "Flytning af bad: nyt afløb, faldstamme, vådrum", unit: "fast", price: 45_000, group: "planløsning" },
  { key: "affald", label: "Affald, container og slutrengøring", unit: "fast", price: 12_000, group: "tillæg" },
];

export type PriceList = Record<string, PriceItem>;
export const priceList = (overrides?: Partial<Record<string, number>>): PriceList =>
  Object.fromEntries(DEFAULT_PRICES.map((p) => [p.key, overrides?.[p.key] != null ? { ...p, price: overrides[p.key]!, note: p.note } : p]));

/** Work that can be ticked per room. */
export const ROOM_WORK: { key: string; label: string; kinds?: RoomKind[] }[] = [
  { key: "koekken", label: "Nyt køkken", kinds: ["koekken", "alrum"] },
  { key: "bad", label: "Nyt bad", kinds: ["bad", "toilet"] },
  { key: "gulv", label: "Nyt gulv" },
  { key: "gulvslib", label: "Slib gulv" },
  { key: "maling", label: "Maling" },
  { key: "doere", label: "Ny dør" },
];
export const HOME_WORK = ["vinduer", "el", "vvs", "isolering"] as const;

export type Selection = {
  /** roomId → work keys ticked in that room. */
  rooms: Record<string, string[]>;
  /** Whole-home work with quantity (windows: number; el/vvs/isolering: 1 = whole home). */
  home: Partial<Record<(typeof HOME_WORK)[number], number>>;
  /** Walls the user removed that are (maybe) load-bearing: wall keys. */
  bearingRemoved: string[];
  /** The kitchen or bath moved to a new place. */
  movedKitchen: boolean;
  movedBath: boolean;
};

/**
 * Work ticked on a room that no longer exists in the plan after (merged, or the
 * plan was changed after the work was chosen) moves to the room that now covers
 * it; work on a room that is gone is dropped. Cost and value always see the same rooms.
 */
export function normalizeSelection(sel: Selection, before: Plan, after: Plan): Selection {
  const ids = new Set(after.rooms.map((r) => r.id));
  const out: Record<string, string[]> = {};
  const add = (id: string, ks: string[]) => { out[id] = Array.from(new Set([...(out[id] ?? []), ...ks])); };
  for (const [id, ks] of Object.entries(sel.rooms)) {
    if (!ks.length) continue;
    if (ids.has(id)) { add(id, ks); continue; }
    const q0 = before.rooms.find((r) => r.id === id)?.rects[0];
    if (!q0) continue;
    const cx = q0.x + q0.w / 2, cy = q0.y + q0.h / 2;
    const host = after.rooms.find((r) => r.rects.some((q) => cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h));
    if (host) add(host.id, ks);
  }
  return { ...sel, rooms: out };
}

export const EMPTY_SELECTION: Selection = { rooms: {}, home: {}, bearingRemoved: [], movedKitchen: false, movedBath: false };

export type CostLine = { key: string; label: string; qty: number; unit: Unit; price: number; amount: number; roomId?: string; mandatory?: boolean; source?: string };

export type ConditionItem = { id: string; grade: "K0" | "K1" | "K2" | "K3" | "UN"; text: string; cost: number; included: boolean };

/** Every cost line for a plan: room work, home work, wall changes, moved rooms, and condition-report damage. */
export function costLines(before: Plan, after: Plan, sel: Selection, prices: PriceList, condition: ConditionItem[] = []): CostLine[] {
  const L: CostLine[] = [];
  const add = (key: string, qty: number, extra: Partial<CostLine> = {}) => {
    const p = prices[key];
    if (!p || qty <= 0) return;
    L.push({ key, label: p.label, qty: Math.round(qty * 10) / 10, unit: p.unit, price: p.price, amount: p.price * qty, ...extra });
  };
  for (const room of after.rooms) {
    const area = roomArea(room);
    for (const k of sel.rooms[room.id] ?? []) {
      const unit = prices[k]?.unit;
      add(k, unit === "m2" ? area : 1, { roomId: room.id, label: `${prices[k]?.label ?? k} · ${room.name}` });
    }
  }
  const homeArea = planArea(after);
  for (const k of HOME_WORK) {
    const q = sel.home[k];
    if (!q) continue;
    add(k, prices[k]?.unit === "m2" ? homeArea * Math.min(1, q) : q);
  }
  const d = diffPlans(before, after);
  const bearingSet = new Set(sel.bearingRemoved);
  const removed = d.removedWalls;
  // A wall nobody has checked counts as maybe load-bearing: the prudent cost stays in until it is marked "nej".
  const bearing = removed.filter((w) => bearingSet.has(w.key) || before.bearing[w.key] !== "nej");
  const unknown = bearing.filter((w) => !bearingSet.has(w.key) && !before.bearing[w.key]);
  add("vaeg_ned", removed.reduce((s, w) => s + w.length, 0));
  if (bearing.length) {
    add("vaeg_baerende", bearing.reduce((s, w) => s + w.length, 0), { mandatory: true, source: unknown.length === bearing.length ? "Ukendt om væggen er bærende: regnet med, til den er tjekket (marker den i plantegningen)" : "Væggen er eller kan være bærende" });
    add("ingenioer", 1, { mandatory: true, source: "Bærende væg kræver statisk beregning" });
    add("tilladelse", 1, { mandatory: true, source: "Ændring af bærende konstruktion kræver byggetilladelse (BR18)" });
  }
  add("vaeg_ny", d.newWalls.reduce((s, w) => s + w.length, 0));
  if (sel.movedKitchen) add("flyt_koekken", 1);
  if (sel.movedBath) add("flyt_bad", 1);
  for (const c of condition.filter((x) => x.included && x.cost > 0)) {
    L.push({ key: `tilstand:${c.id}`, label: `${c.grade}: ${c.text}`, qty: 1, unit: "fast", price: c.cost, amount: c.cost, mandatory: c.grade === "K2" || c.grade === "K3", source: "Tilstandsrapport" });
  }
  if (L.length) add("affald", 1);
  return L;
}

export const total = (lines: CostLine[]) => lines.reduce((s, l) => s + l.amount, 0);

/** Condition now → where in the local kr/m² span the home sells as it stands. */
export type Condition = "renoveringskraevende" | "slidt" | "middel" | "god";
export const CONDITION_LABEL: Record<Condition, string> = { renoveringskraevende: "Skal totalrenoveres", slidt: "Slidt", middel: "Middel", god: "God / nyistandsat" };
export const CONDITION_PCT: Record<Condition, number> = { renoveringskraevende: 0.15, slidt: 0.3, middel: 0.5, god: 0.75 };

/** Share of the condition gap each kind of work closes. Assumptions, documented on the page. */
export const UPLIFT_SHARE: Record<string, number> = {
  koekken: 0.24, bad: 0.2, gulv: 0.1, gulvslib: 0.06, maling: 0.08, doere: 0.03,
  vinduer: 0.07, el: 0.05, vvs: 0.05, isolering: 0.03, planloesning: 0.09,
};

/** Most a full renovation can add over the home as it stands (low / mid / high case). An assumption: Danish renovated-vs-unrenovated premiums are typically 15–35 %. */
export const FULL_CAP = { low: 0.2, mid: 0.3, high: 0.4 };

/**
 * What a full renovation adds over the same home as it stands, by its condition now. A documented
 * assumption: in Danish sales a renovated home typically sells 15–35 % above an unrenovated one of the
 * same size and place; a home already in middle condition has less to gain, one in good condition little.
 */
export const RENO_PREMIUM: Record<Condition, number> = { renoveringskraevende: 0.3, slidt: 0.2, middel: 0.12, god: 0.04 };

/**
 * The premium for a full renovation, from up to three estimates: the documented assumption above, the
 * renovated listings in the postcode, and the spread in local sales (only when there are enough of them
 * to separate the 85 % point from the home's own point). The middle estimate is used, never below 60 %
 * of the assumption: a thin or lumpy sample must not make a new kitchen worth 0 kr. The member's own
 * number for a renovated home always wins.
 */
export function renoPremium(condition: Condition, nowPpm: number, f85Ppm: number | null, anchor: { ppm?: number | null; own?: boolean } = {}): { pct: number; source: string } {
  const p0 = RENO_PREMIUM[condition];
  if (anchor.own && anchor.ppm && anchor.ppm > 0 && nowPpm > 0) return { pct: Math.max(0, anchor.ppm / nowPpm - 1), source: "jeres eget tal for en renoveret bolig" };
  const est: { v: number; s: string }[] = [{ v: p0, s: "erfaringstal" }];
  if (anchor.ppm && anchor.ppm > 0 && nowPpm > 0) est.push({ v: anchor.ppm / nowPpm - 1, s: "renoverede boliger til salg i postnummeret" });
  if (f85Ppm && nowPpm > 0 && f85Ppm / nowPpm - 1 > 0.02) est.push({ v: f85Ppm / nowPpm - 1, s: "spredningen i handlerne" });
  const sorted = [...est].sort((a, b) => a.v - b.v);
  const mid = sorted.length === 2 ? (sorted[0].v + sorted[1].v) / 2 : sorted[Math.floor(sorted.length / 2)].v;
  const pct = Math.min(FULL_CAP.high, Math.max(p0 * 0.6, mid));
  return { pct, source: est.map((e) => e.s).join(", ") };
}

export type Comparables = { p: (q: number) => number };

export type ValueAfter = {
  asIs: { low: number; mid: number; high: number };
  after: { low: number; mid: number; high: number };
  full: { low: number; mid: number; high: number };
  coveredShare: number;
  lines: { key: string; label: string; share: number; amount: number }[];
  note: string;
  anchored: boolean;
};

/**
 * Value as it stands and after the chosen work. `ppmAt(q)` is the local comparable
 * kr/m² at quantile q (from the valuation). Area after the plan counts.
 *
 * `band` is the ± uncertainty around the middle (from the valuation's confidence).
 * `anchorPpm` is the kr/m² for a fully renovated home of this kind here: the user's own
 * number, or renovated listings in the postnummer scaled to sales level. With an anchor
 * the full-renovation value comes from real renovated homes, not a quantile guess, so the
 * band can be narrower. `layoutPct` is the effect of more or fewer bedrooms and baths.
 */
export function valueAfter(
  ppmAt: (q: number) => number, condition: Condition, areaBefore: number, areaAfter: number, sel: Selection, planChanged: boolean, mergedKitchenLiving: boolean,
  band = 0.08, opts: { anchorPpm?: number | null; anchorSource?: string; anchorOwn?: boolean; layoutPct?: number; layoutLabel?: string; roomShare?: Record<string, number> } = {},
): ValueAfter {
  const q0 = CONDITION_PCT[condition];
  const asIsMid = ppmAt(q0) * areaBefore;
  const asIs = { low: asIsMid * (1 - band), mid: asIsMid, high: asIsMid * (1 + band) };
  const scale = areaAfter / areaBefore;
  const base = asIsMid * scale;
  const anchored = !!opts.anchorPpm && opts.anchorPpm > 0;
  const prem = renoPremium(condition, ppmAt(q0), ppmAt(0.85), { ppm: opts.anchorPpm, own: opts.anchorOwn });
  const fullMid = base * (1 + prem.pct);
  const fb = anchored ? Math.min(band, 0.05) : band;
  const full = { low: fullMid * (1 - fb), mid: fullMid, high: fullMid * (1 + fb) };
  // Surface work (paint, floors, doors) in some rooms only closes its share for those rooms' part of the home.
  const part = new Map<string, number>();
  const whole = (k: string) => part.set(k, 1);
  for (const [id, ks] of Object.entries(sel.rooms)) for (const k of ks) {
    if (!PER_AREA.has(k) || !opts.roomShare) whole(k);
    else part.set(k, Math.min(1, (part.get(k) ?? 0) + (opts.roomShare[id] ?? 0)));
  }
  for (const [k, v] of Object.entries(sel.home)) if (v) whole(k);
  if (planChanged && mergedKitchenLiving) whole("planloesning");
  if (part.has("gulv") && part.has("gulvslib")) part.set("gulvslib", Math.max(0, (part.get("gulvslib") ?? 0) - (part.get("gulv") ?? 0)));
  const lines = Array.from(part).filter(([k, f]) => UPLIFT_SHARE[k] && f > 0.001).map(([k, f]) => ({ key: k, label: f < 0.999 ? `${WORK_LABEL[k] ?? k} (${Math.round(f * 100)} % af boligen)` : WORK_LABEL[k] ?? k, share: UPLIFT_SHARE[k] * f, amount: 0 }));
  const covered = Math.min(1, lines.reduce((s, l) => s + l.share, 0));
  const gap = Math.max(0, fullMid - base);
  for (const l of lines) l.amount = gap * l.share;
  const layout = base * (opts.layoutPct ?? 0);
  if (layout) lines.push({ key: "indretning", label: opts.layoutLabel ?? "Flere værelser eller bad", share: 0, amount: layout });
  const mid = base + gap * covered + layout;
  const ab = anchored ? Math.max(0.04, band - 0.03) : band;
  const after = { low: mid * (1 - ab), mid, high: mid * (1 + ab) };
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const note = `I nuværende stand (${CONDITION_LABEL[condition].toLowerCase()}) er boligen sat i den ${q0 < 0.4 ? "lave" : q0 > 0.6 ? "høje" : "midterste"} del af områdets handelspriser. Nyrenoveret er den regnet ${pct(prem.pct)} højere (${prem.source}). Hvert arbejde dækker en del af forskellen, køkken og bad mest. Usikkerhed ±${pct(ab)}.`;
  return { asIs, after, full, coveredShare: covered, lines, note, anchored };
}

/** Work priced per m² of a room: its value effect scales with the room's share of the home. */
const PER_AREA = new Set(["maling", "gulv", "gulvslib", "doere"]);

export const WORK_LABEL: Record<string, string> = {
  koekken: "Nyt køkken", bad: "Nyt bad", gulv: "Nye gulve", gulvslib: "Slibning af gulve", maling: "Maling", doere: "Nye døre",
  vinduer: "Nye vinduer", el: "Ny el", vvs: "Nye rør og radiatorer", isolering: "Efterisolering", planloesning: "Ny planløsning (køkkenalrum)",
};

/** Rent effect of work, as a share of the rent. Only applies where the rent may be set to the market. */
export const RENT_SHARE: Record<string, number> = { koekken: 0.05, bad: 0.05, gulv: 0.02, gulvslib: 0.015, maling: 0.01, planloesning: 0.03, vinduer: 0.01, ekstra_vaerelse: 0.08 };

export type Suggestion = {
  id: string;
  title: string;
  why: string;
  cost: { low: number; mid: number; high: number };
  value: { low: number; mid: number; high: number };
  rentPct: number;
  flags: string[];
  verdict: "god" | "tvivlsom" | "dårlig";
  apply: { kind: "merge"; a: string; b: string } | { kind: "work"; roomId: string; work: string } | { kind: "home"; work: string; qty: number } | { kind: "split"; roomId: string }
    | { kind: "convert"; roomId: string; to: RoomKind; work: string[]; moved?: "movedBath" | "movedKitchen" };
};

const age = (y?: number | null) => (y ? new Date().getFullYear() - y : null);

/** Rule-based suggestions from the plan, BBR facts and the value model. Cost and value come from the same functions as the editor. */
export function suggest(args: {
  plan: Plan; prices: PriceList; ppmAt: (q: number) => number; condition: Condition; yearBuilt?: number | null; floors?: number | null;
  isFlat: boolean; energyLabel?: string | null; rooms?: number | null; anchorPpm?: number | null; anchorOwn?: boolean;
}): Suggestion[] {
  const { plan, prices, ppmAt, condition } = args;
  const area = planArea(plan) || 1;
  // The same gap as valueAfter: up to the anchor when there is one, else the 85 % point capped at FULL_CAP.
  const now = ppmAt(CONDITION_PCT[condition]);
  const gap = now * renoPremium(condition, now, ppmAt(0.85), { ppm: args.anchorPpm, own: args.anchorOwn }).pct * area;
  const val = (share: number) => ({ low: gap * share * 0.8, mid: gap * share, high: gap * share * 1.15 });
  const out: Suggestion[] = [];
  const old = (age(args.yearBuilt) ?? 0) > 60;
  const judge = (cost: number, value: { low: number; mid: number }): Suggestion["verdict"] => (value.low >= cost ? "god" : value.mid >= cost ? "tvivlsom" : "dårlig");

  const kitchens = plan.rooms.filter((r) => r.kind === "koekken");
  const livings = plan.rooms.filter((r) => r.kind === "stue");
  for (const k of kitchens) {
    for (const s of livings) {
      if (!adjacent(plan, k.id, s.id)) continue;
      const len = sharedLength(plan, k.id, s.id);
      const maybeBearing = args.isFlat || old || (args.floors ?? 1) > 1;
      const base = prices.vaeg_ned.price * len + prices.affald.price * 0.3;
      const extra = maybeBearing ? prices.vaeg_baerende.price * len + prices.ingenioer.price + prices.tilladelse.price : 0;
      const cost = { low: base, mid: base + extra * 0.5, high: base + extra };
      const value = val(UPLIFT_SHARE.planloesning);
      const flags = [
        maybeBearing
          ? `Væggen kan være bærende${args.isFlat ? " (etageejendom)" : old ? " (ældre byggeri)" : ""}. Det kan ikke ses på en plantegning: få en ingeniør til at vurdere den. Er den bærende, kræver det byggetilladelse, og ${Math.round(extra).toLocaleString("da-DK")} kr ekstra er regnet med i det høje tal.`
          : "Ser ud til at være en let skillevæg. Bekræft det, før I river den ned.",
      ];
      if (args.isFlat) flags.push("I en ejerlejlighed skal ejerforeningen normalt godkende indgreb i vægge.");
      out.push({
        id: `alrum-${k.id}-${s.id}`, title: `Slå ${k.name.toLowerCase()} og ${s.name.toLowerCase()} sammen til køkkenalrum`,
        why: `De deler ${len.toFixed(1).replace(".", ",")} m væg. Køkkenalrum er det, købere og lejere efterspørger i dag, og det får boligen til at virke større.`,
        cost, value, rentPct: RENT_SHARE.planloesning * 100, flags, verdict: judge(cost.mid, value), apply: { kind: "merge", a: s.id, b: k.id },
      });
    }
  }
  for (const k of kitchens) {
    const c = prices.koekken.price;
    const v = val(UPLIFT_SHARE.koekken);
    out.push({ id: `koekken-${k.id}`, title: k.name === ROOM_LABEL.koekken ? "Nyt køkken" : `Nyt køkken i ${k.name.toLowerCase()}`, why: "Køkkenet er det rum, der flytter prisen mest ved salg og leje.", cost: { low: c * 0.75, mid: c, high: c * 1.3 }, value: v, rentPct: RENT_SHARE.koekken * 100, flags: [], verdict: judge(c, v), apply: { kind: "work", roomId: k.id, work: "koekken" } });
  }
  for (const b of plan.rooms.filter((r) => r.kind === "bad")) {
    const c = prices.bad.price * roomArea(b);
    const v = val(UPLIFT_SHARE.bad);
    out.push({ id: `bad-${b.id}`, title: `Nyt badeværelse (${roomArea(b).toFixed(1).replace(".", ",")} m²)`, why: "Et nyt bad hæver både salgspris og leje, og et gammelt bad er ofte en skjult K2-skade.", cost: { low: c * 0.8, mid: c, high: c * 1.3 }, value: v, rentPct: RENT_SHARE.bad * 100, flags: ["Vådrum skal udføres efter BR18 og By og Byg anvisning 252, gerne med vådrumsattest."], verdict: judge(c, v), apply: { kind: "work", roomId: b.id, work: "bad" } });
  }
  {
    const c = prices.maling.price * area;
    const v = val(UPLIFT_SHARE.maling);
    out.push({ id: "maling", title: "Mal hele boligen", why: "Billig og hurtig. Gør fremvisning og udlejning lettere.", cost: { low: c * 0.8, mid: c, high: c * 1.2 }, value: v, rentPct: RENT_SHARE.maling * 100, flags: [], verdict: judge(c, v), apply: { kind: "home", work: "maling", qty: 1 } });
  }
  {
    const c = prices.gulvslib.price * area;
    const v = val(UPLIFT_SHARE.gulvslib);
    out.push({ id: "gulvslib", title: "Slib og lak gulvene", why: "Hvis der er trægulv under, giver det meget for pengene.", cost: { low: c * 0.8, mid: c, high: c * 1.2 }, value: v, rentPct: RENT_SHARE.gulvslib * 100, flags: ["Kun hvis der er massivt trægulv. Ellers: nyt gulv."], verdict: judge(c, v), apply: { kind: "home", work: "gulvslib", qty: 1 } });
  }
  // A big living room in a home with few rooms: an extra bedroom raises the rent most.
  const big = livings.filter((s) => roomArea(s) >= 26);
  if (big.length && (args.rooms ?? 9) <= 3) {
    const s = big[0];
    const len = Math.sqrt(roomArea(s));
    const c = prices.vaeg_ny.price * len + prices.doere.price;
    const v = val(0.04);
    out.push({ id: `deling-${s.id}`, title: `Del ${s.name.toLowerCase()} op og få et ekstra værelse`, why: `${s.name} er ${roomArea(s).toFixed(0)} m². Et ekstra værelse gør boligen lettere at leje ud til par eller deleboere.`, cost: { low: c * 0.8, mid: c, high: c * 1.3 }, value: v, rentPct: RENT_SHARE.ekstra_vaerelse * 100, flags: ["Et værelse skal have vindue (dagslys og redningsåbning efter BR18)."], verdict: judge(c, v), apply: { kind: "split", roomId: s.id } });
  }
  if (args.energyLabel && /^[E-G]/i.test(args.energyLabel)) {
    const n = Math.max(4, Math.round(area / 10));
    const c = prices.vinduer.price * n;
    const v = val(UPLIFT_SHARE.vinduer);
    out.push({ id: "vinduer", title: `Nye vinduer (ca. ${n} stk.)`, why: `Energimærke ${args.energyLabel.toUpperCase()}: nye vinduer sænker varmeregningen og giver et bedre mærke.`, cost: { low: c * 0.8, mid: c, high: c * 1.3 }, value: v, rentPct: RENT_SHARE.vinduer * 100, flags: ["I en ejerlejlighed hører vinduer ofte under ejerforeningen."], verdict: judge(c, v), apply: { kind: "home", work: "vinduer", qty: n } });
  }
  return out.sort((a, b) => (b.value.mid - b.cost.mid) - (a.value.mid - a.cost.mid));
}

export { ROOM_LABEL };
export type { Room };
