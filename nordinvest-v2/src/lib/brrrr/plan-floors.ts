/*
 * Which floor each floor-plan drawing shows. Broker drawings carry their floor printed on them
 * ("Stueplan", "1. sal", "Kælder"); the listing itself never says. A floor only ever shows its
 * own drawing: a drawing labelled with another floor is never used as a stand-in.
 */
import type { HomeType } from "./valuation";
import type { Plan } from "./floorplan";

/** "1. sal" → 1, "Kælder" → -1, "Stueplan" → 0. Anything else, or two floors on one drawing, → null. */
export function floorOfLabel(raw: string | null | undefined): number | null {
  const t = ` ${(raw ?? "").toLowerCase().replace(/\s+/g, " ").trim()} `;
  if (!t.trim()) return null;
  const hits = new Set<number>();
  for (const m of t.matchAll(/(\d{1,2})\s*\.?\s*(?:sal|etage)\b/g)) hits.add(Number(m[1]));
  for (const m of t.matchAll(/(\d)\s*\.?\s*k(?:æ|ae)lder/g)) hits.add(-Number(m[1]));
  if (/k(?:æ|ae)lder|underetage|souterrain/.test(t) && ![...hits].some((h) => h < 0)) hits.add(-1);
  if (/stue ?(?:plan|etage)|\bstueetage\b|\bst\. ?plan\b|\bparterre\b|\bgrundplan\b|\bstuen\b/.test(t)) hits.add(0);
  return hits.size === 1 ? [...hits][0] : null;
}

/** Drawing url → the floor it shows, as the member will see it. */
export type DrawingFloors = Record<string, number>;

/**
 * The floors of the listing's drawings. A flat's drawings are numbered from the flat's own lowest
 * floor (a flat on "3. sal" is the ground floor of the plan). A home with one unlabelled drawing
 * uses it for the ground floor.
 */
export function drawingFloors(images: string[], labels: Record<string, number | null> | undefined, type: HomeType | string | null | undefined): DrawingFloors {
  const out: DrawingFloors = {};
  const known = images.filter((u) => typeof labels?.[u] === "number");
  if (type === "lejlighed") {
    if (images.length === 1) return { [images[0]]: 0 };
    const min = Math.min(...known.map((u) => labels![u] as number));
    for (const u of known) out[u] = (labels![u] as number) - min;
    return out;
  }
  for (const u of known) out[u] = labels![u] as number;
  if (images.length === 1 && !known.length) out[images[0]] = 0;
  return out;
}

/**
 * The drawing for one floor: the member's own choice when nothing says it shows another floor,
 * else the drawing labelled with this floor, else none.
 */
export function drawingFor(floor: number, chosen: string | null | undefined, images: string[], floors: DrawingFloors): string | null {
  if (chosen && (floors[chosen] === undefined || floors[chosen] === floor)) return chosen;
  return images.find((u) => floors[u] === floor) ?? null;
}

/** The member's stored choice for a floor (the ground floor keeps its own fields). */
export function chosenFor(plan: { imageUrl: string | null; floorImages?: Record<string, { url: string | null }> }, floor: number): string | null {
  return floor === 0 ? plan.imageUrl : plan.floorImages?.[String(floor)]?.url ?? null;
}

/** The floor to open on: the lowest floor with a drawing, ground floor first. */
export function firstFloor(images: string[], floors: DrawingFloors, chosen0: string | null): number {
  if (drawingFor(0, chosen0, images, floors)) return 0;
  const fs = Array.from(new Set(Object.values(floors))).sort((a, b) => a - b);
  return fs.find((f) => f >= 0) ?? fs[0] ?? 0;
}

const STAND_IN_NOTE = "Rummene er anslået ud fra areal og antal værelser.";
/** The plan "Behold" made from the area alone: no real room sits where these do. */
export const isStandIn = (p: Plan | null | undefined) => !!p && p.note === STAND_IN_NOTE;

/** The floor in a sentence: "ingen tegning af stueplanen / kælderen / 1. sal". */
export const floorInText = (f: number) => (f === 0 ? "stueplanen" : f === -1 ? "kælderen" : f < 0 ? `${-f}. kælder` : `${f}. sal`);
