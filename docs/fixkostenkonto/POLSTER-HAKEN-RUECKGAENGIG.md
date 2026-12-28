# polster-haken-rueckgaengig

## Rücklage-Bestätigung zurücknehmen

- Bisher gab es dafür nirgends ein „Rückgängig“. Der Knopf verschwand, sobald der Monat bestätigt war.
- Das „Rückgängig“ im Überschuss-Sheet nimmt nur Extra-Buchungen zurück (`reservePulls`). #89 betraf nur diese Zeilen.
- Neu: `undoMonthCheck()` entfernt die Bestätigung des aktiven Monats, sonst nichts.

## „Geht in den Polster“

- Position: `toCushion?: true`. Polster-Bewegung: `tick?: { positionId, period, name }`. Dexie v7, nur additiv.
- `name` ist der Name beim Buchen. Er wird nur gezeigt, wenn die Position gelöscht ist.
- `markPaid`, `updatePayment`, `removePayment`, `restorePayment`, `setMonthAmount` schreiben Haken und Bewegung zusammen.
- Meilensteine gelten durch einen Haken nicht als gefeiert. Er feiert sie nicht.

## „Bis März alles da“

- Absicht, nichts geändert. `reserveSummary.horizon` ist mindestens der laufende Monat plus zwei.
- Jänner aktiv → März. Länger nur bei einer späteren Zahlung ab Höhe der Rate.

## Tests

- `src/db/polster-haken-rueckgaengig.test.ts`: Beispiele 1e, 1f, 3l, Doppeltippen, alter Haken, Betrag 0, v6 → v7, Export und Import.
- `e2e/polster-haken-rueckgaengig.spec.ts` (@kern): beide Abläufe, hell und dunkel. Bilder in `docs/screenshots/polster-haken-rueckgaengig/`.
