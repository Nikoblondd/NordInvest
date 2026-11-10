import { MUNICIPALITIES } from "@/lib/kommuner";
import { ZIP_NAME, kommuneOf } from "@/lib/postnumre";

/*
 * Search agents: a member's own standing searches on the whole market. Each
 * agent has criteria (the Deal-motor's own filters, kommuner and optionally
 * single towns), a schedule (every hour, every third hour, every day, on
 * weekdays or once a week, Danish time), a cap on new listings per run and an
 * e-mail switch. Each run looks only at listings that came on the market since
 * the last run. Shared by the app (client) and the runner.
 */

export type Market = "bolig" | "investering";
export type Freq = "hourly" | "every3" | "daily" | "weekdays" | "weekly";

export type Criteria = {
  market: Market;
  /** Kommune slugs; empty means the whole country. */
  municipalities: string[];
  /** Boligsiden type id(s) for homes, comma-separated when several ("condo,villa"). */
  type: string;
  priceMin: number | null;
  priceMax: number | null;
  areaMin: number | null;
  roomsMin: number | null;
  minScore: number | null;
  minYield: number | null;
  minCashflow: number | null;
  /** Investment subcategory, e.g. "Boligudlejning". */
  subcat: string | null;
  /** Postnumre inside the kommuner; empty means every town in them. */
  zips: number[];
};

export type Schedule = { freq: Freq; hour: number; weekday: number };

/** What the investor wants the property for. It decides how matches are ranked and judged. */
export type Strategy = "udlejning" | "familie" | "flip" | "erhverv";
export const STRATEGIES: { id: Strategy; label: string; lead: string }[] = [
  { id: "udlejning", label: "Udlejning", lead: "Cash flow og afkast fra dag ét" },
  { id: "familie", label: "Familiebolig", lead: "Forældrekøb eller egen bolig til en god pris" },
  { id: "flip", label: "Renovering og salg", lead: "Billigt pr. m², ældre, med potentiale" },
  { id: "erhverv", label: "Erhverv", lead: "Udlejningsejendomme, butik, kontor" },
];

/** The AI's short take on a match, in Danish. */
export type HitAi = { fit: number; take: string; risk: string; by: "ai" | "regler" };

export type HitStatus = "ny" | "set" | "gemt" | "afvist";
export type Hit = {
  id: string;
  foundAt: string;
  /** True when it came in after the agent was created (not part of the first scan). */
  fresh: boolean;
  status: HitStatus;
  savedId?: string;
  address: string;
  road: string;
  zip: number;
  city: string;
  price: number;
  area: number | null;
  rooms: number | null;
  score: number;
  cashFlow: number;
  capRate: number;
  rent: number | null;
  image: string | null;
  url: string;
  source: string;
  href: string;
  priceChangePct: number | null;
  daysOnMarket?: number | null;
  yearBuilt?: number | null;
  energy?: string | null;
  /** Kr. pr. m², and the median for the same postnummer among today's matches. */
  sqm?: number | null;
  zipSqm?: number | null;
  /** Short facts an investor scans for: price cut, cheap per m², long on the market. */
  signals?: string[];
  /** 0-100: how well it fits the agent's strategy. */
  fit?: number;
  ai?: HitAi | null;
};

export type Run = { at: string; matches: number; fresh: number; emailed: boolean; ok: boolean };

export type Agent = {
  id: string;
  name: string;
  active: boolean;
  strategy?: Strategy;
  /** The member's own words, when the agent was described in plain Danish. */
  brief?: string;
  criteria: Criteria;
  schedule: Schedule;
  email: boolean;
  /** At most this many new listings per run (1-10). */
  maxPerRun?: number;
  createdAt: string;
  updatedAt: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  seen: string[];
  runs: Run[];
  hits: Hit[];
};

export const MAX_AGENTS = 12;
export const MAX_HITS = 80;

export const TYPES = [
  { id: "condo", label: "Ejerlejlighed" },
  { id: "villa", label: "Villa" },
  { id: "terraced house", label: "Rækkehus" },
  { id: "cooperative", label: "Andelsbolig" },
];
export const SUBCATS = ["Boligudlejning", "Kontor", "Detailhandel & butik", "Lager & produktion", "Hotel & restaurant", "Andre typer", "Grunde"];
export const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
export const FREQ_LABEL: Record<Freq, string> = { hourly: "Hver time", every3: "Hver 3. time", daily: "Hver dag", weekdays: "Hverdage", weekly: "En gang om ugen" };
/** Hours (Danish time) the frequent schedules run at. */
const HOURLY = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const EVERY3 = [7, 10, 13, 16, 19, 22];
export const PER_RUN_MAX = 10;
export const perRunOf = (a: Pick<Agent, "maxPerRun">) => Math.min(PER_RUN_MAX, Math.max(1, Math.round(a.maxPerRun ?? PER_RUN_MAX)));

export const EMPTY_CRITERIA: Criteria = {
  market: "bolig", municipalities: [], type: "condo", priceMin: null, priceMax: 3000000, areaMin: null, roomsMin: null,
  minScore: null, minYield: null, minCashflow: null, subcat: null, zips: [],
};

/** The chosen home types as labels, e.g. "Ejerlejlighed og villa". */
export function typeLabel(type: string): string {
  const ls = type.split(",").map((id) => TYPES.find((t) => t.id === id)?.label).filter((x): x is string => !!x);
  if (!ls.length) return "Bolig";
  return ls.length === 1 ? ls[0] : `${ls.slice(0, -1).join(", ")} og ${ls[ls.length - 1].toLowerCase()}`;
}

export const muniName = (slug: string) => MUNICIPALITIES.find((m) => m.slug === slug)?.name ?? slug;
const mio = (n: number) => `${(n / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 1 })} mio.`;

/** A name that says what the agent looks for, e.g. "Ejerlejlighed i Aarhus under 2,5 mio." */
export function suggestName(c: Criteria): string {
  const what = c.market === "investering" ? (c.subcat ?? "Erhverv") : typeLabel(c.type);
  const where = c.municipalities.length === 0 ? "hele landet" : c.municipalities.length <= 2 ? c.municipalities.map(muniName).join(" og ") : `${muniName(c.municipalities[0])} og ${c.municipalities.length - 1} andre`;
  return `${what} i ${where}${c.priceMax ? ` under ${mio(c.priceMax)}` : ""}`;
}

/** The criteria as short chips for cards and mails. */
export function criteriaChips(c: Criteria): string[] {
  const out: string[] = [];
  out.push(c.market === "investering" ? (c.subcat ?? "Erhverv") : typeLabel(c.type));
  out.push(c.municipalities.length === 0 ? "Hele landet" : (c.zips ?? []).length ? townLabel(c.zips) : c.municipalities.map(muniName).join(", "));
  if (c.priceMin && c.priceMax) out.push(`${mio(c.priceMin)} til ${mio(c.priceMax)} kr.`);
  else if (c.priceMax) out.push(`Under ${mio(c.priceMax)} kr.`);
  else if (c.priceMin) out.push(`Over ${mio(c.priceMin)} kr.`);
  if (c.areaMin) out.push(`Mindst ${c.areaMin} m²`);
  if (c.roomsMin) out.push(`Mindst ${c.roomsMin} vær.`);
  if (c.minScore) out.push(`Score ${c.minScore}+`);
  if (c.minYield) out.push(`Afkast ${c.minYield.toLocaleString("da-DK")} %+`);
  if (c.minCashflow != null) out.push(`Cash flow ${c.minCashflow >= 0 ? "+" : ""}${c.minCashflow.toLocaleString("da-DK")} kr./md.+`);
  return out;
}

export function scheduleLabel(s: Schedule): string {
  if (s.freq === "hourly" || s.freq === "every3") return "Hver morgen";
  // One run a day, early morning (see the agents cron).
  return s.freq === "weekly" ? `Hver ${WEEKDAYS[s.weekday]} morgen` : s.freq === "weekdays" ? "Hverdage, om morgenen" : "Hver morgen";
}

/** The Deal-motor search query for these criteria. */
export function searchParams(c: Criteria): URLSearchParams {
  const q = new URLSearchParams({ market: c.market, sort: "score", strategy: "cashflow", limit: "100" });
  if (c.municipalities.length) q.set("municipality", c.municipalities.join(",")); else q.set("all", "1");
  if (c.market === "bolig") q.set("type", c.type || "condo");
  const put = (k: string, v: number | null) => { if (v != null && Number.isFinite(v)) q.set(k, String(v)); };
  put("priceMin", c.priceMin); put("priceMax", c.priceMax); put("areaMin", c.areaMin); put("roomsMin", c.roomsMin);
  put("minScore", c.minScore); put("minYield", c.minYield); put("minCashflow", c.minCashflow);
  if (c.market === "investering" && c.subcat) q.set("subcat", c.subcat);
  return q;
}

/* ---------- Danish time ---------- */

/** Minutes Copenhagen is ahead of UTC at this instant (60 in winter, 120 in summer). */
function cphOffset(at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Copenhagen", timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
  const m = part.match(/GMT([+-]\d+)(?::(\d+))?/);
  return m ? Number(m[1]) * 60 + Math.sign(Number(m[1])) * Number(m[2] ?? 0) : 60;
}

/** Year, month, day and weekday of a moment in Copenhagen. */
function cphDate(at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Copenhagen", year: "numeric", month: "numeric", day: "numeric", weekday: "short" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}

/** The next time this schedule fires after `now`, as an ISO string (UTC). */
export function nextRun(s: Schedule, now = new Date()): string {
  const base = cphDate(now);
  for (let i = 0; i < 9; i++) {
    const day = new Date(Date.UTC(base.y, base.m - 1, base.d + i, 12));
    const wd = day.getUTCDay();
    if (s.freq === "weekdays" && (wd === 0 || wd === 6)) continue;
    if (s.freq === "weekly" && wd !== s.weekday) continue;
    const hours = s.freq === "hourly" ? HOURLY : s.freq === "every3" ? EVERY3 : [s.hour];
    for (const hour of hours) {
      const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, 0);
      const at = new Date(guess - cphOffset(new Date(guess)) * 60000);
      if (at.getTime() > now.getTime() + 60000) return at.toISOString();
    }
  }
  return new Date(now.getTime() + 86400000).toISOString();
}

/** "i dag kl. 07.00", "i morgen kl. 07.00" or "fre. 17. okt. kl. 07.00". */
export function whenLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "Ikke planlagt";
  const at = new Date(iso);
  const a = cphDate(at), b = cphDate(now);
  const days = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);
  const time = at.toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" });
  if (days === 0) return `i dag kl. ${time}`;
  if (days === 1) return `i morgen kl. ${time}`;
  if (days === -1) return `i går kl. ${time}`;
  return `${at.toLocaleDateString("da-DK", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Copenhagen" })} kl. ${time}`;
}

/** Cleans criteria from the client: only known fields, sane numbers. */
export function cleanCriteria(raw: unknown): Criteria {
  const r = (raw ?? {}) as Record<string, unknown>;
  const n = (v: unknown, min: number, max: number) => {
    const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x * 100) / 100)) : null;
  };
  const slugs = new Set(MUNICIPALITIES.map((m) => m.slug));
  const market: Market = r.market === "investering" ? "investering" : "bolig";
  const out: Criteria = {
    market,
    municipalities: Array.isArray(r.municipalities) ? Array.from(new Set(r.municipalities.filter((s): s is string => typeof s === "string" && slugs.has(s)))).slice(0, 30) : [],
    type: (() => {
      const ts = Array.from(new Set(String(r.type ?? "").split(",").map((x) => x.trim()).filter((x) => TYPES.some((t) => t.id === x))));
      return ts.length ? ts.join(",") : "condo";
    })(),
    priceMin: n(r.priceMin, 0, 1e9),
    priceMax: n(r.priceMax, 0, 1e9),
    areaMin: n(r.areaMin, 0, 100000),
    roomsMin: n(r.roomsMin, 0, 50),
    minScore: n(r.minScore, 0, 100),
    minYield: n(r.minYield, -50, 50),
    minCashflow: n(r.minCashflow, -1e6, 1e6),
    subcat: market === "investering" && typeof r.subcat === "string" && SUBCATS.includes(r.subcat) ? r.subcat : null,
    zips: [],
  };
  // Towns only count inside the chosen kommuner.
  if (out.municipalities.length && Array.isArray(r.zips)) {
    const munis = new Set(out.municipalities);
    out.zips = Array.from(new Set(r.zips.map(Number).filter((z) => Number.isInteger(z) && munis.has(kommuneOf(z) ?? "")))).slice(0, 300);
  }
  return out;
}

/** "Vejle, Vejle Øst og Aarhus C": the chosen towns, by name. */
export function townLabel(zips: number[]): string {
  const names = Array.from(new Set(zips.map((z) => ZIP_NAME[z] ?? String(z))));
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} og ${names.length - 3} andre`;
}

/** Is this listing inside the agent's area? Kommune first, then the chosen towns. */
export function inArea(c: Pick<Criteria, "municipalities" | "zips">, zip: number, municipality?: string | null): boolean {
  if (!c.municipalities.length) return true;
  const k = kommuneOf(zip, municipality);
  if (!k || !c.municipalities.includes(k)) return false;
  return !(c.zips ?? []).length || c.zips.includes(Number(zip));
}

export function cleanSchedule(raw: unknown): Schedule {
  const r = (raw ?? {}) as Record<string, unknown>;
  const freq: Freq = r.freq === "hourly" || r.freq === "every3" || r.freq === "weekdays" || r.freq === "weekly" ? r.freq : "daily";
  const hour = Number.isInteger(r.hour) && (r.hour as number) >= 5 && (r.hour as number) <= 22 ? (r.hour as number) : 7;
  const weekday = Number.isInteger(r.weekday) && (r.weekday as number) >= 0 && (r.weekday as number) <= 6 ? (r.weekday as number) : 1;
  return { freq, hour, weekday };
}

/**
 * Drops what earlier versions kept but the agent no longer stands for: the
 * first scan of listings already on the market, and listings outside the area.
 */
export function tidyAgent(a: Agent): Agent {
  const criteria = { ...EMPTY_CRITERIA, ...a.criteria, zips: a.criteria.zips ?? [] };
  return { ...a, criteria, hits: a.hits.filter((h) => h.fresh !== false && inArea(criteria, h.zip, null)) };
}

export const strategyOf = (a: Pick<Agent, "strategy" | "criteria">): Strategy => a.strategy ?? (a.criteria.market === "investering" ? "erhverv" : "udlejning");
export const cleanStrategy = (v: unknown): Strategy | undefined => (["udlejning", "familie", "flip", "erhverv"].includes(v as string) ? (v as Strategy) : undefined);
