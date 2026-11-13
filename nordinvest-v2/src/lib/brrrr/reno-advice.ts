/*
 * Renoveringsrådgiveren: what each piece of work costs, what it adds to the sale price and to the rent,
 * and whether it pays. Every number comes from running the same model (derive) with and without the work,
 * so the advice can never disagree with the value shown elsewhere. No AI here: free and the same every time.
 */
import { derive } from "./model";
import { buildProposal } from "./proposal";
import { HOME_WORK, WORK_LABEL, type PriceList, type Selection } from "./renovation";
import type { Project } from "./project";

export type Verdict = "salg" | "leje" | "nej";

export type ItemEcon = {
  key: string;
  label: string;
  /** Ticked in the plan now, or a suggestion not ticked yet. */
  chosen: boolean;
  /** Incl. the buffer for the unforeseen. */
  cost: number;
  /** Added to the sale price. */
  value: number;
  /** Added to the monthly rent (null when the rent cannot follow the work). */
  rent: number | null;
  net: number;
  /** Years for the extra rent to pay the part of the cost the sale price does not cover. */
  payback: number | null;
  verdict: Verdict;
};

export type RenoAdvice = {
  asIs: number;
  items: ItemEcon[];
  /** Layout changes (extra room, extra bath) that pay, from the proposal engine. */
  layout: { id: string; title: string; why: string; cost: number; value: number; net: number }[];
  plan: { cost: number; value: number };
  best: { keys: string[]; cost: number; value: number; selection: Selection } | null;
  /** The conclusion in one sentence. */
  headline: string;
  outcome: "renover" | "delvist" | "opfrisk" | "lad-vaere";
};

const WET = new Set(["bad", "toilet", "koekken", "alrum", "altan"]);
const RENT_YEARS = 10;
const r5 = (n: number) => Math.round(n / 5000) * 5000;

function keysOf(sel: Selection): string[] {
  const s = new Set<string>();
  for (const ks of Object.values(sel.rooms)) for (const k of ks) s.add(k);
  for (const [k, n] of Object.entries(sel.home)) if (n) s.add(k);
  return Array.from(s);
}

function without(sel: Selection, key: string): Selection {
  const rooms: Selection["rooms"] = {};
  for (const [id, ks] of Object.entries(sel.rooms)) rooms[id] = ks.filter((k) => k !== key);
  const home = { ...sel.home };
  delete (home as Record<string, number>)[key];
  return { ...sel, rooms, home };
}

/** Add one piece of work where it belongs on the plan. Null when the plan has no room for it. */
function withWork(p: Project, sel: Selection, key: string): Selection | null {
  const plan = p.plan.after ?? p.plan.before;
  if (!plan?.rooms.length) return null;
  const pick = (ok: (kind: string) => boolean) => plan.rooms.filter((r) => ok(r.kind)).map((r) => r.id);
  let ids: string[] = [];
  if ((HOME_WORK as readonly string[]).includes(key)) {
    const area = plan.rooms.reduce((s, r) => s + r.rects.reduce((a, q) => a + q.w * q.h, 0), 0);
    return { ...sel, home: { ...sel.home, [key]: key === "vinduer" ? Math.max(4, Math.round(area / 10)) : 1 } };
  }
  if (key === "koekken") ids = pick((k) => k === "koekken" || k === "alrum");
  else if (key === "bad") ids = pick((k) => k === "bad" || k === "toilet");
  else if (key === "maling") ids = pick((k) => k !== "altan");
  else if (key === "gulv" || key === "gulvslib" || key === "doere") ids = pick((k) => !WET.has(k));
  if (!ids.length) return null;
  const rooms = { ...sel.rooms };
  for (const id of ids) rooms[id] = Array.from(new Set([...(rooms[id] ?? []), key]));
  return { ...sel, rooms };
}

const CANDIDATES = ["maling", "gulvslib", "koekken", "bad", "gulv", "doere", "vinduer", "el", "vvs", "isolering"];

export function renoAdvice(p: Project, prices: PriceList): RenoAdvice | null {
  const d = derive(p, prices);
  if (!d.value) return null;
  const buffer = 1 + (p.assumptions.contingencyPct ?? 15) / 100;
  const sel = d.selection;
  const score = (s: Selection) => {
    const x = derive({ ...p, selection: s }, prices);
    return { value: x.value?.after.mid ?? 0, cost: x.renovation * buffer, rent: x.rent.after?.mid ?? null };
  };
  const now = { value: d.value.after.mid, cost: d.renovation * buffer, rent: d.rent.after?.mid ?? null };
  const chosen = keysOf(sel);
  const judge = (key: string, cost: number, value: number, rent: number | null, isChosen: boolean): ItemEcon => {
    const net = value - cost;
    const payback = rent && rent > 0 && net < 0 ? -net / (rent * 12) : null;
    const verdict: Verdict = net >= 0 ? "salg" : payback != null && payback <= RENT_YEARS ? "leje" : "nej";
    return { key, label: WORK_LABEL[key] ?? key, chosen: isChosen, cost: Math.round(cost), value: Math.round(value), rent: rent != null ? Math.round(rent / 50) * 50 : null, net: Math.round(net), payback, verdict };
  };

  const items: ItemEcon[] = [];
  for (const k of chosen) {
    if (!WORK_LABEL[k]) continue;
    const o = score(without(sel, k));
    const dr = now.rent != null && o.rent != null ? now.rent - o.rent : null;
    items.push(judge(k, now.cost - o.cost, now.value - o.value, dr, true));
  }
  for (const k of CANDIDATES) {
    if (chosen.includes(k) || (k === "gulvslib" && chosen.includes("gulv")) || (k === "gulv" && chosen.includes("gulvslib"))) continue;
    const s = withWork(p, sel, k);
    if (!s) continue;
    const o = score(s);
    const dr = now.rent != null && o.rent != null ? o.rent - now.rent : null;
    const it = judge(k, o.cost - now.cost, o.value - now.value, dr, false);
    if (it.cost > 0) items.push(it);
  }
  const order: Record<Verdict, number> = { salg: 0, leje: 1, nej: 2 };
  items.sort((a, b) => order[a.verdict] - order[b.verdict] || b.net - a.net);

  // The plan with only the work that pays (chosen or suggested).
  let best: RenoAdvice["best"] = null;
  const keep = items.filter((i) => i.verdict !== "nej").map((i) => i.key);
  if (keep.length) {
    let s: Selection = { ...sel, rooms: Object.fromEntries(Object.keys(sel.rooms).map((id) => [id, [] as string[]])), home: {} };
    // Keep work the model does not price per item (e.g. none), then add each paying item.
    for (const k of keep) s = chosen.includes(k) ? addBack(s, sel, k) : withWork(p, s, k) ?? s;
    const b = score(s);
    best = { keys: keep, cost: Math.round(b.cost), value: Math.round(b.value - d.value.asIs.mid), selection: s };
  }

  let layout: RenoAdvice["layout"] = [];
  try {
    const pr = p.plan.before?.rooms.length ? buildProposal(p, prices, [], 3) : null;
    layout = (pr?.steps ?? []).filter((s) => s.layout).map((s) => ({ id: s.id, title: s.title, why: s.why, cost: s.cost, value: s.value, net: s.net }));
  } catch { layout = []; }

  const pays = items.filter((i) => i.verdict === "salg");
  const viaRent = items.filter((i) => i.verdict === "leje");
  const drop = items.filter((i) => i.chosen && i.verdict === "nej");
  const names = (xs: ItemEcon[]) => join(xs.slice(0, 3).map((x) => x.label.toLowerCase()));
  let outcome: RenoAdvice["outcome"];
  let headline: string;
  const cheap = pays.length > 0 && pays.every((i) => ["maling", "gulvslib", "doere"].includes(i.key));
  const years = (xs: ItemEcon[]) => Math.round(Math.max(...xs.map((x) => x.payback ?? 0)));
  if (!pays.length && !viaRent.length && !layout.length) {
    outcome = "lad-vaere";
    headline = "Ingen af arbejderne lægger mere på salgsprisen, end de koster her. Lav kun det nødvendige, og træk det fra i jeres bud.";
  } else if (!pays.length) {
    outcome = "opfrisk";
    headline = `Intet arbejde lægger mere på salgsprisen, end det koster. ${viaRent.length ? `${cap(names(viaRent))} tjener sig ind via lejen på ca. ${years(viaRent)} år.` : ""}${layout.length ? ` En ombygning kan dog betale sig: ${layout[0].title.toLowerCase()}.` : ""}`.trim();
  } else if (cheap && !viaRent.length && !layout.length) {
    outcome = "opfrisk";
    headline = `Her betaler kun en opfriskning sig: ${names(pays)}. Større arbejder koster mere, end de lægger på salgsprisen.`;
  } else if (drop.length) {
    outcome = "delvist";
    headline = `${cap(names(pays))} betaler sig. ${cap(names(drop))} koster mere, end ${drop.length === 1 ? "det" : "de"} giver.`;
  } else {
    outcome = "renover";
    headline = `Det betaler sig at renovere: ${names(pays)} lægger mere på salgsprisen, end ${pays.length === 1 ? "det" : "de"} koster.`;
  }

  return {
    asIs: Math.round(d.value.asIs.mid), items, layout,
    plan: { cost: Math.round(now.cost), value: Math.round(now.value - d.value.asIs.mid) },
    best, headline, outcome,
  };
}

function addBack(s: Selection, from: Selection, key: string): Selection {
  const rooms = { ...s.rooms };
  for (const [id, ks] of Object.entries(from.rooms)) if (ks.includes(key)) rooms[id] = Array.from(new Set([...(rooms[id] ?? []), key]));
  const home = { ...s.home };
  const n = (from.home as Record<string, number | undefined>)[key];
  if (n) (home as Record<string, number>)[key] = n;
  return { ...s, rooms, home };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function join(xs: string[]): string {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} og ${xs[xs.length - 1]}`;
}

/** Short fingerprint, so a written assessment is only asked for again when the numbers changed. */
export function adviceHash(a: RenoAdvice): string {
  const s = JSON.stringify([a.asIs, a.plan, a.items.map((i) => [i.key, i.chosen, r5(i.cost), r5(i.value)])]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charAt(i).charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}
