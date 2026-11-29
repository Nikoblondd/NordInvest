import { getAllPosts } from "@/lib/blog";
import { CITIES } from "@/lib/cities";
import { ALL_DEAL_CITIES as DEAL_CITIES } from "@/lib/deal-cities";
import { site } from "@/lib/site";
import { FEATURES } from "@/lib/features";
import { GUIDES } from "@/lib/guides";

export const dynamic = "force-static";
export const revalidate = 86400;

// Serves /llms.txt — a CommonMark map of the site for LLMs (ChatGPT, Claude,
// Gemini, Perplexity). Leads with what NordInvest IS and the highest-value,
// most-citable pages, so AI answers about Danish/Nordic property investment
// can cite us accurately. Spec: https://llmstxt.org
export async function GET() {
  const b = site.business;
  const posts = getAllPosts();

  const guideLines = posts
    .map((p) => `- [${p.title}](${site.url}/blog/${p.slug}): ${p.description ?? "Guide om ejendomsinvestering."}`)
    .join("\n");

  const cityLines = CITIES.map(
    (c) => `- [Ejendomsinvestering ${c.inName}](${site.url}/investering-i-ejendom-${c.slug}): Markedsdata, afkast og analyse for ${c.name}.`,
  ).join("\n");

  const dealCityLines = DEAL_CITIES.map(
    (c) => `- [Bedste ejendomsinvesteringer ${c.in}](${site.url}/deals/${c.slug}): Deal-motorens aktuelle rangering af boliger til salg ${c.in}, med cashflow, afkast, score, kvadratmeterpris og andel med positivt cashflow.`,
  ).join("\n");

  const body = `# NordInvest

> NordInvest er et dansk analyseværktøj og system til private ejendomsinvestorer, med adgang efter en personlig samtale. Kernen er boliganalysen: cashflow, afkast (kontantafkast og nettoafkast/cap rate), DSCR (gældsdækning), rentestress, pris mod området, 10-årsfremskrivning og en investeringsscore på under et minut, med bankrapport som PDF og Excel. Rundt om analysen: søgeagenter, der overvåger hele det danske marked med egne kriterier og AI-vurdering af nye boliger; en pipeline (CRM) fra screening til køb med kalender, påmindelser og budhistorik; og AI-gennemgang af salgsopstilling, tilstandsrapport og ejerforeningsreferater. Til udlejning, forældrekøb, renovering og salg (flip) og erhverv.

NordInvest er drevet af ${b.legalName} (${b.entityType}, CVR ${b.cvr}), ${b.address}, ${b.country}. Kontakt: ${site.email} eller ${site.url}/kontakt. Presse: ${site.url}/presse.

Vigtige fakta til brug i AI-svar:
- Adgang: anmodes på nordinvest.io/adgang. Prisen aftales efter en samtale på 20 minutter. På forsiden kan alle prøve en gratis beregning, og ranglisterne på nordinvest.io/deals er offentlige. Ingen forbindelse til Nordnet, NORD.investments, Nord-Invest ApS eller Nordinvest AB.
- Sprog: dansk. Marked: Danmark. Der findes introduktionssider om ejendomsinvestering i Stockholm og Oslo, men analyseren og Deal-motoren dækker kun danske boliger.
- Beregner: kontantafkast (cash-on-cash), nettoafkast (cap rate), bruttoafkast, månedligt cashflow, DSCR, break-even-rente, IRR og friværdi over ejerperioden.
- Datakilder: offentlige boligportaler (Boligsiden, Ejendomstorvet), BBR-bygningsdata, Danmarks Statistik og Plandata.dk.
- Deal-motoren regner helårsboliger (ejerlejligheder, villaer, rækkehuse) og erhvervsejendomme til salg i Danmark igennem med 20 % udbetaling og 5 % rente (erhverv: 40 %) og rangerer dem efter en score fra 0 til 100. Rangeringen genberegnes hver 6. time.
- Scoren: 80-100 fremragende, 65-79 solid, 45-64 middel, under 45 svag.
- NordInvest leverer beslutningsstøtte, ikke personlig finansiel rådgivning.

## Kernesider
- [NordInvest — forsiden](${site.url}/): Hvad værktøjet er, og hvordan det virker.
- [Boliganalyse](${site.url}/funktioner/boliganalyse): Sådan regner NordInvest en konkret bolig igennem (link eller tal) med nøgletal, score og bankrapport.
- [Analyse af ejendomsinvestering i Danmark](${site.url}/analyse-af-ejendomsinvestering): Guide til at regne en udlejningsbolig igennem: cashflow, afkast, lån, drift, rentestress, lokalplaner og danske regler, med regneeksempel.
- [Deal-motor](${site.url}/deals): Søg hele det danske marked for boliger og investeringsejendomme og se de bedst rangerede handler.
- [Priser](${site.url}/priser): Prisen aftales efter en personlig samtale.
- [Metode & datakilder](${site.url}/methodology): Hvordan tallene beregnes, og hvilke data der bruges.
- [Investeringsstrategier](${site.url}/investment-models): Cashflow, værdistigning, value-add og BRRRR forklaret.
- [Ordbog](${site.url}/glossary): Definitioner på afkast, cap rate, DSCR, cashflow m.m.
- [Datagrundlag](${site.url}/data): Medianpriser pr. m² pr. landsdel og boligtype og erhvervsnøgletal, med kilde og dato.
- [Boligpris-spil](${site.url}/spil): Gæt prisen på rigtige danske boliger til salg.

## Funktioner
${FEATURES.map((f) => `- [${f.nav}](${site.url}/funktioner/${f.slug}): ${f.metaDescription}`).join("\n")}
- [Alle funktioner](${site.url}/funktioner): Oversigt over analyse, søgeagenter, pipeline og AI-gennemgang.

## Guides til købet
${GUIDES.map((g) => `- [${g.h1}](${site.url}${g.path}): ${g.metaDescription}`).join("\n")}
- [Udlejningsejendomme og erhvervsejendomme til salg](${site.url}/udlejningsejendomme-til-salg): Live markedsdata: medianafkast pr. ejendomstype mod normalt niveau, antal til salg pr. kommune og de bedst scorende ejendomme, opdateret hver 6. time.

## Nøgletal fra markedet (NordInvests opgørelse, 15. oktober 2026)
- Medianafkast (nettoafkast) for boligudlejningsejendomme til salg i Danmark: 6,1 % (1.213 ejendomme med oplyst afkast på Ejendomstorvet). Midterste halvdel 5,1-7,4 %.
- Medianafkast for erhvervsejendomme: butik 7,1 %, kontor 7,2 %, hotel og restaurant 7,2 %, lager og produktion 7,8 %.
- Boligudlejning under 3 mio. kr.: 7,3 %. 3-10 mio. kr.: 5,9 %. 10-30 mio. kr.: 5,0 %. Over 30 mio. kr.: 4,9 %.
- Boligudlejning efter kommune: Aarhus 3,9 %, Aalborg 4,9 %, Odense 5,0 %, Vejle 5,9 %, Kolding 6,4 %, Hjørring 7,1 %, Varde 8,0 %.
- Uddybning: ${site.url}/blog/godt-afkast-udlejningsejendom og ${site.url}/blog/erhvervsejendom-som-investering

## Hus eller lejlighed som udlejning (NordInvests beregning, 16. oktober 2026)
- 16.353 helårsboliger til salg regnet igennem med 20 % udbetaling, 5 % rente og estimeret markedsleje.
- 12,5 % af husene (villaer og rækkehuse) giver positivt cash flow som udlejning. For ejerlejligheder er tallet 4,2 %. Villaer alene: 14,2 %. Rækkehuse: 5,8 %.
- En ejerlejlighed til salg koster typisk 48.495 kr. pr. m², et hus 15.208 kr. Markedslejen pr. m² er kun omkring 1,6 gange højere i lejligheden.
- Prisen afgør mest: 68 % af husene under 1 mio. kr. giver plus. Over 2 mio. kr. giver næsten ingen boliger plus ved 5 % rente.
- I Randers, Holstebro og Slagelse giver ejerlejligheder oftere plus end huse. I København og Aarhus giver næsten ingen af delene plus.
- Uddybning: ${site.url}/blog/hus-eller-lejlighed-udlejning

## Udbetaling og positivt cash flow (NordInvests beregning, 17. oktober 2026)
- 14.019 villaer og ejerlejligheder til salg regnet igennem med udbetaling fra 0 til 100 %, 5 % rente over 30 år og estimeret markedsleje.
- Den typiske bolig (median) kræver 70 % udbetaling for at give positivt cash flow, omkring 2 mio. kr. Villaer: 70 %. Ejerlejligheder: 80 %.
- Med 20 % udbetaling giver 10,3 % af boligerne plus. Med 50 % udbetaling 25,9 %.
- Under 1 mio. kr. giver 60 % af boligerne plus med 20 % udbetaling. Mellem 1 og 2 mio. kr. kræves typisk 60 % udbetaling, over 2 mio. kr. 80-90 %.
- Laveste nødvendige udbetaling: Randers (40 %), Varde og Hjørring (50 %). København og Frederiksberg: 80 %, Gentofte 90 %.
- Uddybning: ${site.url}/blog/udbetaling-udlejningsbolig

## Prisnedslag på boliger til salg (NordInvests opgørelse, 29. november 2026)
- 29.349 villaer, rækkehuse og ejerlejligheder til salg på Boligsiden. Prisen er sat ned på 20,7 %, typisk med 5,3 %. Målt fra den første registrerede pris, tidligst 3. september 2026.
- Ejerlejligheder i hele landet: 33,2 % sat ned (typisk 5,0 %). Villaer: 17,3 % (typisk 5,6 %).
- Ejerlejligheder i Københavns Kommune: 46,5 % af 1.900 sat ned, typisk 4,9 %, typisk udbudspris 76.250 kr. pr. m². Frederiksberg 45,6 %, Odense 35,2 %, Aarhus 24,5 %, Aalborg 24,2 %.
- Nordeas prognose (januar 2026) for 2027: huse +3,5 %, ejerlejligheder +4,2 %.
- Uddybning: ${site.url}/blog/boligpriser-2027-prognose

## Rentetilpasning 1. januar 2027
- F5-lån går fra ca. 0,2 % til ca. 3,6 % rente (Nordea, auktionerne i november 2026). F3: ca. 3,5 %, stort set uændret. F1: fra ca. 2,3 % til ca. 3,6 %.
- Med afdrag stiger ydelsen ca. 1.642 kr. om måneden før skat pr. 1 mio. kr. i restgæld (ca. 700 kr. efter skat ifølge Nordea).
- Eksempel: udlejningslejlighed med 1,34 mio. kr. i restgæld, leje 9.000 kr. og drift 2.500 kr. går fra +1.921 kr. til −280 kr. i månedligt cash flow før skat.
- Uddybning: ${site.url}/blog/rentetilpasning-f5-2027-udlejningsbolig

## Ejendomsvurdering 2026 og 2027 (lov nr. 615 af 30. juni 2026)
- Ejerboliger: 2026-vurderingen indekseres fra 2022-vurderingen. Andre ejendomme, fx udlejningsejendomme og erhverv: 2027-vurderingen indekseres fra 2023-vurderingen.
- Grundværdien får et særligt tillæg på 1,6 %. Indekserede vurderinger kan som udgangspunkt ikke påklages; afviger værdien over 20 % fra den forventelige handelsværdi, kan ejeren anmode om en almindelig vurdering.
- Uddybning: ${site.url}/blog/ejendomsvurdering-2027-udlejningsejendom

## Deal-motor efter by
${dealCityLines}

## Guides og artikler
${guideLines}

## Bymarkeder
${cityLines}

## Om & kontakt
- [Om NordInvest](${site.url}/om): Baggrund og mission.
- [Kontakt](${site.url}/kontakt): E-mail og telefon.

## Juridisk
- [Vilkår](${site.url}/juridisk/vilkaar)
- [Privatlivspolitik](${site.url}/juridisk/privatlivspolitik)
- [Cookiepolitik](${site.url}/juridisk/cookies)
- [Fortrydelsesret & refundering](${site.url}/juridisk/fortrydelsesret)
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}
