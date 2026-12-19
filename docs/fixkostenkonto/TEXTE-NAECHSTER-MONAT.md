# texte-naechster-monat

Zwei Anzeigefehler. Die Rechnung bleibt gleich: `monthCard()`, `monthPlan()`, `reserveSummary()` und
`bigMonthCover()` liefern dieselben Ergebnisse. Golden-Tests unverändert.

## 1. Karte „Nächster großer Monat“

Fehler: Die Karte zeigte fest die 2 größten Zahlungen (`bigMonth.top`), die Summe aber über alle.
Jänner: Steuerberater 840,00 und Entgelt Depot 35,00, Summe 889,00 – Entgelt Konto 14,00 fehlte.

Neu (`src/lib/bigMonthRows.ts`): die Zeilen kommen aus denselben Buchungen wie die Summe (`billsOf`, nur exportiert).

| Zahlungen im Monat | Zeilen |
|---|---|
| 1–4 | alle, nach Betrag absteigend |
| ab 5 | die 3 größten, dazu „+ {n} weitere“ mit der Restsumme |

Die sichtbaren Zeilen ergeben immer genau die Summe oben, in Cent. Unit-Test prüft das für jeden großen Monat
der Golden- und Quelle-Daten. Neuer Text: nur „+ {n} weitere“ (`big.more`).

## 2. Plan → „Zur Seite legen“

Ursache: „Wegen“ nahm H (laufender Monat + 2, also Februar), „Danach“ das ① des ersten Gehalts nach H (März, € 0).

Neu (`setReason` in `src/lib/reserveSummary.ts`, ersetzt `afterHorizon`):

- „Wegen {M}“: M = Fälligkeitsmonat der spätesten Zahlung in „Wofür?“.
- „Danach ca. € {X}“: X = ① des nächsten Gehalts laut `monthPlan()`, auf ganze Euro gerundet (kaufmännisch).
- X = 0 und keine offene Zahlung nach M im Plan → kein „Danach …“.
- Gilt für „Gleichmäßig“ und „Bei Fälligkeit“.

| Fall | Daten | Ergebnis |
|---|---|---|
| d | Bei Fälligkeit, da 500, Jänner 800 + 50, Februar 600 | 350,00 · „Wegen Jänner. Danach ca. € 600.“ |
| e | wie d, ohne Februar | 350,00 · „Wegen Jänner.“ |
| f | Gleichmäßig, Daten aus d | 829,16 · „Wofür?“ Jänner, Jänner, Februar · ① Jänner-Gehalt 120,84 → „Wegen Februar. Danach ca. € 121.“ |

Hinweis „Gleichmäßig“: „Wofür?“ listet dort alle offenen Zahlungen der 12 Plan-Monate. M ist dann die letzte
davon. Im Quelle-Fall heißt es „Wegen Dezember.“ (Dezember 2027). `aufraeumen-1.spec` erwartet das jetzt.

## Tests

- `src/lib/texte-naechster-monat.test.ts`: a–f, 4 und 5 Zahlungen, Rundung, X = 0 mit späterer Zahlung,
  Summe = Zeilen für alle großen Monate, Fall vom Gerät (`tests/fixtures/naechster-monat.ts`, nachgebaut, erfunden).
- `src/lib/aufraeumen.test.ts`: A auf die neue Regel umgestellt.
- `e2e/texte-naechster-monat.spec.ts`: iPhone 15, iPad hoch/quer, Desktop 1440 – Karte 840 · 35 · 14 = 889,
  nichts abgeschnitten; „Plan ansehen“ → 149,19 „Wegen Jänner. Danach ca. € 686.“
- Screenshots: `docs/screenshots/texte-naechster-monat/{gerät}-{karte|zur-seite-legen}-{vorher|nachher}.jpg`
  (vorher mit dem Code von main 36f65ff).
