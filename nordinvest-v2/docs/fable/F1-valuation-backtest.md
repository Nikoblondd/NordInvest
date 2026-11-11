# F1: Test og kalibrér NordInvests værdiansættelse mod faktiske salgspriser

## Baggrund
NordInvest (Next.js 14, TypeScript, vitest) er et dansk analyseværktøj til private boliginvestorer. App-mappen er `/Users/nikoblond/Downloads/nordinvest-v2`. Markedsværdien regnes i `src/lib/brrrr/valuation.ts` (ren funktion: handler + prisindeks ind, værdi + 80 %-interval + sikkerhed ud). Handlerne hentes i `src/lib/brrrr/sales.ts`. Kilder: Boligsidens tinglyste handler på boliger til salg i området og EJF (tom indtil videre). Prisindekset kommer fra Danmarks Statistik (`src/lib/dst.ts`, EJ56). Eksisterende tests: `src/lib/brrrr/valuation.test.ts`.

En professionel investor har sagt: tallene skal være præcise og have kilder, og fremskrivninger er skrøbelige. Modellen er aldrig blevet målt mod rigtige salgspriser. Det er opgaven.

## Opgave
1. **Datasæt.** Byg et sæt af faktiske, tinglyste handler (gerne 300–1.000) fordelt over landsdele, typer (lejlighed, hus, rækkehus) og størrelser. Brug de samme kilder og funktioner som `sales.ts`.
   - Hent med almindelige, langsomme requests: høj user-agent-høflighed, pauser, en lokal cache på disk under `scripts/.cache/`, og ingen parallel hamring.
   - Gem datasættet som JSON under `scripts/data/` (gitignored, hvis stort).
2. **Backtest.** For hver handel værdisættes boligen kun med handler fra før salgsdatoen og uden handlen selv. Prisindekset bringes til salgsdatoen, ikke til i dag. Sammenlign med den faktiske pris.
3. **Mål**, samlet og opdelt på type, landsdel, byggeår, størrelse og antal brugte handler:
   - median absolut fejl i %
   - andel inden for ±10 % og ±20 %
   - systematisk skævhed (bias)
   - kalibrering af 80 %-intervallet: rammer det ca. 8 af 10?
   - om "sikkerhed"-mærket faktisk følger fejlen
4. **Find og ret.** Find, hvor modellen skyder forbi, fx små lejligheder, gamle huse i provinsen, få handler eller lang afstand. Ret `valuation.ts`.
   - Del datasættet i et tune-sæt og et testsæt, og rapportér på testsættet.
   - Kun ændringer, der kan forklares i én sætning, og som forbedrer testsættet. Ingen black box.
   - Bevar funktionens signatur og de felter, UI'et bruger.
5. **Leverance**
   - `scripts/backtest-valuation.ts`, kørbar med `npx tsx scripts/backtest-valuation.ts`.
   - `docs/valuation-backtest.md` på dansk: før/efter-tal, hvad der blev ændret og hvorfor, og kendte svagheder.
   - Rettelser i `valuation.ts` med nye tests i `valuation.test.ts`. Alle eksisterende tests skal stadig bestå (`npx vitest run`, `npx tsc --noEmit`).
   - Et kort, ærligt tal til forsiden, fx "median fejl X % på N solgte boliger". Kun hvis det holder.

## Regler
- Commit ikke, deploy ikke, og rør ikke UI eller andre filer end de nævnte. Opus kobler det på bagefter.
- Kør aldrig `next build` eller `next dev`.
- Indtast aldrig nøgler, og udskriv aldrig hemmeligheder. `.env*` må ikke læses ud i loggen.
- Supabase og betalte API'er bruges ikke. Kun offentlige, gratis kilder, der allerede bruges i koden.
- Hvis datakilden ikke giver nok handler, så sig det tydeligt, og lav backtesten på det, der er. Opfind ikke data.
- Afslut med et kort resumé: tallene før/efter, filerne og hvad der mangler.
