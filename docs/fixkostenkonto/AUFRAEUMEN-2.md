# Sprint aufraeumen-2

„Dein Polster“ schlanker, 1-Cent-Fehler in Plan ② behoben. Keine neue Funktion, kein neues Schema.
Gebuchte Bewegungen werden gespeichert wie vorher (`reservePulls`, `cushionMoves`, `investedConfirmed`).
Nur erfundene Testdaten: `tests/fixtures/quelle.ts`, `tests/fixtures/golden-month.ts`.

## Golden-Test

- `src/lib/aufraeumen2Golden.test.ts` gegen `tests/golden/aufraeumen-2-polster.json` (Stand main vor dem Sprint).
  Polster-Rechnung: `distribution()`, `cushionCover()`, `projectCushion()`, `cushionMessage()`, `goalSalary()`,
  `cushionLevel()`, `pullSuggestion()`. 8 Fälle × 14 Monate. Ergebnis: identisch.
- `src/lib/aufraeumenGolden.test.ts` (aufraeumen-1): `monthPlan()`, `monthCard()`, `bigMonthCover()` identisch.
  Nur `reserveSummary()` ändert sich, durch Punkt 1:

| Fall | Monat | vorher | nachher | Grund |
|---|---|---|---|---|
| golden-even | 2026-11 | später 306,66 | 306,68 (2 Raten) | Plan ② nimmt die aufgerundeten Raten aus monthPlan |
| quelle-even | 2026-11 | später 941,39 | 941,40 (3 Raten) | dito |
| quelle-even | 2026-12 | später 627,59 | 627,60 (1 Rate) | dito |

Kein Balken und keine Prozentzahl ändern sich sichtbar.

## Punkt 1: 1 Cent

`monthPlan` rundet jede Rate auf (ceil, `kontoBalance.ts`). `reserveSummary` rechnete den exakten Rest.
Jetzt zählt Plan ② die Raten aus monthPlan (`transferOf`). Der Mehrbetrag aus dem Aufrunden
bleibt nur, wenn er höchstens 1 Cent je Rate ist (`roundingOnly()`). monthPlan ist unverändert.
Test: Σ angezeigte Raten bis H = Σ Raten in monthPlan bis H, auf den Cent (`reserveSummary.test.ts`).

## Punkte

| Punkt | Wo |
|---|---|
| J ohne Hinweisbox „Noch € X bis …“ | `GoalCard` in `Polster.tsx` |
| K „{Monat}-Überschuss verteilen“ | `Distribute` in `Polster.tsx`, `splitDraft()` in `src/lib/verteilen.ts`, `distributeSurplus()` / `undoDistribution()` in `kontoActions.ts` |
| L ohne „€ X investiert“ / „€ X eingezahlt“ | Schalter „investiert“ in der Zeile Frei (`InvestedSwitch`) |
| M ohne „Anderer/Anderen Betrag“ | Beträge direkt in den Zeilen |
| N ohne „Danach … voll“ | `CushionSplit` (Vorschau späterer Monate) |
| O Ø nächste 12 Monate im ⓘ | „Damit zahlst du“ |
| P „Ziel & Regel“ | Klappzeile in `PolsterSheet`, Felder unverändert |

Farben des Balkens nur über Tokens: `--verteilen-ruecklage`, `--verteilen-polster`, `--verteilen-frei`.

## Anmerkung

Der Chip „€ Y in den Polster ›“ der Monatskarte rechnet wie vorher ohne Rücklage.
Im Block steht der Polster nach der Rücklage. Beide können sich unterscheiden.

## Screenshots

`docs/screenshots/aufraeumen-2/`: `*-vorher-*` vom Stand main, `*-nachher-*` aus `e2e/aufraeumen-2.spec.ts`.
