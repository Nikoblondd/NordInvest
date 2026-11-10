/*
 * Which rent rules apply to a specific home, before any market rent is shown.
 * Danish private rent is largely regulated; the regime follows from the
 * building's age, how many homes it holds, and what it was used for.
 *
 * This is guidance from the main rules of lejeloven (LBK om leje, 2022-), not
 * legal advice. Every result says what it rests on and what to confirm.
 */

export type RentRegime = "fri" | "lejedes_vaerdi" | "omkostningsbestemt" | "ukendt";

export type RentFacts = {
  /** Year the building was taken into use (BBR opførelsesår). */
  yearBuilt?: number | null;
  /** Residential units in the whole property (BBR), not just this flat. */
  unitsInProperty?: number | null;
  kind: "ejerlejlighed" | "hus" | "raekkehus" | "andelsbolig" | "andet";
  /** Was the building used only for business on 31.12.1991 (converted later)? */
  formerCommercial?: boolean;
  /** Renovation counted as improvements (not maintenance), kr. */
  improvementCost?: number;
  area?: number;
};

export type RentRuling = {
  regime: RentRegime;
  title: string;
  /** May the rent be set from the market level? */
  marketAllowed: boolean;
  basis: string[];
  confirm: string[];
  /** For regulated homes: the rent band to plan with, kr/m²/år (estimate). */
  plannedPpmYear?: { low: number; high: number } | null;
  /** Improvement surcharge allowed on a regulated home, kr/md. */
  improvementSurcharge?: number;
};

/**
 * Indicative level for omkostningsbestemt leje in 2026, kr/m²/år. It varies a lot
 * with the property's own budget; the page labels it an estimate.
 */
export const COST_BASED_PPM: { low: number; high: number } = { low: 700, high: 1100 };

/** Improvement surcharge: yearly ~ 7 % of the improvement cost (interest + depreciation), an estimate. */
export const IMPROVEMENT_RATE = 0.07;

export function rentRules(f: RentFacts): RentRuling {
  const confirm: string[] = [];
  const basis: string[] = [];
  const y = f.yearBuilt ?? null;
  const units = f.unitsInProperty ?? null;

  if (f.kind === "andelsbolig") {
    return {
      regime: "ukendt", title: "Andelsbolig: kræver foreningens tilladelse", marketAllowed: false,
      basis: ["En andelsbolig må kun fremlejes med andelsboligforeningens samtykke og typisk kun midlertidigt."],
      confirm: ["Læs foreningens vedtægter om fremleje."],
    };
  }

  if (y != null && y > 1991) {
    basis.push(`Bygningen er opført i ${y}, efter 31.12.1991 (BBR).`);
    basis.push("Lejemål i ejendomme taget i brug efter 31.12.1991 har fri lejefastsættelse (lejeloven § 54).");
    confirm.push("At bygningen faktisk blev taget i brug efter 1991 (ibrugtagningsdato i BBR).");
    return { regime: "fri", title: "Fri leje", marketAllowed: true, basis, confirm };
  }
  if (f.formerCommercial) {
    basis.push("Bygningen blev udelukkende brugt til erhverv 31.12.1991 og er siden indrettet til bolig: fri leje (lejeloven § 54).");
    confirm.push("Dokumentation for erhvervsbrugen pr. 31.12.1991.");
    return { regime: "fri", title: "Fri leje", marketAllowed: true, basis, confirm };
  }

  if (y == null) {
    return {
      regime: "ukendt", title: "Lejereglerne kan ikke afgøres", marketAllowed: false,
      basis: ["Byggeåret mangler i BBR, og det afgør, om lejen er fri eller reguleret."],
      confirm: ["Find byggeår og antal boliger i ejendommen i BBR (bbr.dk).", "Indtil da regner værktøjet med reguleret leje."],
      plannedPpmYear: COST_BASED_PPM,
    };
  }

  basis.push(`Bygningen er fra ${y}, før 1992 (BBR). Lejen er derfor reguleret i de kommuner, hvor huslejereglerne gælder (langt de fleste).`);
  confirm.push("At kommunen er omfattet af reglerne om regulering (de fleste kommuner er).");

  if (units != null && units >= 7) {
    basis.push(`Ejendommen har ${units} boliger (BBR). Ejendomme med 7 eller flere boliger har omkostningsbestemt leje.`);
    const imp = f.improvementCost ?? 0;
    const surcharge = (imp * IMPROVEMENT_RATE) / 12;
    basis.push("Lejen fastsættes ud fra ejendommens driftsudgifter, ikke markedet. Forbedringer (ikke vedligehold) kan give et forbedringstillæg.");
    if (f.kind === "ejerlejlighed") confirm.push("For udlejede ejerlejligheder afhænger reglerne af, hvornår lejligheden blev udstykket og første gang udlejet. Få det bekræftet af en lejeadvokat.");
    confirm.push("Gennemgribende forbedring (§ 19, stk. 2-ordningen, nu lejeloven) kan give markedsleje (det lejedes værdi), men kræver store investeringer pr. m², og ved køb efter 1.7.2020 typisk 5 års ejertid først.");
    return {
      regime: "omkostningsbestemt", title: "Omkostningsbestemt leje", marketAllowed: false, basis, confirm,
      plannedPpmYear: COST_BASED_PPM, improvementSurcharge: Math.round(surcharge),
    };
  }

  if (units != null) basis.push(`Ejendommen har ${units} ${units === 1 ? "bolig" : "boliger"} (BBR): under 7, så lejen må højst svare til, hvad lignende lejemål i området koster.`);
  else confirm.push("Antal boliger i ejendommen mangler i BBR. Er der 7 eller flere, er lejen omkostningsbestemt.");
  basis.push("Lejeloven kalder det \"det lejedes værdi\": lejen må højst være, hvad lignende lejemål i området koster. Det er tæt på markedslejen for et enkelt hus eller en lille ejendom, men lejeren kan prøve lejen ved huslejenævnet.");
  confirm.push("Sammenlignelige lejemål skal kunne dokumenteres, hvis lejen bliver prøvet.");
  return {
    regime: "lejedes_vaerdi", title: "Leje som i området", marketAllowed: true, basis, confirm,
    plannedPpmYear: null,
  };
}
