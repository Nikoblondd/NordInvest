# Lokalplan-læser: træfsikkerhed og pris

Kørt 11. november 2026 med `npx tsx scripts/lokalplan-batch.ts --eval`.

## Kort

- **Model, der svarede: OpenAI gpt-4.1.** Claude Sonnet 5.5 kunne ikke bruges: den lokale `ANTHROPIC_API_KEY` (i `.env.production.local`) blev afvist med 401 "invalid x-api-key", og kontoen har i forvejen ingen credits.
- **5 planer blev læst, ikke 15.** OpenAI-kontoen løb tør for credits efter plan 5 (429 "You have no credits remaining"). Facit er skrevet for 6 planer; den sjette (Køge 1136) er ikke læst.
- **Træfsikkerhed på nøglefelterne: 35 af 37 = 94,6 %.** 1 forkert, 1 mangler, 0 opfundne værdier.
- **Kilder: 89 af 89 fundne værdier har både paragraf og side.** Stikprøve på 5 værdier i to planer: sidehenvisningerne passede med PDF'en.
- **Pris med gpt-4.1: 0,069 USD pr. plan** (ca. 0,45 kr. ved 6,5 kr./USD). I alt 0,347 USD for 5 planer, 140.964 input- og 8.117 output-tokens.

Tallene bygger på 5 planer og 37 felter. Det er nok til at se, at læseren virker, men for lidt til at stole på procenten.

## Træfsikkerhed pr. felt

| Felt | Rigtige | I alt |
|---|---|---|
| Status | 5 | 5 |
| Forslagsdato | 1 | 1 |
| Høringsfrist | 1 | 1 |
| Vedtaget dato | 4 | 4 |
| Anvendelse | 5 | 5 |
| Antal boliger | 2 | 2 |
| Bebyggelsesprocent | 5 | 5 |
| Maks. etager | 4 | 4 |
| Maks. højde | 4 | 5 |
| P-pladser pr. bolig | 3 | 3 |
| Bevaringsværdige bygninger | 1 | 2 |

Byggefelter, delområder og krav, der koster penge, er ikke målt mod facit. De er kun set igennem i to planer.

## De to fejl

| Plan | Felt | Facit | Læst | Årsag |
|---|---|---|---|---|
| Silkeborg 10-038 | Maks. højde | 19 m | tom | Planen skriver "bygningskote på 19 m over reguleret terræn". Modellen fulgte reglen om, at en kote ikke er en højde, og skrev tallet i noterne. |
| Slagelse 1314 | Bevaring | nej | ja | Planen har bevaringsværdige træer (§ 9.3), ikke bygninger. |

Begge feltbeskrivelser i skemaet er strammet bagefter. **Rettelsen er ikke testet**, fordi begge konti var uden credits.

## Planerne

| Plan-id | Kommune | Plan | Lag | Sider | Sendt som | Tokens ind + ud | USD | Rigtige |
|---|---|---|---|---|---|---|---|---|
| 12189084 | Silkeborg | 10-038 | vedtaget | 50 | tekst (PDF på 33 MB) | 24.956 + 1.246 | 0,060 | 8 af 9 |
| 12191074 | Slagelse | 1314 | vedtaget | 47 | PDF | 27.000 + 1.864 | 0,069 | 8 af 9 |
| 12185590 | Gladsaxe | 299 | vedtaget | 46 | PDF | 27.062 + 1.620 | 0,067 | 6 af 6 |
| 12197553 | Skive | 352 | forslag | 55 | PDF | 30.481 + 1.233 | 0,071 | 7 af 7 |
| 12197705 | Bornholm | 145 | forslag | 63 | PDF | 31.465 + 2.154 | 0,080 | 6 af 6 |
| 12189998 | Køge | 1136 | forslag | 35 | ikke læst | | | |

Facit er skrevet i hånden ud fra PDF-teksten, før læsningerne blev set. Felter, hvor planens tekst var tvetydig (fx "3 etager samt udnyttet tagetage"), er udeladt af facit og tæller ikke.

## Pris med Claude Sonnet 5.5 (skøn, ikke målt)

Claude tæller en PDF-side som både tekst og billede, så input bliver større end hos gpt-4.1. Med 1.500 til 3.000 tokens pr. side og en plan på 50 sider:

| | Input | Output | Pr. plan |
|---|---|---|---|
| Message Batches (1 USD / 5 USD pr. mio. tokens) | 75.000 til 150.000 | ca. 3.000 | ca. 0,09 til 0,17 USD |
| Direkte kald fra ruten (2 USD / 10 USD) | samme | samme | ca. 0,18 til 0,33 USD |

Det rigtige tal kommer med i `eval-result.json`, første gang evalueringen kører på Claude.

## Sådan virker det

- `src/lib/lokalplan/extract.ts`: skema, prompt, hentning af PDF, Claude-batch, direkte Claude-kald, OpenAI-fallback og lagring. PDF'en hentes én gang og sendes som document-blok. Er filen for stor (Claude: 22 MB eller 600 sider, OpenAI: 20 MB eller 100 sider), sendes sideteksten med `[SIDE n]`-mærker i stedet.
- Resultatet gemmes som `cache/lokalplan-<planid>.json` i `member-data` (`readCache`/`writeCache`) og udløber aldrig. `storeExtract` overskriver ikke en plan, der er gemt.
- `scripts/lokalplan-batch.ts --plan <id,id>`: læser planer i en Claude-batch (halv pris) og gemmer dem. Batch-id'et ligger i `scripts/data/lokalplaner/pending-batch.json`, så samme kommando samler batchen op i stedet for at sende den igen. Svarer Claude ikke, læses planerne enkeltvis med gpt-4.1.
- `GET /api/kort/lokalplan?planid=<id>`: det gemte udtræk, eller `udtraek: null`. Ingen model-kald.
- `POST /api/kort/lokalplan` med `{ "planid": "<id>" }`: det gemte udtræk, eller planen læses nu (Claude direkte, så gpt-4.1), gemmes og returneres. En lås på 6 minutter sørger for, at to medlemmer ikke betaler for samme plan samtidig.

## Belastning

- Ingen cron. Et gemt udtræk er én lille fil (3 til 8 KB) og én storage-læsning.
- POST på en ulæst plan holder en Vercel-funktion i 1 til 3 minutter (`maxDuration = 300`) og koster fuld pris hos modellen. Batch-scriptet er det billige spor og bør bruges til alt, der kan vente.

## Mangler

1. Gyldig `ANTHROPIC_API_KEY` lokalt og credits på Anthropic-kontoen; credits på OpenAI-kontoen.
2. Facit for de sidste 9 planer (de er valgt og hentet: Glostrup 12190907, Viborg 12189330, Odense 12186984, Albertslund 12187042, Herning 12188623, Dragør 12185779, Nyborg 12129642, Middelfart 12201957, Frederikshavn 12193355) og læsning af dem plus Køge.
3. Ny kørsel på Claude Sonnet 5.5 med `--eval --force --provider claude`, så de to modeller kan sammenlignes, og de to prompt-rettelser bliver testet.
4. `scripts/data/` er i `.gitignore`, så `facit.json`, `udtraek/` og `eval-result.json` kommer ikke med i git, før mappen `scripts/data/lokalplaner/` undtages.
5. Ruten er ikke kørt mod en server (ingen `next dev`); den er kun typetjekket.
