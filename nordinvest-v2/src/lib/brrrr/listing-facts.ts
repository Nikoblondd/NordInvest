/*
 * Server-only: everything useful on the broker's page, not just price and m².
 * Rent roll, operating costs, yield, areas and the individual leases. The labelled
 * numbers come from fixed rules (free). When the page is an investment property,
 * one small Haiku call reads the leases and the other key facts out of the text.
 */
import { aiJson } from "@/lib/ai-json";
import type { ListingFacts, Unit } from "./project";

type Fields = Record<string, unknown>;
const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);
const INVEST = /lejemål|lejeindtægt|udlejningsejendom|boligudlejning|rentabilitet|driftsudgift|lejefaktor|afkast/i;

const SYSTEM = `Du læser en dansk salgsopstilling og trækker fakta ud til en investeringsberegning.
Brug kun tal, der står i teksten. Gæt aldrig. Mangler et tal, så skriv null.
Svar med JSON:
{"units": [{"name": "kort navn, fx 'Lejlighed 1, st.' eller 'Værksted'", "kind": "bolig" | "erhverv", "area": m² eller null, "rentMonth": kr. pr. måned eller null}],
 "rentHousingYear": årlig leje fra boligerne eller null, "rentCommercialYear": årlig leje fra erhverv eller null,
 "highlights": ["højst 6 korte fakta, der betyder noget for en investor, fx 'Momsregistreret', 'Værkstedet er udlejet for 30.000 kr. om året', 'Tagetagen er udnyttet'"]}
Skriv på dansk. Ingen fyldord.`;

export async function listingFacts(fields: Fields, text: string | undefined, sourceLabel: string): Promise<ListingFacts | null> {
  const annualRent = n(fields.annualRent) ?? (n(fields.monthlyRent) ? Math.round(n(fields.monthlyRent)! * 12) : null);
  const facts: ListingFacts = {
    source: sourceLabel,
    annualRent,
    rentHousingYear: null,
    rentCommercialYear: null,
    operatingYear: n(fields.operatingYear),
    yieldPct: n(fields.yieldPct),
    housingArea: n(fields.housingArea),
    commercialArea: n(fields.commercialArea),
    lotArea: n(fields.lotArea),
    unitCount: n(fields.units),
    units: [],
    highlights: [],
  };
  const invest = !!annualRent || !!facts.operatingYear || (!!text && INVEST.test(text));
  if (text && invest) {
    const ai = await aiJson<{ units?: { name?: string; kind?: string; area?: number | null; rentMonth?: number | null }[]; rentHousingYear?: number | null; rentCommercialYear?: number | null; highlights?: string[] }>(
      SYSTEM, text.slice(0, 9000), { maxTokens: 700, models: ["claude-haiku-5-5"], timeoutMs: 20_000 },
    ).catch(() => null);
    const d = ai?.data;
    if (d) {
      facts.units = (d.units ?? []).filter((u) => u?.name).slice(0, 40).map((u, i): Unit => ({
        id: `u${i + 1}`, name: String(u.name).slice(0, 60), kind: u.kind === "erhverv" ? "erhverv" : "bolig",
        area: n(u.area), rentNow: n(u.rentMonth), rentAfter: null,
      }));
      facts.rentHousingYear = n(d.rentHousingYear);
      facts.rentCommercialYear = n(d.rentCommercialYear);
      facts.highlights = (d.highlights ?? []).map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, 140)).filter(Boolean).slice(0, 6);
      facts.annualRent ??= facts.rentHousingYear || facts.rentCommercialYear ? (facts.rentHousingYear ?? 0) + (facts.rentCommercialYear ?? 0) : null;
    }
  }
  const any = facts.annualRent || facts.operatingYear || facts.units.length || facts.commercialArea || facts.highlights.length;
  return any ? facts : null;
}

/** Monthly rent the facts support today: the units' own rents, else the stated annual rent. */
export function factsRent(f: ListingFacts | null | undefined): number | null {
  if (!f) return null;
  const sum = f.units.reduce((s, u) => s + (u.rentNow ?? 0), 0);
  if (f.annualRent) return Math.round(f.annualRent / 12);
  return sum > 0 ? Math.round(sum) : null;
}
