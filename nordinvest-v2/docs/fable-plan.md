# Fable-planen for NordInvest

Fable er den dyreste model (ca. 2× Opus 5.5 pr. token, og den tænker længe). Derfor gælder tre regler:

1. **Fable bygger, den kører ikke i produktionen.** Fable bruges i udviklingen til det svære: at designe, måle og tune. Den færdige funktion kører på Opus 5.5 / Sonnet 5.5 / Haiku 5.5 eller som ren kode. Så koster en bruger aldrig Fable-tokens.
2. **Én opgave pr. Fable-session, med hele briefen fra start.** Hver brief herunder kan stå alene. Fable skal ikke lede efter kontekst, og den skal ikke lave UI, tekst eller deploy. Det klarer Opus bagefter, billigt.
3. **Kun opgaver, hvor svaret kan måles.** Fable bruges, hvor der er et facit: solgte boliger, kendte plantegninger og rigtige dokumenter. Uden et facit kan man ikke se, om de dyre tokens gav noget.

## Hvad findes allerede (de 6 AI-forslag holdt op mod koden)

| Forslag | Status i dag | Beslutning |
|---|---|---|
| 1 Værdiansættelse, der rammer | Motor findes (`lib/brrrr/valuation.ts`, handler + DST-indeks), men den er **aldrig testet mod faktiske salgspriser** | **Fable F1** (vigtigst: alt andet bygger på det) |
| 2 Due diligence-agent | Findes (`/api/mappe/dokument`: referater, regnskab, vedtagne arbejder med beløb). Mangler: samlet overblik på tværs af dokumenterne og "din andel" efter fordelingstal | **Fable F3** (forbedring, ikke nybygning) |
| 3 Lokalplan-læser | Kortet findes (`/app/kort`: plan → matrikler). Plan-PDF'ens indhold læses ikke | **Fable F4** |
| 4 Plantegning fra billede | Findes, men læses af OpenAI gpt-4.1 og er ikke målt | **Fable F2** |
| 5 Bankoplæg (PDF) | Findes (bankrapport-PDF) | Ingen Fable. Kun små rettelser |
| 6 Forhandlingshjælper | Ny, men alle data findes (tilstandsrapport, sammenlignelige handler, liggetid, maks-pris i konklusionen) | **Opus** (ingen Fable nødvendig) |

## Rækkefølge

**Fase 0 (Opus, nu): få Claude til at virke i produktionen.** Live svarer ingen Claude-model (`/api/ai-status` falder igennem til OpenAI). Så er Analytikeren, dokumentlæsningen og tilstandsrapporten også ramt. Vi finder fejlen og retter den, før der bygges mere med AI.

**F1 (Fable): test og kalibrér værdiansættelsen mod solgte boliger.**
- Byg en backtest. Tag solgte boliger med kendt pris, værdisæt hver af dem kun ud fra de andre handler (leave-one-out og kun handler fra før salgsdatoen), og sammenlign med den faktiske pris.
- Mål: median fejl i %, andel inden for 10 %, og om 80 %-intervallet rammer 8 ud af 10. Alt opdelt på type, landsdel, alder og størrelse.
- Find, hvor modellen skyder forbi, og ret det. Kun ændringer, der kan forklares og som forbedrer tallene på et testsæt, den ikke har tunet på.
- Leverance: `scripts/backtest-valuation.ts`, en rapport (`docs/valuation-backtest.md`), rettelser i `valuation.ts` og tests.

**F2 (Fable): plantegningsaflæsning, der kan måles.**
- Byg et testsæt med 15–25 annoncers plantegninger og rigtige rum og mål (tegnet i hånden én gang).
- Mål aflæsningen (rum fundet, areal ±, placering). Tun prompten og flowet, og sammenlign gpt-4.1 med Opus 5.5.
- Den bedste kører i produktionen. Fable kører ikke i produktionen.

**F3 (Fable): due diligence på tværs af dokumenter.**
- Saml alle læste dokumenter i en sag til én liste over røde flag med beløb.
- Regn "jeres andel" ud fra fordelingstal (fx nyt tag i 2027 på 2,1 mio. kr ganget med fordelingstal = ca. 85.000 kr).
- Testes på 3–5 rigtige ejerforeningspakker.

**F4 (Fable designer, Sonnet 5.5 kører i batch): lokalplan-læser.**
- Fra plan-PDF: hvad må bygges, hvor, hvor højt, bebyggelsesprocent, anvendelse og status. Resultatet gemmes én gang pr. plan.
- Kører via Batch API (50 % billigere). Hver plan læses kun én gang.

**Opus (ingen Fable): forhandlingshjælper.**
- Et konkret bud og 3–5 argumenter ud fra K-skader, handler i området, liggetid og konklusionens maks-pris.

## Sådan køres en Fable-opgave

- I Claude Code: vælg Fable som model, og indsæt briefen fra `docs/fable/<opgave>.md`. Effort: high.
- Fable må ikke deploye og ikke lave UI. Den leverer kode, tests og en rapport. Opus kobler det på og deployer én gang.
