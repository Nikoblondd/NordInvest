/* The appraisal and the negotiation for a project, built from the same inputs wherever they are shown. */
import { appraise, type Appraisal } from "./appraisal";
import { negotiate, type Negotiation } from "./negotiate";
import type { Derived } from "./model";
import type { Project } from "./project";

export function appraisalFor(p: Project, d: Derived): Appraisal | null {
  return appraise({
    base: d.value?.asIs ?? null,
    nSales: p.valuation?.status === "ok" ? p.valuation.nUsed : null,
    confidence: p.valuation?.status === "ok" ? p.valuation.confidence : null,
    condition: p.condition,
    report: p.conditionReport,
    associationShare: p.papers?.summary?.shareTotals?.vedtaget ?? null,
    papersRead: (p.papers?.docs.length ?? 0) > 0,
    isFlat: p.listing.type === "lejlighed",
    planDrawn: (p.plan.before?.rooms.length ?? 0) > 0,
    own: p.appraisal?.own ?? null,
    ownNote: p.appraisal?.note ?? null,
    asking: p.listing.price,
  });
}

export function negotiationFor(p: Project, d: Derived, a: Appraisal | null = appraisalFor(p, d)): Negotiation | null {
  return negotiate({
    price: p.listing.price,
    // The market argument quotes what similar homes sold for; the target is the appraised value of this one.
    value: d.value?.asIs ?? null,
    nSales: p.valuation?.status === "ok" ? p.valuation.nUsed : null,
    maxPrice: d.verdict?.maxPrice ?? null,
    condition: p.conditionReport?.items ?? [],
    daysOnMarket: p.listing.daysOnMarket,
    priorSales: p.listing.priorSales ?? [],
    energyLabel: p.listing.energyLabel,
    associationShare: p.papers?.summary?.shareTotals?.vedtaget ?? null,
    appraised: a?.value.mid ?? null,
  });
}
