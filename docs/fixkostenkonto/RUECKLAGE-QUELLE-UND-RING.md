# Sprint rücklage-quelle-und-ring

Nur erfundene Testdaten: `tests/fixtures/quelle.ts` (Dezember-Fall), `tests/fixtures/ring.ts`.
Dexie wird auf Version 6 angehoben. Die Migration schreibt nichts um.

## Wo „Bezahlt aus“ liegt

| Ort | Feld | Wann |
|---|---|---|
| Position | `paidFromIn: { [Monat]: 'reserve' \| 'direct' }` | Nur wenn der Monat vom Standard abweicht |
| Zahlung (Haken) | `paidFrom` | Wird beim Abhaken aus der Position übernommen |
| Einmalige Zahlung | `paidFrom` | Nur wenn abweichend |

Fehlt das Feld, gilt das Konto der Position wie bisher.
„Zurück auf Standard“ löscht den Eintrag. Danach sind die Daten wie vor dem Sprint.

Rechnung: `accountIn()` in `calc.ts`. `onKonto()` und `monthEntries()` nutzen es.
monthPlan, Kontostand, Dauerauftrag und reserveSummary folgen damit automatisch.
Im aktiven Monat bleibt ① gleich. Erst spätere Gehälter planen mit der neuen Quelle.

## Offene Positionen

Umgesetzt, kein STOPP nötig. Eine offene Position plant im Monat mit der gewählten Quelle.

## Vorziehen „Rücklage +€ X“

`KontoSettings.reservePulls: { id, period, amount (Cent), at }[]`.
Wirkt wie eine bestätigte Überweisung: ① +X, Übrig −X, Topf +X.
Vorbelegt: min(Überschuss, fehlt bis H). Rückgängig löscht den Eintrag.

## Nächster großer Monat

`bigMonthCover()` in `reserveSummary.ts`: Topf, dann ① dieses und jedes geplanten Gehalts bis zur Fälligkeit.
Eine Rate zählt höchstens mit ihrem Gehalt. Ein Dauerauftrag über dem Gehalt geht nicht durch.
Rot nur, wenn selbst das nicht reicht. Dann mit genau dieser Differenz.

## Ringmitte

Zählt alle Rechnungen plus Vermögensaufbau vom Netto.
Künftiger Monat ohne Haken: „€ X GEPLANT · davon € Y VERMÖGENSAUFBAU“, kein Fortschrittsbogen.

## Tests

- `src/lib/ruecklageQuelle.test.ts`: Punkte 1, 2, 3 und 6 mit den Beispielzahlen.
- `src/db/v6.test.ts`: Migration v5 → v6, gleiche Beträge, Export/Import mit und ohne neue Felder.
- `src/lib/ringMitte.test.ts`: Ringmitte, Jänner geplant, Segmentmitte.
- `e2e/ruecklage-quelle.spec.ts`: alle Abläufe auf 6 Viewports × hell/dunkel.

## Screenshots

`docs/screenshots/ruecklage-quelle-und-ring/`, je Viewport und Farbschema:
- `bearbeiten-vorher` / `bearbeiten`: Dialog vor und nach „Direkt“
- `ueberschuss-vorher` / `ueberschuss`: „Rücklage +€ 1.255,19“ vor und nach dem Bestätigen
- `segment-vorher` / `segment`: Hero ohne und mit gewähltem Segment
- `hero-dezember`, `hero-jaenner`: Ringmitte Dezember und Jänner (geplant)
