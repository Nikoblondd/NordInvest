/*
 * How far the architect has come, read from its answer while it is being written. The answer is
 * one JSON object in a fixed order (reading, concept, directions), so the keys that have appeared
 * tell the phase, and each finished "title" inside directions is one proposal written.
 */
export type ArchPhase = "reading" | "concept" | "directions";
export type ArchProgress = { phase: ArchPhase | null; titles: string[] };

export function progressOf(snapshot: string): ArchProgress {
  const d = snapshot.indexOf('"directions"');
  if (d >= 0) {
    const titles: string[] = [];
    const re = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
    for (const m of snapshot.slice(d).matchAll(re)) {
      try { titles.push(JSON.parse(`"${m[1]}"`)); } catch { titles.push(m[1]); }
    }
    return { phase: "directions", titles };
  }
  if (snapshot.includes('"concept"')) return { phase: "concept", titles: [] };
  if (snapshot.includes('"reading"')) return { phase: "reading", titles: [] };
  return { phase: null, titles: [] };
}

/** One line of the architect's progress stream (NDJSON). */
export type ArchEvent =
  | { t: "photos"; urls: string[]; plan: boolean }
  | { t: "thinking" }
  | { t: "progress"; phase: ArchPhase | null; titles: string[] }
  | { t: "checking" }
  | { t: "ping" }
  | { t: "done"; design: import("./design").Design }
  | { t: "error"; error: string };
