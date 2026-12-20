# fix-nur-monat-anzeige

Ein Betrag nur für einen Monat („Nur {Monat}“) erschien als dauerhafte Änderung. Jetzt heißt er so, wie er ist.
Nur Anzeige. Keine Rechnung, kein Schema, kein neues Feld, kein Export geändert. Golden identisch.

## Erkennen

`setMonthAmount(…, 'only')` speichert keine Markierung. Es legt zwei normale Einträge an: ab M mit X
(`changedOn` M-01) und ab M+1 mit dem Betrag davor (`changedOn` (M+1)-01). Auch das Änderungsprotokoll
vermerkt „nur“ nicht. Darum gilt das Muster (`onlyMonthAt` in `src/lib/onlyMonth.ts`):

- Eintrag ab M mit Betrag X,
- der nächste Eintrag ist ab M+1 mit Betrag A,
- der Eintrag vor M hat ebenfalls A,
- vor M und ab M+1 gleicher Rhythmus (Monate, Tag); der Eintrag ab M hat ihn auch,
- X ≠ A.

Warum das genügt: Genau diese Form schreibt „Nur {Monat}“. Eine echte Änderung kehrt nicht im Folgemonat zum alten
Betrag und Rhythmus zurück. Gibt jemand zwei echte Änderungen so ein, liest Erbse sie als „nur“. Die Anzeige ist dann
trotzdem richtig: der Betrag gilt ja nur diesen einen Monat.

## Anzeige (Monat-Tab, Positionen-Tab, Details der Position)

`changeNote` in `src/lib/onlyMonth.ts`:

| Fall | Text |
|---|---|
| a) angezeigter Monat ist M | „nur im {M}, sonst € {A}“ – ersetzt „statt € … geplant“ und „ab {M+1} € {A}“ |
| a') dazu anders bezahlt als X | „statt € {X} geplant, nur im {M}, sonst € {A}“ |
| b) M in der Zukunft | „im {M} € {X}“; die Rückkehr M+1 wird nicht gezeigt |
| c) echte Änderung | „ab {M} € {X}“ wie bisher (R5: Änderung ohne Wirkung bleibt verborgen) |
| d) mehrere | nur die nächste |
| f) Jahr | im laufenden und nächsten Jahr ohne Jahreszahl, sonst „im Februar 2028 € …“ |

Positionen-Tab: der Betrag rechts bleibt. Das Detail-Sheet einer Position nutzt dieselbe Funktion, damit beide gleich reden.

## Ergebnisse (marc-dez-2026 und erfundene Fälle)

| Fall | Text |
|---|---|
| ETF Sparplan, Dezember, Monat-Tab | nur im Dezember, sonst € 400 |
| ETF Sparplan, Dezember, Positionen-Tab | nur im Dezember, sonst € 400 |
| ETF Sparplan, Jänner | keine Nebenzeile |
| Haushalt, Blick Dezember | im Februar € 2.477,67 |
| Haushalt, Februar | nur im Februar, sonst € 2.478 |
| Haushalt, März | keine Nebenzeile |
| Strom € 64, ab Februar € 70 (erfunden) | ab Februar € 70 |
| nur März € 90, ab Mai € 70 (erfunden), Blick Dezember | im März € 90 |
| dasselbe, Blick April | ab Mai € 70 |
| Chelsea Boots | einmalig am 1.12., statt € 600 geplant (unverändert) |

Nebenbei: Strom in den Golden-Daten (Dezember € 95, sonst € 80) zeigt jetzt „nur im Dezember, sonst € 80“.

## Analyse → „Geplante Änderungen“ (unverändert)

Für das Haushalt-Paar zeigt sie heute zwei geplante Einträge: ab Februar 2027 € 2.478 → € 2.477,67
(−€ 3,96 / Jahr) und ab März 2027 € 2.477,67 → € 2.478 (+€ 3,96 / Jahr). Überschrift „Geplant: € 0 / Jahr“.
ETF Sparplan erscheint dort nicht (Vermögensaufbau, `planChanges` zählt nur Ausgaben).

## Tests

- `src/lib/fix-nur-monat.test.ts`: 15 Tests (Erkennen, alle Fälle oben, Jahr, anders bezahlt).
- `src/lib/pruef-aufraeumen-3.test.ts` und `e2e/pruef-aufraeumen-3.spec.ts`: der ETF-Text aus #83 auf den neuen
  Text gezogen (der Sprint ändert genau ihn).
- `e2e/fix-nur-monat.spec.ts`: Monat-Tab und Positionen-Tab, drei Projekte, Bilder vorher/nachher.

## Lauf test:schnell (ohne Wiederholung, 3 Worker)

| Lauf | Ergebnis | Dauer |
|---|---|---|
| 1 | Unit 2061/2061; Playwright 39 grün, 1 rot (`kern.spec:54` ipad-pro, Timeout 120 s), 2 übersprungen | 4,3 min |
| Wackler-Prüfung | `kern.spec:54` ipad-pro 5× Branch: 0 rot; 5× main: 0 rot; Datei nicht berührt → grün (WACKLER.md) | je 2 min |
| 2 | Unit 2061/2061; Playwright 40 grün, 0 rot, 2 übersprungen | 3,9 min (iphone 3,1 / ipad 3,1 / desktop 1,5 min Testzeit) |

Screenshots: `docs/screenshots/fix-nur-monat-anzeige/{projekt}-{monat|positionen}-{vorher|nachher}.jpg`.
