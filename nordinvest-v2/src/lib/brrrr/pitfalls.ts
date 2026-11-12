/*
 * Fejltjek: the mistakes first-time investors make, checked against this
 * project. Pure and computed from the project and its derived numbers, so every
 * finding names the number it is about and the step where it is put right.
 * Nothing here is advice from a model.
 */
import type { Derived } from "./model";
import type { Project } from "./project";
import { appraisalFor } from "./deal";

export type PitfallStep = "vaerdi" | "plan" | "renovering" | "leje" | "papirer" | "brrrr";
export type Pitfall = {
  id: string;
  /** fejl: costs money as it stands. advarsel: likely too optimistic. mangler: not checked yet. ok: checked and fine. */
  status: "fejl" | "advarsel" | "mangler" | "ok";
  title: string;
  text: string;
  step: PitfallStep;
};

const kr = (n: number) => `${(Math.round(n / 1000) * 1000).toLocaleString("da-DK")} kr`;
const krMd = (n: number) => `${n < 0 ? "−" : ""}${(Math.round(Math.abs(n) / 100) * 100).toLocaleString("da-DK")} kr om måneden`;

export function pitfalls(p: Project, d: Derived): Pitfall[] {
  const out: Pitfall[] = [];
  const a = p.assumptions;
  const r = d.result;
  const flat = p.listing.type === "lejlighed";
  const year = p.bbr?.yearBuilt ?? p.listing.yearBuilt ?? null;
  const add = (x: Pitfall) => out.push(x);

  // 1. Paying more than this home is worth (the appraised value, at the price the member plans to pay).
  const ap = appraisalFor(p, d);
  const pay = a.offerPrice && a.offerPrice > 0 ? a.offerPrice : p.listing.price;
  const what = a.offerPrice && a.offerPrice > 0 ? "Jeres købspris" : "Udbudsprisen";
  if (!ap || !pay) add({ id: "pris", status: "mangler", step: "vaerdi", title: "Prisen er ikke holdt op mod boligens værdi", text: "Uden en vurdering fra handler i området ved I ikke, om prisen er rimelig." });
  else if (pay > ap.value.high) add({ id: "pris", status: "fejl", step: "vaerdi", title: "I betaler mere, end boligen er værd", text: `${what} er ${kr(pay - ap.value.mid)} over den vurderede værdi og over hele intervallet. Den fejl kan ikke renoveres væk.` });
  else if (pay > ap.value.mid * 1.03) add({ id: "pris", status: "advarsel", step: "vaerdi", title: "Prisen er over den vurderede værdi", text: `${what} er ${kr(pay - ap.value.mid)} over. Afkastet skabes i købsprisen, så forhandl.` });
  else add({ id: "pris", status: "ok", step: "vaerdi", title: "Prisen er på eller under den vurderede værdi", text: "Holdt op mod faktiske salg og boligens egne forhold." });

  // 2. Rent the law does not allow, or rent nobody has confirmed.
  const rent = d.rent;
  if (!rent.used) add({ id: "leje", status: "mangler", step: "leje", title: "Lejen mangler", text: "Uden leje kan cash flow ikke regnes." });
  else if (rent.after && a.rentOverride && a.rentOverride > rent.after.high * 1.02) add({
    id: "leje", status: "fejl", step: "leje",
    title: rent.ruling.marketAllowed ? "Lejen er sat over, hvad lignende lejemål koster" : "Lejen er sat over det, lejeloven tillader",
    text: `I regner med ${krMd(a.rentOverride)}, men ${rent.ruling.marketAllowed ? "markedet" : "reglerne"} giver højst ca. ${krMd(rent.after.high)}. ${rent.ruling.marketAllowed ? "" : "Lejeren kan få lejen sat ned og pengene tilbage."}`.trim(),
  });
  else if (rent.ruling.marketAllowed && !p.rentObservations.length && !a.rentOverride) add({ id: "leje", status: "advarsel", step: "leje", title: "Lejen er ikke bekræftet af rigtige lejeannoncer", text: "Den bygger på et gennemsnit for postnummeret. Find tre lignende lejemål og læg dem ind." });
  else add({ id: "leje", status: "ok", step: "leje", title: "Lejen holder sig inden for reglerne", text: rent.ruling.marketAllowed ? "Og den er holdt op mod lejeannoncer eller jeres eget tal." : "Regnet efter den regulerede leje." });

  // 3. No room for surprises.
  if (d.renovation > 0 && a.contingencyPct < 10) add({ id: "uforudset", status: "fejl", step: "brrrr", title: "For lidt sat af til uforudsete udgifter", text: `I har sat ${a.contingencyPct} % af. Renoveringer går sjældent under 10 % over budget${year && year < 1960 ? `, og huset er fra ${year}` : ""}.` });
  else if (d.renovation > 0 && a.contingencyPct < 15 && year != null && year < 1960) add({ id: "uforudset", status: "advarsel", step: "brrrr", title: "Lav buffer til en ældre bolig", text: `Boligen er fra ${year}. Gamle installationer og skjulte skader taler for 15 % uforudset, I har ${a.contingencyPct} %.` });
  else add({ id: "uforudset", status: "ok", step: "brrrr", title: "Der er sat penge af til det uforudsete", text: `${a.contingencyPct} % af renoveringen.` });

  // 4. The condition report.
  const rep = p.conditionReport;
  const dropped = (rep?.items ?? []).filter((i) => !i.included && (i.grade === "K2" || i.grade === "K3"));
  const unpriced = (rep?.items ?? []).filter((i) => i.included && i.cost <= 0 && (i.grade === "K2" || i.grade === "K3"));
  if (!rep) add({ id: "tilstand", status: flat ? "advarsel" : "mangler", step: "renovering", title: "Tilstandsrapporten er ikke læst ind", text: "Budgettet kender ikke skaderne. Skjulte K2- og K3-skader er den dyreste overraskelse for nye købere." });
  else if (dropped.length) add({ id: "tilstand", status: "fejl", step: "renovering", title: "Alvorlige skader er taget ud af budgettet", text: `${dropped.length} K2/K3-${dropped.length === 1 ? "skade er" : "skader er"} fravalgt. De skal betales, uanset om de står i budgettet.` });
  else if (unpriced.length) add({ id: "tilstand", status: "advarsel", step: "renovering", title: "Skader uden pris", text: `${unpriced.length} K2/K3-${unpriced.length === 1 ? "skade har" : "skader har"} ingen pris endnu. Få et tilbud fra en håndværker.` });
  else add({ id: "tilstand", status: "ok", step: "renovering", title: "Skaderne fra tilstandsrapporten er med i budgettet", text: "" });

  // 5. The owners' association (flats).
  if (flat) {
    const s = p.papers?.summary ?? null;
    if (!p.papers?.docs.length) add({ id: "papirer", status: "mangler", step: "papirer", title: "Foreningens papirer er ikke læst", text: "Vedtagne arbejder og gæld i ejerforeningen bliver jeres regning. Læg referat, regnskab og vedtægter ind." });
    else if (s?.rental.some((x) => x.allowed === "nej")) add({ id: "papirer", status: "fejl", step: "papirer", title: "Papirerne siger, at boligen ikke må lejes ud", text: "Tjek vedtægterne, før I går videre." });
    else if (s && s.flags.some((f) => f.level === "hoej")) add({ id: "papirer", status: "advarsel", step: "papirer", title: "Alvorlige forhold i foreningens papirer", text: `${s.flags.filter((f) => f.level === "hoej").length === 1 ? "Ét forhold er markeret som alvorligt" : `${s.flags.filter((f) => f.level === "hoej").length} forhold er markeret som alvorlige`}${s.shareTotals?.total ? `, og jeres andel af regningerne er ca. ${kr(s.shareTotals.total)}` : ""}.` });
    else add({ id: "papirer", status: "ok", step: "papirer", title: "Foreningens papirer er læst", text: "" });
  }

  // 6. Running costs set too low.
  const ownerCost = p.listing.monthlyExpense ?? 0;
  if (ownerCost > 0 && d.monthlyCosts < ownerCost) add({ id: "drift", status: "fejl", step: "brrrr", title: "De faste udgifter er lavere end annoncens ejerudgift", text: `I regner med ${krMd(d.monthlyCosts)}, men ejerudgiften alene er ${krMd(ownerCost)}. Vedligehold og forsikring kommer oveni.` });
  else if (!a.costs.some((c) => /vedligehold/i.test(c.label) && c.amount > 0)) add({ id: "drift", status: "advarsel", step: "brrrr", title: "Der er ikke sat penge af til vedligehold", text: "Regn med ca. 100 kr/m² om året, også i en nyrenoveret bolig." });
  else add({ id: "drift", status: "ok", step: "brrrr", title: "Faste udgifter og vedligehold er med", text: "" });

  // 7. A home that is always let.
  if (a.vacancyPct < 3) add({ id: "tomgang", status: "advarsel", step: "brrrr", title: "Der er næsten ikke regnet med tomgang", text: `${a.vacancyPct} % svarer til ${Math.round(a.vacancyPct * 3.65)} dage om året. Et lejerskifte tager typisk 2–4 uger.` });
  else add({ id: "tomgang", status: "ok", step: "brrrr", title: "Der er regnet med tomgang", text: `${a.vacancyPct} %.` });

  if (r) {
    // 8–10. Money: own cash, monthly result, and the rate.
    if (!r.equityOk) add({ id: "egenkapital", status: "fejl", step: "brrrr", title: "Egenkapitalen rækker ikke", text: `I skal have ${kr(Math.max(r.peakCash, r.cashLeft))} i boligen på én gang, og I har ${kr(a.equity)}.` });
    else add({ id: "egenkapital", status: "ok", step: "brrrr", title: "Egenkapitalen rækker", text: "" });
    if (r.monthly.cashflowExPrincipal < 0) add({ id: "cashflow", status: "fejl", step: "brrrr", title: "Boligen koster penge hver måned", text: `${krMd(r.monthly.cashflowExPrincipal)} før afdrag. En investering, der skal reddes af prisstigninger, er et væddemål.` });
    else add({ id: "cashflow", status: "ok", step: "brrrr", title: "Lejen dækker udgifter og renter", text: "" });
    if (r.stress.cashflow < -1000) add({ id: "rente", status: "fejl", step: "brrrr", title: "Boligen tåler ikke en rentestigning", text: `Stiger renten 2 procentpoint, er resultatet ${krMd(r.stress.cashflow)}.` });
    else add({ id: "rente", status: "ok", step: "brrrr", title: "Boligen tåler 2 procentpoint højere rente", text: "" });
    // 11. The bank's valuation.
    if (a.arvCase === "mid") add({ id: "vurdering", status: "advarsel", step: "brrrr", title: "Omlægningen bygger på midten af værdien", text: "Banken vurderer selv, og oftest forsigtigt. Regn med den lave ende, så planen også holder dér." });
    else add({ id: "vurdering", status: "ok", step: "brrrr", title: "Omlægningen er regnet på en forsigtig værdi", text: "" });
  }

  // 12. A renovation too cheap for the condition.
  const area = d.areaAfter ?? d.area;
  if (area && (p.condition === "renoveringskraevende" || p.condition === "slidt") && d.renovation / area < (p.condition === "slidt" ? 1500 : 4000)) add({
    id: "budget", status: "advarsel", step: "renovering", title: "Renoveringsbudgettet er lavt for boligens stand",
    text: `${kr(d.renovation)} er ${Math.round(d.renovation / area).toLocaleString("da-DK")} kr/m². En bolig, der ${p.condition === "slidt" ? "er slidt" : "trænger til alt"}, koster typisk mere.`,
  });

  // 13. No plan drawn: the numbers rest on a guess of the layout.
  if (!p.plan.before?.rooms.length) add({ id: "plan", status: "mangler", step: "plan", title: "Plantegningen er ikke tegnet", text: "Renovering og værdi regnes pr. rum. Uden planen er tallene et gæt." });

  const order = { fejl: 0, advarsel: 1, mangler: 2, ok: 3 } as const;
  return out.sort((x, y) => order[x.status] - order[y.status]);
}

export function pitfallScore(list: Pitfall[]) {
  const n = (s: Pitfall["status"]) => list.filter((x) => x.status === s).length;
  return { fejl: n("fejl"), advarsel: n("advarsel"), mangler: n("mangler"), ok: n("ok"), total: list.length };
}
