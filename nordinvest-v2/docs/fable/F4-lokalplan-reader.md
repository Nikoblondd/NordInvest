# F4: Lokalplan-læser til kortet over kommende byggeri

## Baggrund
NordInvest (`/Users/nikoblond/Downloads/nordinvest-v2`) har `/app/kort`. Brugeren vælger en lokalplan (forslag eller vedtaget) fra Plandata og ser præcis, hvilke matrikler den dækker (`src/app/api/kort/*`, `src/lib/future-burdens.ts`). Selve plan-PDF'en læses ikke.

## Opgave
1. **Skema.** Design et skema for det, en investor skal vide fra en lokalplan:
   - anvendelse (bolig, erhverv, blandet)
   - antal boliger
   - bebyggelsesprocent
   - maks. højde og etager
   - byggefelter og delområder
   - parkering
   - bevaringsværdige bygninger
   - status og datoer (forslag, høringsfrist, vedtaget)
   - forbud og krav, der koster penge
   
   Hvert felt har paragraf og side.
2. **Udtræk.** Byg udtræk fra plan-PDF'en (URL fra Plandata). Teksten hentes én gang, og PDF'en sendes som document-blok.
   - Runtime-model: Claude Sonnet 5.5 (`claude-sonnet-5-5`) via Message Batches API (50 % billigere), med strukturerede outputs.
   - Resultatet gemmes én gang pr. plan-id (cachen findes i `src/lib/app/store.ts`: `readCache`/`writeCache`).
   - En plan læses aldrig to gange.
3. **Test** på 15 rigtige lokalplaner fra forskellige kommuner. Skriv facit for nøglefelterne, og mål træfsikkerheden. Gem i `scripts/data/lokalplaner/`.
4. **Leverance**
   - `src/lib/lokalplan/extract.ts` med tests.
   - Batch-scriptet `scripts/lokalplan-batch.ts`.
   - En route, der returnerer det gemte udtræk for en plan.
   - `docs/lokalplan-eval.md` med træfsikkerhed og pris pr. plan.
   - Ingen UI.

## Regler
- Commit ikke, deploy ikke, kør ikke next build/dev, og udskriv aldrig nøgler.
- Tænk på Vercel- og Supabase-belastningen. Ingen nye crons. Batch-scriptet køres manuelt eller af den lokale agent.
- Afslut med et kort dansk resumé.

## Vigtigt lige nu
- **Anthropic-kontoen har ingen credits.** Claude-kald returnerer 400 "credit balance is too low". Byg derfor runtime-kaldet med samme mønster som `src/lib/ai-json.ts`: Claude først, OpenAI (`OPENAI_API_KEY`, gpt-4.1) som fallback. Kør evalueringen med den model, der faktisk svarer, og skriv i rapporten, hvilken det var. Claude-sammenligningen tages, når kontoen er fyldt op. Nøgler ligger i `.env.local`; læs dem kun ind i processen, og udskriv dem aldrig.
- **Andre agenter arbejder samtidig.** F1 ændrer `src/lib/brrrr/valuation.ts` og `sales.ts`. Rør kun de filer, din brief nævner, plus nye filer under dine egne mapper.
- Kør tests målrettet (`npx vitest run <dine filer>`) og `npx tsc --noEmit`. Typefejl i filer, der hører til andre agenter, ignoreres.
