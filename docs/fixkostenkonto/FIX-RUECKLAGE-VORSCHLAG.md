# fix-ruecklage-vorschlag

Der Vorschlag „In die Rücklage“ im Sheet „{Monat}-Überschuss“ zählt jetzt die Rate desselben Monats mit.

Vorschlag = der größere Wert von A und B, mindestens 0, höchstens der Überschuss:

- A = `sum.short` (nötig − vorhanden − Rate), in `sheetMissing()`, `src/lib/verteilen.ts`.
- B = `monthGap()`: noch offene Zahlungen dieses Monats aus der Rücklage − echter Stand − Rate, falls noch nicht bestätigt.

B braucht den echten Stand (`plan.balance`), auch unter 0. `sum.available` endet bei 0. Das Sheet
(`VerteilenSheet.tsx`) gibt den Plan dafür weiter. `reserveSummary`, `monthPlan`, `monthCard`, `bigMonthCover` und
`expectedBalance` sind unverändert. Gebuchte Beträge bleiben.

| Fall | vorher (Rücklage / Polster / Investiert) | nachher |
|---|---|---|
| marc-jan-2027, Gleichmäßig | 25,19 / 15,82 / 0 | keine Zeile / 41,01 / 0 |
| marc-jan-2027, Bei Fälligkeit | 25,19 / 203,81 / 0 | gleich |
| marc-dez-2026 | 835,19 / 577 / 2.080 | 686 / 577 / 2.229,19 |
| marc-dez-2026, Gleichmäßig, Stand −319,97 | 1.575 / 577 / 1.340,19 | 319,97 / 577 / 2.595,22 |

## Regeln (fest im Test, 1.158 Fälle und 204 mit offenen 349)

1. Der Vorschlag ist nie höher als der größere Wert von A und B.
2. Reicht der Überschuss, fällt die Rücklage nach dem Buchen bis zum Zielmonat nie unter 0.
3. Reicht der Überschuss nicht, ist der Vorschlag der ganze Überschuss.
4. Nach „{Betrag} zur Seite gelegt“ steigt der Vorschlag nur, wenn der Zielmonat später liegt.
   Beispiel „Bei Fälligkeit“: vorhanden 40 → 49, März → Oktober, 716 → 1.141,80.
5. Die Summe der Zeilen ist der Überschuss.

## Offen: Stand unter 0 (nur geprüft)

- Plan, „Schon da“: zeigt € 0, das Minus steht dort nirgends.
- Einstellungen, „Schon zur Seite gelegt“: zeigt den echten Stand, z. B. −319,97.
- Monatskarte, „Verteilt“ (`chipOffer()`): kennt B nicht. Sind Polster und Investiert gebucht, die Rücklage aber
  nicht, kann dort schon „Verteilt“ stehen.

## Andere Stellen mit „nötig − vorhanden“ (nur geprüft)

- `pullSuggestion()`: ohne Rate, aber nur noch von Tests genutzt.
- `reserveSummary.lead` und `haveSplit()`: ohne Rate, entscheiden nur, ob schon alles da ist. So gewollt.
- `bigMonthCover()` (Karte „Nächster großer Monat“): zieht die Raten ab.
- `planLegend()` und `planBar()` (Plan): zeigen die Rate als eigenen Teil.
- Analyse: rechnet nicht damit.
