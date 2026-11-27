/*
 * POST /api/projekter: one link gives one project, however often "Opret projekt" is sent.
 * Storage, the member and the listing import are stand-ins; no network.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const docs = new Map<string, unknown>();
let imports = 0;
let failImport = false;
let failEnrich = false;

vi.mock("@/lib/app/store", () => ({
  readDoc: async (p: string) => (docs.has(p) ? structuredClone(docs.get(p)) : null),
  writeDoc: async (p: string, d: unknown) => { docs.set(p, structuredClone(d)); return true; },
  deleteDoc: async (p: string) => docs.delete(p),
  deleteBlob: async () => true,
}));
vi.mock("@/lib/brrrr/viewer", () => ({ viewer: async () => ({ id: "m1", name: "Test", member: true }) }));
vi.mock("@/lib/brrrr/listing", () => ({
  importListing: async (url: string) => {
    imports++;
    await new Promise((r) => setTimeout(r, 200));
    if (failImport) return { ok: false, error: "Linket gav ingen adresse." };
    return { ok: true, listing: { url, address: "Kyndbyvej 36, 3630 Jægerspris", zip: "3630", city: "Jægerspris", price: 1_000_000, area: 56, rooms: 3, yearBuilt: 1950, type: "hus", rawType: "villa", lat: 55.8, lon: 11.9, images: [], floorPlanImages: [], monthlyExpense: null, energyLabel: null, bfe: null, daysOnMarket: null, priorSales: [] } };
  },
}));
vi.mock("@/lib/brrrr/compute", () => ({ enrich: async (p: unknown) => { if (failEnrich) throw new Error("Boligsiden svarer ikke"); return p; } }));

const { POST } = await import("./route");
const post = (url: string) => POST(new NextRequest("http://x/api/projekter", { method: "POST", body: JSON.stringify({ url }) })).then((r) => r.json() as Promise<{ ok: boolean; id?: string; error?: string }>);
const projectIds = () => [...docs.keys()].filter((k) => /^projects\/[0-9a-f-]{36}$/.test(k));
const LINK = "https://www.edc.dk/alle-boliger/villa/3630-jaegerspris/kyndbyvej-36/36011358/";

describe("Opret projekt", () => {
  beforeEach(() => { docs.clear(); imports = 0; failImport = false; failEnrich = false; });

  it("a double click makes one project", async () => {
    const [a, b] = await Promise.all([post(LINK), post(LINK)]);
    expect(a.ok && b.ok).toBe(true);
    expect(a.id).toBe(b.id);
    expect(projectIds()).toHaveLength(1);
  });

  it("a retry or a reload after it was made gives the same project, without importing again", async () => {
    const a = await post(LINK);
    const b = await post(`${LINK}?utm_source=x#top`);
    expect(b.id).toBe(a.id);
    expect(projectIds()).toHaveLength(1);
    expect(imports).toBe(1);
  });

  it("a failed import leaves nothing behind, and the next try works", async () => {
    failImport = true;
    const a = await post(LINK);
    expect(a.ok).toBe(false);
    expect(projectIds()).toHaveLength(0);
    failImport = false;
    const b = await post(LINK);
    expect(b.ok).toBe(true);
    expect(projectIds()).toHaveLength(1);
  });

  it("when BBR or the valuation fails, the project is still made from the listing", async () => {
    failEnrich = true;
    const a = await post(LINK);
    expect(a.ok).toBe(true);
    expect(projectIds()).toHaveLength(1);
  });
});
