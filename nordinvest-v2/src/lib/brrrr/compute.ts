/* Server-only: fills a project with register data, the valuation and the rent level. */
import { rentPerM2, effectiveRentArea } from "@/lib/rent-estimate";
import { bbrFor } from "./listing";
import { centroid, priceIndexFor, salesNear } from "./sales";
import { valueFromSales } from "./valuation";
import type { Project } from "./project";

export async function enrich(p: Project, parts: { bbr?: boolean; valuation?: boolean } = { bbr: true, valuation: true }): Promise<Project> {
  const L = p.listing;
  let bbr = p.bbr;
  if (parts.bbr) bbr = (await bbrFor(L.address, L.zip).catch(() => null)) ?? bbr;
  const area = (L.type === "lejlighed" ? L.area : bbr?.area ?? L.area) ?? null;
  const yearBuilt = bbr?.yearBuilt ?? L.yearBuilt;
  let valuation = p.valuation;
  if (parts.valuation && area && L.zip) {
    const [{ sales, zips, sources }, index] = await Promise.all([salesNear(L.zip, L.type, area), priceIndexFor(L.zip, L.type)]);
    const v = valueFromSales({ area, type: L.type, zip: L.zip, lat: L.lat, lon: L.lon, yearBuilt, address: L.address.split(",").map((x) => x.trim()).filter((x) => !/\b\d{4}\b/.test(x)).join(", "), priorSales: L.priorSales }, sales, index, new Date(), centroid);
    // Boligsiden addresses on the comps have no city; the home itself is matched on street + number + floor.
    valuation = { ...v, fetchedAt: new Date().toISOString(), sources, zips };
  }
  const zipN = Number(L.zip) || 0;
  const ppmMonth = zipN ? rentPerM2(zipN) : null;
  const suggested = area && ppmMonth ? Math.round((effectiveRentArea(area) * ppmMonth) / 100) * 100 : null;
  // Running costs while renting, itemised from the listing and BBR. Every line names its source.
  const costs = p.assumptions.costs.length ? p.assumptions.costs : [
    ...(L.monthlyExpense ? [{ label: "Ejerudgift (fra salgsopstillingen)", amount: L.monthlyExpense, source: "Salgsopstilling" }] : bbr?.landTaxYear ? [{ label: "Grundskyld", amount: Math.round(bbr.landTaxYear / 12), source: "Kommunens promille × offentlig vurdering" }] : []),
    { label: "Vedligehold", amount: Math.round(((area ?? 70) * 100) / 12), source: "Antagelse: 100 kr/m² om året" },
    { label: "Udlejerforsikring og administration", amount: 350, source: "Antagelse" },
  ];
  return {
    ...p,
    bbr,
    valuation,
    rent: { suggested, ppmMonth, source: "NordInvests gennemsnit for postnummeret (2026), ikke konkrete lejemål. Tilføj jeres egne lejeannoncer nedenfor.", ruling: p.rent?.ruling ?? null },
    assumptions: { ...p.assumptions, costs },
  };
}
