/*
 * Mit område: one postcode seen the way a local investor knows it. Actual sales
 * (never asking prices) for level and direction, what is for sale now and how
 * long it has been there, the rent level, and local news. Pure summarising here;
 * the route fetches and caches.
 */
import type { Sale } from "./valuation";
import { median } from "./stats";

export type AreaSale = { address: string; date: string; price: number; area: number; ppm: number };
export type AreaStats = {
  sold: { n: number; ppm: number | null; ppmLow: number | null; ppmHigh: number | null; price: number | null; months: number; scope: "postnummer" | "naboer" };
  /** Change in the median kr/m² from the year before to the last 12 months, in %. Null when either year has under 6 sales. */
  trendPct: number | null;
  latest: AreaSale[];
  forSale: { n: number; ppm: number | null; days: number | null; over90Pct: number | null };
  /** How far asking prices are above the last 12 months of sold prices per m², in %. Null on thin data. */
  askGapPct: number | null;
  rentPpmMonth: number;
  /** Rent for a year over the sold price, per m² (gross, before any costs). */
  grossYieldPct: number | null;
};

const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : null; };
const monthsAgo = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / (30.44 * 86_400_000);

export function areaStats(zip: string, sales: Sale[], listings: { price: number; area: number; daysOnMarket: number | null }[], rentPpmMonth: number, now = new Date()): AreaStats {
  const raw = sales.filter((s) => s.price > 0 && s.area > 0);
  // A whole building sold as one "flat", or a family transfer at a token price, is not a price for a home here.
  const mid = raw.length ? median(raw.map((s) => s.price / s.area)) : 0;
  const ok = raw.filter((s) => { const x = s.price / s.area; return x <= mid * 2.5 && x >= mid / 2.5; });
  const own = ok.filter((s) => s.zip === zip && monthsAgo(s.date, now) <= 24);
  // A small postcode has too few sales of its own: then the neighbours within 6 km count too, and the page says so.
  const scope: AreaStats["sold"]["scope"] = own.length >= 8 ? "postnummer" : "naboer";
  const pool = (scope === "postnummer" ? own : ok.filter((s) => monthsAgo(s.date, now) <= 24));
  const ppm = pool.map((s) => s.price / s.area);
  const y1 = pool.filter((s) => monthsAgo(s.date, now) <= 12).map((s) => s.price / s.area);
  const y0 = pool.filter((s) => monthsAgo(s.date, now) > 12).map((s) => s.price / s.area);
  const soldPpm = ppm.length ? median(ppm) : null;
  const ls = listings.filter((l) => l.price > 0 && l.area > 0);
  const askPpm = ls.length ? median(ls.map((l) => l.price / l.area)) : null;
  const days = ls.map((l) => l.daysOnMarket).filter((d): d is number => d != null);
  return {
    sold: { n: pool.length, ppm: soldPpm, ppmLow: q(ppm, 0.25), ppmHigh: q(ppm, 0.75), price: pool.length ? median(pool.map((s) => s.price)) : null, months: 24, scope },
    trendPct: y1.length >= 6 && y0.length >= 6 ? (median(y1) / median(y0) - 1) * 100 : null,
    latest: [...pool].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10).map((s) => ({ address: s.address, date: s.date, price: s.price, area: s.area, ppm: s.price / s.area })),
    forSale: { n: ls.length, ppm: askPpm, days: days.length ? median(days) : null, over90Pct: days.length ? (days.filter((d) => d > 90).length / days.length) * 100 : null },
    // Against the last 12 months only: older sales would make sellers look greedier than they are in a rising market.
    askGapPct: askPpm && ls.length >= 5 && y1.length >= 6 ? (askPpm / median(y1) - 1) * 100 : null,
    rentPpmMonth,
    grossYieldPct: soldPpm ? ((rentPpmMonth * 12) / soldPpm) * 100 : null,
  };
}

export type NewsItem = { title: string; url: string; source: string | null; sourceUrl: string | null; date: string | null };

/** Items from a news RSS feed (Bing News, Google News). Titles only: nothing is rewritten. */
export function parseNews(xml: string, max = 8): NewsItem[] {
  const un = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).trim();
  const tag = (item: string, t: string) => { const m = item.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? un(m[1]) : null; };
  const out: NewsItem[] = [];
  for (const m of Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g))) {
    const title = tag(m[1], "title"), url = tag(m[1], "link");
    if (!title || !url || !/^https?:\/\//.test(url)) continue;
    const source = tag(m[1], "source") ?? tag(m[1], "News:Source"), d = tag(m[1], "pubDate");
    const sourceUrl = m[1].match(/<source[^>]*url="([^"]+)"/)?.[1] ?? null;
    const t = d ? new Date(d) : null;
    // Google News appends " - Source" to the title: the source has its own column.
    out.push({ title: source && title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title, url, source, sourceUrl, date: t && !Number.isNaN(t.getTime()) ? t.toISOString() : null });
    if (out.length >= max) break;
  }
  return out;
}
