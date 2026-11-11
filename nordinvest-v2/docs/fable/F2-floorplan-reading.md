# F2: Plantegning fra billede, målt og tunet

## Baggrund
NordInvest (`/Users/nikoblond/Downloads/nordinvest-v2`, Next.js 14, TypeScript, vitest) lader investoren tegne boligens plantegning som rum af rektangler i meter. Model og hjælpere ligger i `src/lib/brrrr/floorplan.ts`, tegneværktøjet i `src/components/brrrr/PlanCanvas.tsx`. Planen skal ligne virkeligheden, fordi renovering, værdi og arkitektens råd regnes ud fra den.

`POST /api/projekter/[id]/plantegning` (`src/app/api/projekter/[id]/plantegning/route.ts`) aflæser annoncens plantegning med en vision-model og returnerer et udkast. I dag bruges OpenAI gpt-4.1. Den er aldrig blevet målt.

## Opgave
1. **Testsæt.** Saml 15–25 plantegningsbilleder fra offentlige danske boligannoncer: blandet lejligheder, huse, rækkehuse, gamle og nye, gode og dårlige billeder.
   - For hver plan skrives facit som `Plan` (rum, type, rektangler i meter) ud fra målene på tegningen.
   - Gem billed-URL'er og facit i `scripts/data/floorplans/*.json`. Billederne selv må kun ligge i den lokale cache.
2. **Målemetode** (`scripts/eval-floorplan.ts`):
   - rum fundet (precision og recall på rumtype)
   - areal pr. rum (±%)
   - samlet areal i forhold til annoncens m²
   - placering (overlap og naboskab rigtigt)
   - én samlet score
3. **Tuning.** Forbedr prompt, skema og efterbehandling (`snapLines`, `resolveOverlaps`, skalering mod kendt m²). Sammenlign gpt-4.1 med Claude Opus 5.5 (`claude-opus-5-5`, adaptiv tænkning, effort medium) på samme sæt.
   - Brug et tune-sæt og et testsæt.
   - Rapportér pris pr. aflæsning for hver model.
4. **Leverance**
   - Den bedste opsætning i route-filen, med fallback til den anden udbyder, hvis den første fejler.
   - `docs/floorplan-eval.md` med tal før og efter.
   - Kørsel af `npx vitest run` og `npx tsc --noEmit`.

## Regler
- Fable bruges kun til at bygge og tune. Produktionen skal køre på gpt-4.1 eller Opus 5.5.
- Commit ikke, deploy ikke, kør ikke next build/dev, og rør ikke UI.
- Udskriv aldrig nøgler. Kald kun de betalte modeller fra eval-scriptet, og hold det under ca. 200 aflæsninger i alt.
- Afslut med et kort dansk resumé.

## Vigtigt lige nu
- **Anthropic-kontoen har ingen credits.** Claude-kald returnerer 400 "credit balance is too low". Byg derfor runtime-kaldet med samme mønster som `src/lib/ai-json.ts`: Claude først, OpenAI (`OPENAI_API_KEY`, gpt-4.1) som fallback. Kør evalueringen med den model, der faktisk svarer, og skriv i rapporten, hvilken det var. Claude-sammenligningen tages, når kontoen er fyldt op. Nøgler ligger i `.env.local`; læs dem kun ind i processen, og udskriv dem aldrig.
- **Andre agenter arbejder samtidig.** F1 ændrer `src/lib/brrrr/valuation.ts` og `sales.ts`. Rør kun de filer, din brief nævner, plus nye filer under dine egne mapper.
- Kør tests målrettet (`npx vitest run <dine filer>`) og `npx tsc --noEmit`. Typefejl i filer, der hører til andre agenter, ignoreres.
