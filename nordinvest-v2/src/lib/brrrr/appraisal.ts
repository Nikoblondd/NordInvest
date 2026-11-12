/*
 * Vurdering: what this particular home is worth, the way an appraiser builds
 * it. Start from what comparable homes actually sold for, at this home's
 * condition. Then deduct what is particular to this home and costs the buyer
 * money: damage from the condition report, and work the owners' association
 * has already decided. Every line has an amount and a source, the member can
 * add one adjustment of their own, and what has not been looked at is listed
 * instead of guessed. Pure: no model call.
 */
import type { ConditionItem, Condition } from "./renovation";

export type AppraisalInput = {
  /** Value at this home's condition, from comparable sales. */
  base: { low: number; mid: number; high: number } | null;
  nSales: number | null;
  confidence: "høj" | "middel" | "lav" | null;
  condition: Condition;
  report: { items: ConditionItem[] } | null;
  /** The flat's share of work the association has decided (from the papers). Null when the papers are not read. */
  associationShare: number | null;
  papersRead: boolean;
  isFlat: boolean;
  planDrawn: boolean;
  /** The member's own adjustment in kr (negative lowers the value). */
  own: number | null;
  ownNote?: string | null;
  asking: number | null;
};

export type AppraisalLine = { id: string; label: string; amount: number; note: string; source: string };
export type Appraisal = {
  base: { low: number; mid: number; high: number };
  lines: AppraisalLine[];
  value: { low: number; mid: number; high: number };
  /** Asking price minus the appraised value (positive = asking is above). */
  overAsking: number | null;
  overAskingPct: number | null;
  /** What a visit and the papers would add, and has not been done yet. */
  notSeen: string[];
  confidence: "høj" | "middel" | "lav";
};

const r5 = (n: number) => Math.round(n / 5000) * 5000;

export function appraise(i: AppraisalInput): Appraisal | null {
  if (!i.base) return null;
  const lines: AppraisalLine[] = [];
  // A home already valued as worn has part of its damage in that level: deducting it all again would count it twice.
  const worn = i.condition === "slidt" || i.condition === "renoveringskraevende";
  const serious = (i.report?.items ?? []).filter((x) => x.included && x.cost > 0 && (x.grade === "K3" || x.grade === "K2"));
  const k3 = serious.filter((x) => x.grade === "K3"), k2 = serious.filter((x) => x.grade === "K2");
  const sum = (xs: ConditionItem[]) => xs.reduce((s, x) => s + x.cost, 0);
  const f3 = worn ? 0.5 : 1, f2 = worn ? 0.25 : 0.5;
  if (k3.length) lines.push({
    id: "k3", label: `${k3.length} K3-${k3.length === 1 ? "skade" : "skader"}`, amount: -Math.round(sum(k3) * f3),
    note: worn ? "Halvdelen af udbedringen: resten ligger allerede i, at boligen er vurderet som slidt." : "Hele udbedringen: en køber betaler ikke for skader, der skal laves med det samme.",
    source: "Tilstandsrapporten",
  });
  if (k2.length) lines.push({
    id: "k2", label: `${k2.length} K2-${k2.length === 1 ? "skade" : "skader"}`, amount: -Math.round(sum(k2) * f2),
    note: worn ? "En fjerdedel af udbedringen: skaderne kan vente, og standen er allerede regnet ned." : "Halvdelen af udbedringen: skaderne kan vente, så en køber trækker sjældent det hele fra.",
    source: "Tilstandsrapporten",
  });
  if (i.associationShare && i.associationShare >= 1000) lines.push({
    id: "forening", label: "Vedtagne arbejder i foreningen", amount: -Math.round(i.associationShare),
    note: "Lejlighedens andel af arbejder, generalforsamlingen har vedtaget. Regningen følger med boligen.", source: "Foreningens papirer",
  });
  if (i.own) lines.push({ id: "egen", label: "Jeres egen justering", amount: Math.round(i.own), note: i.ownNote?.trim() || "Noget I har set, som tallene ikke kender.", source: "Jer" });

  const delta = lines.reduce((s, l) => s + l.amount, 0);
  const floor = i.base.low * 0.5;
  const value = { low: Math.max(floor, r5(i.base.low + delta)), mid: Math.max(floor, r5(i.base.mid + delta)), high: Math.max(floor, r5(i.base.high + delta)) };

  const notSeen: string[] = [];
  if (!i.report) notSeen.push("Tilstandsrapporten er ikke læst ind, så skader er ikke trukket fra.");
  else if ((i.report.items ?? []).some((x) => x.included && x.cost <= 0 && (x.grade === "K3" || x.grade === "K2"))) notSeen.push("Nogle K2/K3-skader har ingen pris og er ikke trukket fra.");
  if (i.isFlat && !i.papersRead) notSeen.push("Foreningens papirer er ikke læst, så vedtagne arbejder er ikke trukket fra.");
  if (!i.planDrawn) notSeen.push("Plantegningen er ikke tegnet, så indretningen er ikke vurderet.");
  notSeen.push("Boligen er ikke set indefra: lys, støj, udsigt og lugt kan flytte værdien begge veje.");

  // A valuation is only as good as its sales; every missing paper takes it one step down.
  const order = ["lav", "middel", "høj"] as const;
  let c = order.indexOf(i.confidence ?? "lav");
  if (!i.report || (i.isFlat && !i.papersRead)) c = Math.max(0, c - 1);
  return {
    base: i.base, lines, value,
    overAsking: i.asking ? i.asking - value.mid : null,
    overAskingPct: i.asking ? ((i.asking - value.mid) / value.mid) * 100 : null,
    notSeen, confidence: order[c],
  };
}
