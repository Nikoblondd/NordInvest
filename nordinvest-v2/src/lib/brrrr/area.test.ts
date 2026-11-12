import { describe, expect, it } from "vitest";
import { areaStats, parseNews } from "./area";
import type { Sale } from "./valuation";

const now = new Date("2026-11-12");
const sale = (i: number, monthsBack: number, ppm: number, zip = "8000"): Sale => {
  const d = new Date(now); d.setMonth(d.getMonth() - monthsBack);
  return { id: `s${i}`, source: "boligsiden", address: `Vej ${i}`, zip, date: d.toISOString().slice(0, 10), price: ppm * 70, area: 70, areaSource: "handel", type: "lejlighed" };
};

describe("areaStats", () => {
  it("uses the postcode's own sales, measures the direction and the gap to asking prices", () => {
    const sales = [...Array.from({ length: 8 }, (_, i) => sale(i, 3 + i, 44_000)), ...Array.from({ length: 8 }, (_, i) => sale(20 + i, 14 + i, 40_000)), sale(99, 40, 10_000), sale(98, 4, 880_000)];
    const s = areaStats("8000", sales, Array.from({ length: 6 }, (_, i) => ({ price: 46_200 * 70, area: 70, daysOnMarket: 30 + i * 30 })), 150, now);
    expect(s.sold.scope).toBe("postnummer");
    expect(s.sold.n).toBe(16);
    expect(Math.round(s.trendPct!)).toBe(10);
    expect(s.forSale.n).toBe(6);
    expect(Math.round(s.askGapPct!)).toBe(5);
    expect(s.latest[0].address).toBe("Vej 0");
    expect(s.grossYieldPct).toBeGreaterThan(4);
  });
  it("widens to the neighbours when the postcode is thin, and gives no trend on few sales", () => {
    const s = areaStats("8000", [sale(1, 2, 30_000), sale(2, 5, 30_000, "8200"), sale(3, 6, 32_000, "8200")], [], 120, now);
    expect(s.sold.scope).toBe("naboer");
    expect(s.sold.n).toBe(3);
    expect(s.trendPct).toBeNull();
    expect(s.askGapPct).toBeNull();
  });
});

describe("parseNews", () => {
  it("reads items and strips the source from the title", () => {
    const xml = `<rss><channel><item><title>Ny bydel på havnen - Lokalavisen</title><link>https://example.dk/a</link><pubDate>Tue, 10 Nov 2026 08:00:00 GMT</pubDate><source url="https://x">Lokalavisen</source></item><item><title>Uden link</title></item></channel></rss>`;
    const n = parseNews(xml);
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ title: "Ny bydel på havnen", source: "Lokalavisen", url: "https://example.dk/a" });
  });
});
