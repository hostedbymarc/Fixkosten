# Sprint fix-investiert-rest

Basis: main 9d83c88 (nach PR #79). Kein Schema, bleibt v6. Golden-Test identisch.

## Fehler (Gerät, 15.12.)

Dezember: Überschuss 3.492,19, „In die Rücklage“ 1.255,19, „In den Polster“ 576,88.

- Nichts angehakt → Investiert 3.492,19. Falsch.
- Beide angehakt → Investiert 1.660,12. Richtig, aber nur zufällig.

Ursache: `sheetDraft()` zog nur angehakte oder gebuchte Zeilen ab.

## Neue Regel (src/lib/verteilen.ts, `sheetDraft`)

Investiert = Überschuss − Betrag Rücklage − Betrag Polster, in Cent, nie unter 0.

- Betrag einer Zeile: gebucht → gebuchter Betrag, sonst der Feldwert (Vorschlag oder getippt).
- Die Haken zählen nicht mehr mit.
- Investiert gebucht → die Zeile zeigt den gebuchten Betrag und rechnet nicht mehr mit.
- Gebucht wird genau der angezeigte Wert (`bookSurplus` mit `d.invested.amount`, unverändert).
- Haken steuern weiter nur „{n} buchen“ und den Balken (wie #79).
- Der Chip („Verteilen ›“ / „✓ Verteilt ›“) ist unverändert.

Keine neuen Texte, keine neuen Elemente.

## Zahlenbeispiele (src/db/fix-investiert-rest.test.ts)

Ausgangslage rekonstruiert aus tests/fixtures/quelle.ts („Gleichmäßig“, Gehalt 7.615,00, Polster 19.423,12 von 20.000,00).

| Fall | Investiert |
|---|---|
| a) nichts angehakt | 1.660,12 |
| b) nur Polster angehakt | 1.660,12 |
| c) Polster 500,00, nichts angehakt | 1.737,00 |
| d) Polster 3.000,00 | 0,00 (siehe Hinweis) |
| e) Rücklage gebucht 1.255,19, Polster offen 576,88 | 1.660,12 |
| f) Rücklage gebucht, Rückgängig, Feld 1.000,00 | 1.915,31 |
| g) Investiert gebucht 1.660,12, dann Polster 500,00 | bleibt 1.660,12 |

Hinweis zu d: Das Polster-Feld ist wie bisher gedeckelt. Höchstens der Rest nach der Rücklage und höchstens, was bis zum Ziel fehlt.
Im Dezember fehlen bis 20.000,00 nur 576,88. Dort wird 3.000,00 zu 576,88, Investiert bleibt 1.660,12.
Der Test d nutzt daher ein Polster weit unter dem Ziel. Dort wird 3.000,00 zu 2.237,00, Investiert 0,00.
Beide Fälle sind getestet. Ein Minus erscheint nie.

## Angepasste Tests (alte Regel)

- src/db/verteilen-sheet.test.ts: Investiert ohne Haken 1.760,12 statt 3.592,19; Rücklage 500 → 2.515,31.
- src/lib/feinschliff-verteilen-konfetti.test.ts: Investiert = Überschuss − Rücklage − Polster.
- e2e/verteilen-sheet.spec.ts, e2e/feinschliff-verteilen-konfetti.spec.ts: dieselben Erwartungen.
- e2e/sparquote.spec.ts: Nach dem Buchen zeigt das Rücklage-Feld wieder den Vorschlag. Vor jedem Investiert-Schritt wird es wieder auf 0 gesetzt.

## E2E und Screenshots

e2e/fix-investiert-rest.spec.ts: iPhone 15, iPad hoch, iPad quer, Desktop 1440.
Nichts angehakt → € 1.660,12; nur Polster angehakt → € 1.660,12; Polster 500 → „geändert · zurücksetzen“, € 1.737,00; zurücksetzen → € 1.660,12.

docs/screenshots/fix-investiert-rest/: `{viewport}-vorher-nichts-angehakt.jpg` (main 9d83c88) und `{viewport}-nachher-nichts-angehakt.jpg`.
