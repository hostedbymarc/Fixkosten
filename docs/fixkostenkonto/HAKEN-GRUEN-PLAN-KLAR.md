# haken-gruen-plan-klar

Der Erbsen-Haken im Grün des Balkens „x von n bezahlt“, dazu vier Anzeigen nach dem Monatswechsel.
Keine Rechenfunktion, kein Datenbankfeld und kein Export-Format geändert.

## Testdaten

`tests/fixtures/marc-jan-2027.ts`, nachgebaut mit erfundenen Positionen. `marc-dez-2026` ist unverändert.
Alle Erwartungen stimmten mit dem Code vor der Änderung auf den Cent:
Rate 187,99 · Überschuss +41,01 / +1.601,34 / −1.398,66 · Zu zahlen 4.006 · Rücklage 350,79 (Februar) und 739,89 (Dezember 2027).

## Haken

- `--check-pea` = `--hero-progress`. Dazu die Stufen `--check-pea-hi`, `-mid` und `-lo` in `tokens.css`.
- Verlauf, Glanzpunkt, Kante, Schatten, Größe und Animation kommen weiter aus `.pea`.
- Hell sind die zwei hellen Stufen satter: 50 % und 9 % Weiß statt 58 % und 24 %.
  Mit den alten Anteilen hätte das weiße Häkchen an der hellsten Stelle nur 2,48:1. Vor dem Sprint waren es dort 2,80:1.
- Häkchenfarbe unverändert: hell weiß, dunkel fast schwarz.

| | hell | dunkel |
|---|---|---|
| Häkchen auf der Erbse, schlechteste Stelle | 3,06:1 | 10,02:1 |
| Erbse auf der Karte | 4,06:1 | 7,45:1 |
| „mit … geplant“ im Sheet | 7,00:1 | 8,48:1 |

Gerechnet aus `tokens.css`, Test in `src/lib/haken-gruen-plan-klar.test.ts`.

## Plan „Gleichmäßig“

- Ursache: `reserveSummary().bar.fresh` ist auf den Rest gedeckelt, der bis zum Horizont fehlt (765 − 739,81 = 25,19).
- `planBar()` zeigt in „Gleichmäßig“ die ganze Rate. Der gestrichelte Teil folgt nur, wenn beides zusammen nicht reicht.
- Die Summe der Legende kann dadurch über „nötig“ liegen.
- „Etwas mehr …“ nennt den ersten Monat, der mit einem Zwölftel zu knapp wäre (`kontoState.gapFrom`).
- „Bei Fälligkeit“ und „Eigene“ sind unverändert.

## 12 Säulen

- Ursache: `irregularYear()` las `monthPlan().months`. Solange die Rücklage des aktiven Monats offen ist, beginnt der
  Plan mit dem aktiven Monat. Danach bleiben nur 11 Monate.
- Jetzt liest sie 12 Monate direkt aus `billsOf()`, derselben Quelle wie `monthPlan()`.

## Statuszeile im vergangenen Monat

- Ursache: `DeinMonatCard` suchte die Bestätigung nur, wenn der gezeigte Monat der aktive war.
  Gespeichert war sie weiter (`checks`). Jetzt gilt sie für den gezeigten Monat.

## Geprüft, nicht geändert: „Überschuss verteilen“ im vergangenen Monat

Dezember 2026 geöffnet am 27.12.2026, Jänner aktiv, Überschuss € 4.780,19:

- Das Sheet zeigt Polster (€ 577) und Investiert (€ 4.203,19). Die Zeile Rücklage fehlt, es gibt sie nur im aktiven Monat.
- Buchen schreibt beides unter Dezember. Der Polster steigt sofort, der Eintrag trägt das heutige Datum.
- „Rückgängig“ fehlt danach, es gibt es nur im aktiven Monat. Auch im Verlauf lässt sich dieser Eintrag nicht löschen.
- Der Knopf zeigt danach „Verteilt“. Rücklage, Anker und Jänner-Buchungen bleiben unberührt.
