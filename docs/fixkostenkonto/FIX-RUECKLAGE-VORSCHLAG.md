# fix-ruecklage-vorschlag

Der Vorschlag „In die Rücklage“ im Sheet „{Monat}-Überschuss“ zählt jetzt die Rate desselben Monats mit.

`sheetMissing()` in `src/lib/verteilen.ts` nutzt `sum.short` (nötig − vorhanden − Rate) statt „nötig − vorhanden“.
`reserveSummary`, `monthPlan`, `monthCard` und `bigMonthCover` sind unverändert. Gebuchte Beträge bleiben.

| Fall | vorher (Rücklage / Polster / Investiert) | nachher |
|---|---|---|
| marc-jan-2027, Gleichmäßig | 25,19 / 15,82 / 0 | keine Zeile / 41,01 / 0 |
| marc-jan-2027, Bei Fälligkeit | 25,19 / 203,81 / 0 | gleich |
| marc-dez-2026 | 835,19 / 577 / 2.080 | 686 / 577 / 2.229,19 |

## Bekannte Ausnahme

„Bei Fälligkeit“ mit fast leerer Rücklage: Nach „{Betrag} zur Seite gelegt“ kann der Vorschlag steigen.
Beispiel: 716 → 1.190,80 (vor dem Fix 765 → 1.906,80).
Der Plan rechnet bis zum nächsten Monat mit einer Zahlung, die mindestens so groß ist wie die Rate (`horizon`).
Nach dem Bestätigen gilt die größere Rate des nächsten Gehalts. Der Horizont springt von März auf Oktober.
Das liegt in `reserveSummary` und war schon vor diesem Sprint so. Ein Test hält die Werte fest.

## Andere Stellen mit „nötig − vorhanden“ (nur geprüft)

- `pullSuggestion()`: ohne Rate, aber nur noch von Tests genutzt.
- `reserveSummary.lead` und `haveSplit()`: ohne Rate, entscheiden nur, ob schon alles da ist. So gewollt.
- `bigMonthCover()` (Karte „Nächster großer Monat“): zieht die Raten ab.
- `planLegend()` und `planBar()` (Plan): zeigen die Rate als eigenen Teil.
- Analyse: rechnet nicht damit.
