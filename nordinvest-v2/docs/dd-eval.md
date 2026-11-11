# Due diligence på tværs af dokumenter: evaluering

Status 11. november 2026. **Evalueringen er kun delvist kørt.** OpenAI-kontoen løb tør for credits midt i kørslen (429 "You have no credits remaining"), og Anthropic-kontoen har stadig ingen. 8 af 14 dokumenter blev læst, og kun én af fire sager fik modellen til at samle posterne. Tallene nedenfor er derfor foreløbige. Kør `npx tsx scripts/dd-eval.ts` igen, når en af kontoerne er fyldt op: scriptet læser kun de dokumenter, der mangler.

## Hvad der er bygget

| Fil | Indhold |
|---|---|
| `src/lib/mappe/summary.ts` | Al regning i kode: beløb, år og fordelingstal læses ud af de gemte gennemgange, hver post beholder dokument og side, andelen regnes og vises. Tjekker alt, modellen svarer. |
| `src/lib/mappe/summary-ai.ts` | Det ene modelkald: Claude Opus 5.5, så Sonnet 5.5, så OpenAI gpt-4.1. Strukturerede outputs (`output_config.format` / `response_format: json_schema`), ingen tvunget `tool_choice`. |
| `src/app/api/mappe/samlet/route.ts` | `POST /api/mappe/samlet`. Gemmer intet. |
| `src/lib/mappe/summary.test.ts` | 15 tests. |
| `scripts/dd-eval.ts` | Evalueringen. Data i `scripts/data/dd/` (gitignored). |

Modellen får en liste af poster med id (`d2.r1`) og beløbsreferencer (`d2.r1#0 = 2.100.000 kr.`). Den svarer kun med id'er, referencer, type, status og en forklaring uden tal. Koden slår beløbet op, så modellen kan ikke indføre et tal. Ukendte id'er og referencer fjernes, og en titel eller forklaring med et tal, der ikke står i de citerede poster, erstattes af dokumentets egen tekst. Svarer ingen model, samler koden selv posterne efter bygningsdel og år (`matchedBy: "kode"`).

Modsigelser kontrolleres i kode: to beløb skal komme fra to forskellige steder og afvige mere end 1 %, og "står ikke i budgettet" falder væk, hvis et læst budget har beløbet.

Lejlighedens fordelingstal tages kun fra brugerens indtastning eller fra salgsopstilling/ejerlejlighedsskema, aldrig fra et referat, hvor "3.691/6.535" er fremmødet. Mangler tælleren eller det samlede tal, regnes der ikke, og `fordelingstalNote` siger hvorfor.

## Testdata

Fire offentlige ejerforeninger, 16 PDF'er hentet fra foreningernes egne hjemmesider (kilder i `scripts/data/dd/sources.txt`). Facit er skrevet i hånden ud fra dokumenterne: 28 flag og 1 modsigelse (`facit.json` i hver mappe).

| Sag | Dokumenter | Læst | Ikke læst |
|---|---|---|---|
| E/F Drejøgården, København | vedtægter, regnskab 2025, budget 2026, referat 2026 | 3 | regnskabet er scannet (ingen tekst) |
| E/F Kildevældsgade 62-64, København Ø | vedtægter, referat 2024, tilstandsrapport 2023, vedligeholdelsesrapport 2016 | 2 | 2 (ingen credits) |
| E/F Klintegaarden, Aarhus C | vedtægter, vedligeholdelsesplan 2025, referat 2025, referat 2026 | 2 | 1 (ingen credits), vedtægterne er scannet |
| E/F Øresund Strandpark Etape 2, København S | vedtægter, årsrapport 2025, budget 2026, referat 2026, ekstraordinært referat 2026 | 1 | 4 (ingen credits) |

Teksten er trukket ud med `pdftotext -layout` side for side. Produktionen bruger pdf.js i browseren; sidetallene er de samme.

## Resultater

Læsning af hvert dokument: gpt-4.1 med prompten fra `/api/mappe/dokument` (før tilføjelsen af fordelingstal, se nedenfor). Claude svarede ikke (ingen credits).

| Mål | Resultat |
|---|---|
| Facit-flag i alt | 28, heraf 19 i dokumenter der blev læst |
| Fundet ved læsning af det enkelte dokument | 17 af 19 (89 %) |
| Med i den samlede liste, samlet i kode (alle sager) | 14 af 19 (74 %) |
| Med i den samlede liste, samlet af gpt-4.1 (kun Drejøgården) | 5 af 8 (koden fik også 5 af 8) |
| Beløb i den samlede liste, der står i det citerede dokument | 14 af 14 (model-kørslen), 11 af 11 (kode) |
| ... og på den citerede side | 14 af 14, 11 af 11 |
| Andele regnet | 0. Det samlede fordelingstal stod ikke i gennemgangene, så koden regnede ikke og sagde hvorfor |
| Modsigelser fundet | 0 af 1. Modsigelsen ligger i Øresund Strandpark, hvor budget og referat ikke blev læst |
| Falske modsigelser | 0 |

Pr. sag (samlet i kode): Drejøgården 6 fundet ved læsning, 5 i listen. Kildevældsgade 7 og 6. Klintegaarden 4 og 3. Øresund Strandpark 0 (kun ét dokument læst, og intet facit-flag ligger i det).

Tabt ved læsningen (ligger i `/api/mappe/dokument`, ikke i samlingen): murværk fase 3 (2,3 mio. kr.) og udsugning (300.000 kr.) i Drejøgårdens referat. Begge står i en tabel på side 10, og gennemgangen tog kun totalen med. Loftet på 16 fakta og 12 risici pr. dokument rammer lange referater og rapporter.

Tabt i samlingen: tre flag, der ved læsningen kun blev til fakta uden risiko og uden beløb, som koden kan gruppere (underskud 2025, tag-vedligehold, de tre etaper 2028-2033).

## Hvad evalueringen ikke viser endnu

- **Modellens samling er kun målt på én sag.** Én sag siger ikke noget om, hvorvidt modellen er bedre end koden.
- **Claude er ikke målt.** Opus 5.5 mod Sonnet 5.5 mod gpt-4.1 tages, når Anthropic-kontoen er fyldt op. Kaldet med `output_config.format` er skrevet efter SDK'ets typer (0.122) og typetjekket, men er aldrig kørt mod API'et.
- **Andelen er kun dækket af unit-tests** (412/10.000 af 2,1 mio. kr. = ca. 86.500 kr.), ikke af rigtige dokumenter.
- **Modsigelser er kun dækket af unit-tests.** Den ene rigtige (elevatorrenovering vedtaget, men ikke i budget 2026) blev ikke nået. Der står intet beløb for den i referatet, så den kan kun blive til typen "andet", ikke "mangler_i_budget".
- Facit er skrevet af samme agent, som byggede koden, ud fra nøgleordssøgning i dokumenterne, ikke fuld gennemlæsning. Det bør læses igennem af et menneske.

## Ændring uden for de nye filer

Prompten i `src/app/api/mappe/dokument/route.ts` har fået én tilføjelse i listen over fakta: "lejlighedens fordelingstal og foreningens samlede fordelingstal". Uden den kommer det samlede fordelingstal sjældent med i gennemgangen, og så kan andelen ikke regnes. Allerede gemte gennemgange har det ikke; der skal brugeren indtaste begge tal.

## Næste skridt

1. Fyld en af kontoerne op, og kør `npx tsx scripts/dd-eval.ts` (resten læses, alle fire sager samles af modellen). `--code` giver kode-samlingen til sammenligning, `--reread` læser alt igen med den nye prompt.
2. Hæv loftet på fakta og risici i `/api/mappe/dokument`, eller bed om alle rækker i tabeller over arbejder. Det er der, flest flag forsvinder.
3. Scannede PDF'er (to af 16 her) giver ingen tekst. De kræver OCR eller at modellen får PDF'en direkte.
