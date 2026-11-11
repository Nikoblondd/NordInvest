# Værdiansættelsen målt mod faktiske salgspriser

Sidst kørt 11. november 2026. Kør igen med `npx tsx scripts/backtest-valuation.ts` (resultatet skrives til `scripts/backtest-result.txt`).

## Kort

- Modellen er målt på **2.013 tinglyste handler** siden 2019 fra 40 postnumre i alle 11 landsdele. Halvdelen (tune-sættet) er brugt til at finde rettelser, den anden halvdel (test-sættet, 984 handler) kun til at måle.
- **Median afvigelse på test-sættet faldt fra 17,3 % til 15,8 %.** Ejerlejligheder 11,6 → 10,2 %, rækkehuse 10,7 → 8,4 %, huse 24,8 → 23,6 %.
- **Intervallet rammer nu 79 % af de faktiske priser** (før 71 %). Det skal ramme 8 af 10.
- **Sikkerhedsmærket følger nu fejlen:** høj 8,0 %, middel 15,0 %, lav 22,6 %. Før var høj og middel ens (11,0 % og 11,7 %).
- Huse er stadig upræcise. Hver anden husværdi ligger mere end 24 % fra salgsprisen. Det kan parametre ikke løse; det kræver data, modellen ikke har (grund, stand, tilbygninger).

## Datasættet

| | |
|---|---|
| Kilde | Boligsiden, tinglyste handler på boliger, der er til salg nu (samme kald og samme `salesFromCases` som `src/lib/brrrr/sales.ts`) |
| Prisindeks | Danmarks Statistik EJ56 pr. landsdel og type, bragt til salgets kvartal |
| Handler læst | 19.727 fra 178 postnummer/type-par (40 centre plus naboer inden for 6 km) |
| Testhandler | 2.013: almindelig fri handel fra 2019 og frem, areal registreret på handlen, boligen ikke til salg igen inden for 18 måneder, højst 60 pr. postnummer og type |
| Deling | Fast hash af adressen: 1.029 i tune-sættet, 984 i test-sættet. Samme bolig ligger altid i samme sæt |
| Hentning | Ét kald ad gangen med 1,5 sekunds pause, 335 sider gemt i `scripts/.cache/`, datasættet i `scripts/data/` (begge gitignored) |

For hver testhandel værdisættes boligen på salgsdagen. Kun handler fra før den dag indgår, boligens egen handel er taget ud, og indekset stopper ved salgets kvartal.

EJF (Ejerfortegnelsen) er tom og indgår ikke.

## Før og efter på test-sættet

Samme testhandler, gammel og ny `valuation.ts`.

| | Antal | Median fejl før | efter | ±10 % før | efter | ±20 % før | efter | I interval før | efter | Bias efter |
|---|---|---|---|---|---|---|---|---|---|---|
| **Samlet** | 939 | 17,3 % | **15,8 %** | 32 % | 36 % | 56 % | 60 % | 71 % | 79 % | −1,1 % |
| Ejerlejlighed | 377 | 11,6 % | **10,2 %** | 44 % | 49 % | 73 % | 76 % | 72 % | 77 % | −1,1 % |
| Hus | 510 | 24,8 % | **23,6 %** | 22 % | 24 % | 41 % | 45 % | 71 % | 79 % | −1,5 % |
| Rækkehus | 52 | 10,7 % | **8,4 %** | 48 % | 54 % | 83 % | 83 % | 67 % | 83 % | −1,8 % |

45 af 984 testhandler får ingen værdi, fordi der er under 3 brugbare handler (før 39).

### Sikkerhedsmærket

| | Før: antal | median fejl | Efter: antal | median fejl | i interval |
|---|---|---|---|---|---|
| Høj | 119 | 11,0 % | 231 | **8,0 %** | 80 % |
| Middel | 235 | 11,7 % | 172 | **15,0 %** | 67 % |
| Lav | 591 | 22,2 % | 536 | **22,6 %** | 82 % |

### Efter rettelserne, opdelt

| Landsdel | Antal | Median fejl | ±10 % | ±20 % | Bias | I interval |
|---|---|---|---|---|---|---|
| Byen København | 162 | 8,9 % | 57 % | 81 % | −0,9 % | 80 % |
| Københavns omegn | 81 | 14,9 % | 38 % | 67 % | −2,8 % | 73 % |
| Nordsjælland | 45 | 19,6 % | 24 % | 53 % | −2,8 % | 71 % |
| Bornholm | 15 | 18,3 % | 13 % | 53 % | 6,0 % | 87 % |
| Østsjælland | 56 | 14,8 % | 45 % | 61 % | 5,6 % | 80 % |
| Vest- og Sydsjælland | 71 | 21,5 % | 24 % | 48 % | 0,0 % | 68 % |
| Fyn | 71 | 17,1 % | 32 % | 55 % | 0,7 % | 85 % |
| Sydjylland | 144 | 16,9 % | 34 % | 58 % | −6,0 % | 83 % |
| Østjylland | 118 | 15,4 % | 36 % | 55 % | −1,3 % | 79 % |
| Vestjylland | 86 | 17,8 % | 23 % | 51 % | −9,4 % | 78 % |
| Nordjylland | 90 | 21,2 % | 29 % | 47 % | 3,9 % | 80 % |

| Byggeår | Antal | Median fejl | I interval |
|---|---|---|---|
| før 1930 | 263 | 17,2 % | 73 % |
| 1930–59 | 272 | 15,0 % | 81 % |
| 1960–79 | 249 | 16,3 % | 81 % |
| 1980–99 | 58 | 13,6 % | 76 % |
| 2000 og senere | 97 | 10,4 % | 81 % |

| Størrelse | Antal | Median fejl før | efter | I interval efter |
|---|---|---|---|---|
| under 50 m² | 42 | 11,6 % | 11,9 % | 71 % |
| 50–74 m² | 142 | 10,9 % | 9,2 % | 81 % |
| 75–99 m² | 161 | 13,4 % | 13,1 % | 78 % |
| 100–139 m² | 253 | 15,3 % | 14,9 % | 80 % |
| 140–179 m² | 212 | 22,2 % | 23,2 % | 79 % |
| 180 m² og over | 129 | 35,4 % | 26,6 % | 77 % |

| Antal brugte handler | Antal | Median fejl | I interval |
|---|---|---|---|
| 3–5 | 53 | 19,4 % | 64 % |
| 6–11 | 113 | 15,4 % | 74 % |
| 12–24 | 496 | 17,0 % | 78 % |
| 25 og flere | 277 | 12,1 % | 83 % |

| Søgning | Antal | Median fejl | I interval |
|---|---|---|---|
| 1,5 km / 3 år | 263 | 10,6 % | 80 % |
| 3 km / 4 år | 328 | 16,4 % | 81 % |
| 6 km / 5 år | 348 | 21,3 % | 75 % |

| Boligens eget tidligere salg brugt | Antal | Median fejl | Bias | I interval |
|---|---|---|---|---|
| Ja | 517 | 12,3 % | −4,3 % | 82 % |
| Nej | 422 | 21,5 % | 4,0 % | 75 % |

## Hvad der blev ændret, og hvorfor

Hver ændring er valgt på tune-sættet og bekræftet på test-sættet.

1. **Salg i eller før husets byggeår tages ud.** Det er salg af grunden eller projektet, ikke af boligen. De lå i sammenligningsgrundlaget og trak kr/m² ned, og de blev brugt som boligens "eget tidligere salg". På tune-sættet var husværdier for disse salg i median 79 % forkerte.
2. **Byggeår vejer tungere.** Handler i bygninger af samme alder forudsiger bedst, så vægten falder nu hurtigere med forskel i byggeår (skala 15 år, før 40).
3. **Boligens eget tidligere salg vejer tungere og gælder længere tilbage.** For lejligheder rammer det fremskrevne egen-salg alene 8 % i median, mod 13 % for nabohandlerne. Det tæller nu som 30 handler for lejligheder og 16 for huse (før 8), og op til 15 år tilbage (før 10).
4. **Intervallet er gjort bredere.** Det gamle interval ramte 7 af 10. Det strækkes nu 15 % for lejligheder og 45 % for huse og rækkehuse, og er aldrig smallere end ±12 %. Intervaller under ±15 % ramte kun halvdelen.
5. **Sikkerhedsmærket bygger på det, der faktisk forudsiger fejlen.** Høj kræver lejlighed eller rækkehus, eget tidligere salg, interval på højst 60 % af midten og prisindeks. Middel kræver interval på højst 80 % og mindst 3 fuldt sammenlignelige handler. Huse kan højst få middel. Antallet af handler alene giver ikke længere høj.

Signaturen på `valueFromSales` og alle felter i resultatet er uændrede. Der er to nye tekstlinjer i `reasons` og to i `method`.

### Prøvet og droppet

Disse gav ingen forbedring på tune-sættet og er ikke indført: anden størrelseskorrektion (0 til 0,8, også separat for huse), anden afstandsvægt, anden tidsvægt, snævrere arealgrænser, flere eller færre handler før søgningen udvides, og et årligt tillæg til det fremskrevne egen-salg.

### Én eksisterende test er ændret

`high confidence needs many close, consistent, indexed sales` forventede høj for 14 ens handler uden eget salg. Målingen viser, at den gruppe ikke er mere præcis end middel, så testen giver nu boligen et tidligere salg og kontrollerer, at den uden får middel. Det er den eneste eksisterende test, der er rørt. Fem nye tests er tilføjet.

## Kendte svagheder

- **Huse.** 23,6 % i median, og kun 24 % inden for ±10 %. Billige huse overvurderes, og dyre undervurderes: huse solgt under 10.000 kr/m² blev på tune-sættet sat 34 % for højt eller mere, huse over 30.000 kr/m² 18 % for lavt. Grundstørrelse, stand og tilbygninger findes ikke i handelsdata.
- **Kilden viser kun boliger, der er til salg nu.** Datasættet er altså ikke et tilfældigt udsnit af alle handler, og hver testbolig er senere sat til salg igen. Tallene kan være anderledes for boliger, der ikke er det.
- **I drift i dag er grundlaget tyndere end i testen.** Alle handler fra de sidste 18 måneder falder væk, fordi boligen jo er til salg igen. Med de handler skjult giver test-sættet 16,6 % samlet (før 17,4 %), lejligheder 11,3 % (før 10,8 %, altså en anelse dårligere), huse 25,4 % (før 26,0 %), og intervallet rammer 80 % (før 71 %). Kør med `BT_GAP_MONTHS=18`.
- **Boliger uden eget tidligere salg** rammer 21,5 % i median og overvurderes med 4 %. Boliger med rammer 12,3 % og undervurderes med 4 %, formentlig fordi de er sat i stand siden.
- **Middel-mærket** har et interval, der kun rammer 67 %. Gruppen er lille (172).
- **Vestjylland og Sydjylland** undervurderes med 9 % og 6 %. Østsjælland og Bornholm overvurderes med 6 %. Der er ikke rettet for det; grupperne er for små til at skelne mønster fra støj.
- **Salg af grunde i testsættet.** Testhandler i eller før byggeåret er taget ud af målingen (90 handler), fordi de ikke er boligsalg. Tages de med (`BT_PLOTS=1`), er det samlede tal 16,6 % (før 17,7 %), men huse 26,9 % (før 26,0 %): den nye model nægter at bruge grundsalg, og rammer derfor grundsalg dårligere.
- **Rækkehuse** er kun 52 testhandler. Tallet 8,4 % er usikkert.
- **Arealet** er for nogle ældre lejlighedshandler boligens nuværende areal, ikke arealet på handelstidspunktet.
- **Bagtesten ser lidt flere handler end appen.** Appen henter højst 200 boliger pr. postnummer inden for 60–160 % af arealet; bagtesten henter op til 300 uden arealgrænse.

## Tal til forsiden

Det samlede tal på 15,8 % er ikke et tal at reklamere med. Det, der holder:

> Testet mod 939 faktiske salg. Ejerlejligheder: median afvigelse 10 %. Huse: 24 %.

Eller, kun for de værdier, der får mærket høj (en fjerdedel af alle):

> Når sikkerheden er høj, ligger værdien i median 8 % fra den faktiske salgspris (231 testede salg).

Begge tal gælder boliger, der senere er sat til salg igen, og bør stå med link til denne side.

## Hvad der mangler

- **EJF.** Med alle tinglyste handler (også boliger, der ikke er til salg) forsvinder 18-måneders-hullet og skævheden i udvalget. Bagtesten bør køres igen, når adgangen er der.
- **Grundareal og stand for huse.** Boligsiden har `lotArea` på hver bolig; `Sale` har ikke feltet. Det er det mest oplagte næste skridt for huse, men kræver ændring i `sales.ts`.
- **UI.** De nye tekster i `reasons` og `method` vises af sig selv, hvis UI'et allerede lister dem. Forsidetallet er ikke sat ind nogen steder.
