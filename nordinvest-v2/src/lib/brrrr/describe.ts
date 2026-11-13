/*
 * "Beskriv renoveringen": the member writes what they plan in their own words, and this turns it into
 * ticked work on the plan. Plain keyword rules, no model: free, instant and the same every time.
 * Everything it understood is shown back, so a misread is easy to spot and undo.
 */
import type { Plan, Room } from "./floorplan";
import { HOME_WORK, type Selection } from "./renovation";

export type Parsed = {
  rooms: Record<string, string[]>;
  home: Selection["home"];
  /** What was understood, as short Danish labels. */
  understood: string[];
  /** Things the text asks for that the plan or price list cannot take yet. */
  notes: string[];
};

const WET = new Set(["bad", "toilet", "koekken", "alrum", "altan"]);
const has = (t: string, re: RegExp) => re.test(t);

export function parseWork(text: string, plan: Plan): Parsed {
  const t = ` ${text.toLowerCase().replace(/[.,;:!?()]/g, " ")} `;
  const rooms: Record<string, string[]> = {};
  const home: Selection["home"] = {};
  const understood: string[] = [];
  const notes: string[] = [];
  const add = (rs: Room[], key: string) => { for (const r of rs) rooms[r.id] = Array.from(new Set([...(rooms[r.id] ?? []), key])); };
  const kind = (...ks: string[]) => plan.rooms.filter((r) => ks.includes(r.kind));
  const dry = plan.rooms.filter((r) => !WET.has(r.kind));
  const all = plan.rooms.filter((r) => r.kind !== "altan");
  const area = plan.rooms.reduce((s, r) => s + r.rects.reduce((a, q) => a + q.w * q.h, 0), 0);

  if (has(t, /køkken/)) {
    const k = kind("koekken", "alrum");
    if (k.length) { add(k, "koekken"); understood.push("Nyt køkken"); }
    else notes.push("Der er intet køkken på tegningen. Lav et rum om til køkken i tegningen, så regnes det med.");
  }
  if (has(t, /\bbad|badeværelse|vådrum|\btoilet/)) {
    const b = kind("bad", "toilet");
    const missing = has(t, /mangl|tilføj|ekstra|ny[te]? bad.*(hvor|der ikke)|sæt(te)? .*bad ind|bygge .*bad/);
    if (b.length) { add(b, "bad"); understood.push(b.length > 1 ? `Nyt bad (${b.length} rum)` : "Nyt bad"); }
    if (!b.length || missing) notes.push(b.length
      ? "Skal der være et ekstra bad, så del et rum eller lav et rum om til bad i tegningen herunder. Så tæller både prisen og den ekstra værdi af et bad mere."
      : "Der er intet bad på tegningen. Lav et rum om til bad i tegningen herunder, så regnes både prisen og værdien af et nyt bad med.");
  }
  if (has(t, /\bmal(e|er|ing|et|ede|erarbejde)?\b|spartl|opfrisk|spejs|friske? op/)) { add(all, "maling"); understood.push("Maling af hele boligen"); }
  const newFloor = has(t, /nye? gulv|skift\w* (\w+ )?gulv|læg\w* (\w+ )?gulv|parket|laminat|vinyl/);
  if (newFloor) { add(dry, "gulv"); understood.push("Nye gulve"); }
  else if (has(t, /slib|lakere|lakering/)) { add(dry, "gulvslib"); understood.push("Slibning af gulve"); }
  if (has(t, /\bdøre\b|\bdør\b|inderdør/)) { add(dry, "doere"); understood.push("Nye døre"); }
  if (has(t, /vindue/)) { home.vinduer = Math.max(4, Math.round(area / 10)); understood.push(`Nye vinduer (ca. ${home.vinduer} stk.)`); }
  if (has(t, /\bel\b|elinstallation|el-installation|ny el|eltavle|stikkontakt/)) { home.el = 1; understood.push("Ny el"); }
  if (has(t, /\brør\b|vvs|radiator|varmeanlæg|faldstamme/)) { home.vvs = 1; understood.push("Nye rør og radiatorer"); }
  if (has(t, /isoler/)) { home.isolering = 1; understood.push("Efterisolering"); }
  if (has(t, /\btag\b|tagrenovering|nyt tag|tagsten|tagpap/)) notes.push("Nyt tag er ikke i prislisten. Et tag løfter sjældent salgsprisen meget, men fjerner en K-skade: læg tilbuddet ind som skade i tilstandsrapporten.");
  if (has(t, /facade|udvendig maling|terrasse|\bhaven\b|haveanlæg|carport|garage/)) notes.push("Udvendigt arbejde (facade, terrasse, have) er ikke med i værdimodellen endnu.");
  for (const k of Object.keys(home)) if (!(HOME_WORK as readonly string[]).includes(k)) delete (home as Record<string, number>)[k];
  return { rooms, home, understood, notes };
}

/** Add the parsed work to the current selection (never removes what is already ticked). */
export function applyParsed(sel: Selection, p: Parsed): Selection {
  const rooms = { ...sel.rooms };
  for (const [id, ks] of Object.entries(p.rooms)) rooms[id] = Array.from(new Set([...(rooms[id] ?? []), ...ks]));
  return { ...sel, rooms, home: { ...sel.home, ...p.home } };
}
