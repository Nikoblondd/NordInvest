# F3: Due diligence på tværs af en sags dokumenter

## Baggrund
NordInvest (`/Users/nikoblond/Downloads/nordinvest-v2`) har en ejendomsmappe pr. sag. `POST /api/mappe/dokument` (`src/app/api/mappe/dokument/route.ts`) læser ét dokument ad gangen og finder fakta, risici med sidetal og citat, om udlejning er tilladt, og hvilke spørgsmål investoren bør stille. Dokumenterne kan være tilstandsrapport, elrapport, vedtægter, regnskab, budget, referater og vedligeholdelsesplan. Resultatet gemmes i `property_data.mappe`.

Der mangler et samlet billede af hele sagen.

## Opgave
1. **Samlet vurdering.** Saml alle læste dokumenter i en sag til én prioriteret liste over røde flag. Hvert flag har beløb, år, kilde (dokument + side) og hvor sikkert det er. Find også modsigelser mellem dokumenterne, fx når budgettet ikke har det beløb, som referatet har vedtaget.
2. **Jeres andel.** Find ejerlejlighedens fordelingstal i vedtægter, regnskab eller salgsopstilling, og regn investorens andel af vedtagne og planlagte arbejder og af foreningens gæld ud. Vis udregningen.
   - Eksempel: nyt tag 2027 på 2,1 mio. kr × 412/10.000 = ca. 86.500 kr.
   - Mangler fordelingstallet, så sig det, og regn ikke.
3. **Design.** Lav samlingen deterministisk i kode, hvor det kan lade sig gøre (beløb, andele, år). Brug kun en model til at matche og forklare.
   - Runtime-model: Claude Opus 5.5 (`claude-opus-5-5`), eller Sonnet 5.5, hvis kvaliteten holder.
   - Brug strukturerede outputs (`output_config.format`), ikke tvunget `tool_choice`, som giver 400 på 5.5-modellerne.
4. **Test** på 3–5 rigtige, offentlige ejerforeningspakker. Mange foreninger lægger referater og regnskaber online.
   - Skriv facit for de vigtigste flag, og mål hvor mange der findes.
   - Gem i `scripts/data/dd/`.
5. **Leverance**
   - `src/lib/mappe/summary.ts` med tests.
   - En ny route `src/app/api/mappe/samlet/route.ts`.
   - `docs/dd-eval.md`.
   - Ingen UI. Opus laver UI'et bagefter.

## Regler
- Commit ikke, deploy ikke, kør ikke next build/dev, og udskriv aldrig nøgler.
- Opfind aldrig tal. Hvert beløb skal have dokument og side.
- Afslut med et kort dansk resumé.

## Vigtigt lige nu
- **Anthropic-kontoen har ingen credits.** Claude-kald returnerer 400 "credit balance is too low". Byg derfor runtime-kaldet med samme mønster som `src/lib/ai-json.ts`: Claude først, OpenAI (`OPENAI_API_KEY`, gpt-4.1) som fallback. Kør evalueringen med den model, der faktisk svarer, og skriv i rapporten, hvilken det var. Claude-sammenligningen tages, når kontoen er fyldt op. Nøgler ligger i `.env.local`; læs dem kun ind i processen, og udskriv dem aldrig.
- **Andre agenter arbejder samtidig.** F1 ændrer `src/lib/brrrr/valuation.ts` og `sales.ts`. Rør kun de filer, din brief nævner, plus nye filer under dine egne mapper.
- Kør tests målrettet (`npx vitest run <dine filer>`) og `npx tsc --noEmit`. Typefejl i filer, der hører til andre agenter, ignoreres.
