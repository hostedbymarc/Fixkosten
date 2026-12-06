# Sprint aufraeumen-1

Weniger Text, keine Wiederholungen. Keine Zahl ändert sich, kein neues Schema.
Nur erfundene Testdaten: `tests/fixtures/quelle.ts`, `tests/fixtures/golden-month.ts`.

## Golden-Test

`src/lib/aufraeumenGolden.test.ts` gegen `tests/golden/aufraeumen-1.json`.
Die Datei stammt vom Stand main vor dem Sprint (Commit „Golden-Werte vom Stand main“).
Geprüft: `monthPlan()`, `monthCard()`, `reserveSummary()`, `bigMonthCover()`.
4 Fälle (Golden und Dezember-Fall, je Gleichmäßig und Bei Fälligkeit) × 14 aktive Monate.
Lesbar in Cent, dazu ein Hash jedes vollständigen Ergebnisses.

## Punkte

| Punkt | Wo |
|---|---|
| A „Wegen {H}. Danach ca. € Y.“ | `afterHorizon()` in `reserveSummary.ts`, `SetCard` |
| B „a % da · b % … · c % …“ | `haveSplit()` in `reserveSummary.ts`, `HaveCard` |
| C ohne „Seit …“ | `HaveCard` |
| D ohne „Dein Spielgeld“ | `LeftCard`; Spielgeld nur unter Einstellungen |
| E „Ansparen · {Modus} ›“ | `HowSection` |
| F „Ab {Monat}“ auch für „Bezahlt aus“ | `setPaidFromFrom()` in `repo.ts` |
| G Wirkungszeile nur nach Umschalten | `PaidFromField` in `MonthAmountSheet.tsx` |
| H ohne „Rechnungen + Vermögensaufbau“ | `HeroDonut.tsx` |
| I Zähler = Ringmitte | `BillsLine` in `DeinMonatCard.tsx` nutzt `ringFigures()` |

## F: frühere Monate

Vor dem Wechsel bekommt jeder frühere Monat ohne eigene Wahl die alte Quelle als eigenen Wert.
Dann wechselt das Konto der Position. Ab dem Monat gibt es keine eigenen Werte mehr.
Buchungen, Konten, ②, ③ und ④ früherer Monate bleiben gleich (`src/db/aufraeumen-f.test.ts`).
① eines früheren, nicht bestätigten Monats ist ein Plan nach vorn. Er folgt wie bei „Ab“ für Beträge.

## Tests

- `src/lib/aufraeumen.test.ts`: A (inkl. Wegfall), B (44,4/27,8/27,8 und Grenzfälle), I (15 von 20, 0 von 18).
- `src/db/aufraeumen-f.test.ts`: F.
- `e2e/aufraeumen-1.spec.ts`: Plan, Dialog, Hero auf 6 Viewports × hell/dunkel.

## Screenshots

`docs/screenshots/aufraeumen-1/{viewport}-{hell|dunkel}-{plan-zu|plan-auf|dialog-vor|dialog-nach|hero}-{vorher|nachher}.jpg`
