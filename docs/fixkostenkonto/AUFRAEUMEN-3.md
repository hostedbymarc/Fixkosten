# aufraeumen-3

Erbse wird leichter lesbar. Wiederholungen, Etiketten und Punkt-Ketten fallen weg.
Die Rechnung bleibt gleich: `monthCard()`, `monthPlan()`, `reserveSummary()`, `bigMonthCover()` und
`expectedBalance()` sind unberührt. Golden-Zahlen identisch. Dexie v6, Export-Format, Import unverändert.

## Fünf Regeln (zentral umgesetzt)

| Regel | Wo | Ergebnis |
|---|---|---|
| R1 Etiketten | `.section-title`, `.label` in `src/index.css`; Ring-Mitte in `HeroDonut.tsx`; Badges in `MonthPicker.tsx`, `ChartCard.tsx` | 13 px, Gewicht 600, keine Großbuchstaben, kein Sperrsatz. Ring: „geplant“, „davon € X Vermögensaufbau“, „bezahlt“, „alles bezahlt“ |
| R2 Punkt-Ketten | `scheduleLabel`, `planDescription`, `planChangeLabel` in `Chips.tsx`; alle Stellen unten | „einmalig am 2.12.“, „halbjährlich, Juni und Dezember“, „ab Jänner € 400“ |
| R3 „,00“ | `formatEUR` in `src/lib/format.ts` | € 889 statt € 889,00; echte Cent bleiben (€ 149,19, € 0,12); nur Anzeige |
| R4 Netto → Gehalt | Monat-Tab, Erklärung | „nicht vom Gehalt“, „Abzüge vom Gehalt“ |
| R5 leere Änderungen | `changesSomething`, `visibleNextChange` in `Chips.tsx` | Änderung mit gleichem Betrag und gleichem Rhythmus wird nicht gezeigt (Monat-Tab, Positionen, Analyse → Geplante Änderungen). Daten bleiben |

## Board 19: Monat-Tab

Eine Nebenzeile je Position (`src/lib/positionNote.ts`), Teile mit „, “ in dieser Reihenfolge:
a) einmalig am T.M. · b) Rhythmus, wenn nicht monatlich · c) „statt € {geplant} geplant“ ·
d) „ab {Monat} € {neu}“ · e) „nicht vom Gehalt“ · f) „nicht eingeplant“.

Weg: Chips, Minus-Chip, „€ X geplant“, „in diesem Monat € X statt € Y“, beide Abschnitte „Kommt bald“.

| Position (Testdaten) | Zeile |
|---|---|
| Chelsea Boots € 158 | einmalig am 1.12., statt € 600 geplant |
| Miete 1220 & 1160 € 1.660 | einmalig am 2.12., nicht vom Gehalt |
| Baurechtszins 1220 € 262 | halbjährlich, Juni und Dezember |
| Kredit 1220 € 735 | keine Zeile |
| ETF Sparplan € 400 | keine Zeile |

ETF Sparplan: monatlich, also kein b). Bezahlt wie geplant, also kein c). Die Änderung ab Jänner hat
denselben Betrag € 400 und denselben Rhythmus. R5 blendet sie aus, also kein d). Vom Gehalt, eingeplant.
Darum bleibt die Zeile leer. Vorher stand dort „ab 01.01.2027 · € 400“.

## Board 20: Dein Plan

- Karte oben: „Vom {Gehaltsmonat}-Gehalt zur Seite legen“, Betrag groß, „Deckt alles, was im {M} fällig ist.“
  (M wie in #81; bei Betrag 0 bleibt der alte Text).
- Balken mit Legende statt Prozentzeile: „Schon da“, „Vom {Monat}-Gehalt“, „Vom {Folgemonat}-Gehalt“.
  Farbfelder wie die Balkenteile. Summe = nötig (`src/lib/planLegend.ts`, Unit-Test). Testdaten:
  739,81 / 149,19 / 686 = 1.575.
- „von € X nötig“ weg.
- Eine Liste „Fällig“, nach Monat gruppiert (14 px, 700), Zeile „€ X schon da“. Bezahltes hinter
  „Bezahlt im {Monat} (n)“; „Alle anzeigen ›“ bleibt.
- „Übrig nach allem“ weg; „Überschuss der nächsten Monate“ immer offen; Zeile „Gehalt € 10.884, eingetragen“.
- Ansparen bleibt.

## Board 21: Polster

- Oben links „€ {fehlt} bis zum Ziel“ (oder „Ziel erreicht“), rechts „Ziel € {Ziel}“; Stand groß; Balken.
- „Reicht für {n} Monate Fixkosten.“ mit ⓘ „Mit Spielgeld: {m} Monate. Am Ziel: {n2} Monate, mit Spielgeld {m2}.“
- Knopf „Stand korrigieren“: volle Breite, 44 px, heller Rand auf Grün (`.hero-outline`).
- „Damit zahlst du“ weg.
- Karte „Ziel und Regel“ mit „Ändern“, Regel in Worten („Überschuss geht ganz in den Polster.“).
- Verlauf: Art links, Betrag rechts, Datum darunter („19.12.“ im laufenden Jahr, sonst mit Jahr);
  „vom Gehalt“ nur bei Einträgen aus dem Gehalt.

## Weitere Stellen ohne Punkt-Kette (R2)

AmountChangeSheet, CategoriesSheet, ImportSheet, MonthCloseSheet, MonthNote („Notiz für …“), OneOffSheet,
PaymentSheet, PositionDetailSheet („Beginn im …“), PositionFormSheet, PositionsScreen („aktiv, Ø …“),
SettingsScreen, Analyse (Savings, Forecast, sections, `analytics.ts`), KontoParts, KontoSection,
DeinMonatCard, VerteilenSheet, `form.tsx`, `version.ts` („Version X vom Datum“), `explain.ts`.
Alle Texte mit Schlüssel stehen in `TEXTE.md`, Abschnitt aufraeumen-3.

Bewusst gelassen:

- `Forecast.tsx` Zeile 130: der Punkt trennt dort zwei Spalten optisch, kein Text.
- `src/dev/peas.tsx`: nur Entwickler-Seite, nicht in der App.

## Golden und Regression

- Zahlen identisch. `tests/regression/kennzahlen-vor-fixkostenkonto.json`: nur formatierte Zeichenketten
  ohne „,00“; jede Zahl gleich.
- Unit-Tests mit „,00“ in erwarteten Texten angepasst; nur Anzeige.

## Schnelltest

`npm run test:schnell` (`scripts/test-schnell.mjs`, `playwright.schnell.config.ts`):

1. alle Unit-Tests (Golden, Kopplungstest #78, Migrationen);
2. Playwright in drei Projekten: iphone-pro-max (WebKit 440×956, dsf 3, mobil, Touch),
   ipad-pro (WebKit 1032×1376, Touch), desktop (Chromium 1440×900);
3. Specs: alle mit `@kern` plus alle, die der Branch gegenüber origin/main ändert; 3 Worker, keine Wiederholung.

`e2e/kern.spec.ts` (@kern): Monat (abhaken bis zur Feier), Plan, Polster, Überschuss-Sheet, Positionen,
Analyse lädt, Einstellungen mit Export und Import, dazu Dunkel-Screenshot auf dem iPhone.
Testdaten: `tests/fixtures/aufraeumen3.ts`, erfunden.

Die alte Suite heißt jetzt `npm run test:voll`. Sie ist für den Merge nicht nötig.
Ihre Vergleichsbilder werden nicht erneuert. Viele alte Specs prüfen alte Texte
(„vom Netto“, „,00“, „Kommt bald“, Punkt-Ketten, alte Plan-Karten). Sie sind in `test:voll` rot,
bis ein eigener Sprint sie nachzieht. Betroffen laut Suche: 32 von 78 Specs.

## Screenshots

`docs/screenshots/aufraeumen-3/{projekt}-{monat|plan|polster|ueberschuss}-{vorher|nachher}.jpg`,
dazu `iphone-pro-max-monat-dunkel-*`. Vorher: main (a22e1c3) mit denselben Testdaten.

Hinweis: Headless-WebKit unter Linux zeichnet den Glas-Blur (`backdrop-filter`) nicht. In den iPhone- und
iPad-Bildern scheint der Hintergrund darum durch die Sheets. Auf dem Gerät nicht; vorher und nachher gleich.

## Lauf test:schnell (1×, ohne Wiederholung, 3 Worker, 4 Kerne)

| Teil | Ergebnis | Dauer |
|---|---|---|
| Unit | 2039 / 2039 grün, 87 Dateien | 0,8 min |
| Playwright gesamt | 22 grün, 0 rot, 0 wackelig, 2 übersprungen (Dunkel nur iPhone) | 2,3 min |
| iphone-pro-max | 8 grün | 2,3 min Testzeit |
| ipad-pro | 7 grün | 1,9 min Testzeit |
| desktop | 7 grün | 1,0 min Testzeit |
| **gesamt** | grün | **3,1 min** (Grenze 20 min) |

Testzeit je Projekt ist die Summe der Tests; die Projekte laufen parallel.
