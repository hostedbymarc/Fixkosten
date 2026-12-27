# haken-ueberschuss-sheet

Nur Optik. Keine Rechenfunktion, kein Schema, kein Export geändert.

## Fehler

Gesetzte Haken im Sheet „{Monat}-Überschuss“ waren seit #86 volle Quadrate ohne Häkchen.
Das Kästchen nutzte `.btn-primary`. Die Klasse bringt 44 px Mindesthöhe und 20 px Innenabstand mit.

## Fix

`VerteilenSheet.tsx`: `bg-btn text-btn-on` statt `btn-primary`.
Kästchen 26 × 26 px, Häkchen 14 × 14 px, Tippfläche weiter 44 × 44 px.

## Weitere Stellen

Alle Verwendungen von `btn-primary`, `btn-outline` und `btn-text` geprüft, auch über Konstanten.
Alle anderen sitzen auf Knöpfen mit Text. Kein weiteres Kästchen, kein Icon-Knopf betroffen.

`.btn-*` ist nur für Knöpfe mit Text gedacht. Für Kästchen die Farbklassen nehmen.

## Test

`e2e/haken-ueberschuss-sheet.spec.ts` misst Kästchen, Häkchen, Tippfläche und Kontrast für alle drei Zeilen.
Dazu wird jede Zeile einzeln gebucht. Daten: `marc-jan-2027` mit € 1.000 mehr Dezember-Gehalt.
