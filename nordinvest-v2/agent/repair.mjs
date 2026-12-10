// Optional self-repair. When a portal changes its JSON shape AND all the known
// field aliases fail (so a whole task yields 0 usable rows despite a 200 + rows),
// this asks Claude to locate the new field path from a real sample row, then
// splices that path into MAPPINGS so the normaliser recovers on the next sweep.
//
// Deliberately narrow and safe: it only ever discovers a DOT-PATH for a known
// field (price/id/area/zip) and validates it against the sample before adopting
// it. It never writes or executes code. No key → it just logs and backs off.

import { MAPPINGS } from "./portals.mjs";

const CRITICAL = {
  boligsiden: ["id", "price", "area", "zip"],
  ejendomstorvet: ["id", "price", "area", "zip", "returnPercent"],
};

function at(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export async function attemptRepair(source, sampleRow, log = console) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    log.warn(`[repair] ${source}: schema drift detected but ANTHROPIC_API_KEY not set — skipping auto-repair.`);
    return { repaired: false, reason: "no_key" };
  }
  const fields = CRITICAL[source] || ["id", "price"];
  const prompt =
    `A property-listing JSON object changed shape and my field mappings broke.\n` +
    `For EACH of these logical fields, return the dot-path in the sample that holds its value ` +
    `(numbers for price/area/zip/returnPercent; a stable unique id for "id"). ` +
    `Use only paths that exist in the sample. Reply with ONLY a JSON object like ` +
    `{"price":"a.b","id":"x"} and omit any field you cannot find.\n\n` +
    `Fields: ${fields.join(", ")}\n\nSample:\n${JSON.stringify(sampleRow).slice(0, 6000)}`;

  let data;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.NORDINVEST_AGENT_MODEL || "claude-sonnet-5",
        max_tokens: 400,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      log.warn(`[repair] ${source}: Claude API ${res.status}`);
      return { repaired: false, reason: `api_${res.status}` };
    }
    data = await res.json();
  } catch (e) {
    log.warn(`[repair] ${source}: ${e}`);
    return { repaired: false, reason: "fetch_error" };
  }

  const text = (data?.content || []).map((b) => b.text || "").join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { repaired: false, reason: "no_json" };
  let mapping;
  try { mapping = JSON.parse(m[0]); } catch { return { repaired: false, reason: "bad_json" }; }

  const added = {};
  for (const field of fields) {
    const path = mapping[field];
    if (typeof path !== "string" || !path) continue;
    const val = at(sampleRow, path);
    const ok = field === "id" ? (val != null && String(val).length > 0)
                              : Number.isFinite(Number(val));
    if (!ok) continue;
    if (!MAPPINGS[source][field]) MAPPINGS[source][field] = [];
    if (!MAPPINGS[source][field].includes(path)) {
      MAPPINGS[source][field].unshift(path); // prefer the freshly-verified path
      added[field] = path;
    }
  }
  const repaired = Object.keys(added).length > 0;
  if (repaired) log.info(`[repair] ${source}: adopted new paths ${JSON.stringify(added)}`);
  return { repaired, added };
}
