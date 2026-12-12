# Sprint verteilen-sheet

Der Überschuss bekommt ein eigenes Sheet. „Dein Polster“ wird schlanker.
Kein neues Schema. Rechenfunktionen und Golden-Test unverändert.

## Sheet „{Monat}-Überschuss“ (Screen 17)

- Der Chip „Verteilen ›“ öffnet `VerteilenSheet` (`src/components/konto/VerteilenSheet.tsx`).
- Kopf: Betrag groß, Balken in drei Farben, Punkt je Zeile.
- Drei Zeilen mit Haken (44 × 44 px, `role="checkbox"`): Rücklage, Polster, Investiert.
- Beim Öffnen ist nichts angehakt. Tippen ins Feld hakt die Zeile an.
- Knopf „{n} buchen“. Bei n = 0: „Nichts ausgewählt“, deaktiviert.
- Gebucht wird nur Angehaktes, in einer Transaktion (`bookSurplus`).
- Gebuchte Zeile: Haken fest, Betrag ohne Feld, „✓ Gebucht“, „Rückgängig“.
- Rückgängig je Zeile, nur im aktiven Monat:
  - Rücklage → `undoReserve` (nur reservePulls des Monats)
  - Polster → `undoCushion` (nur `m-JJJJ-MM` und `-diff`)
  - Investiert → `setInvested(null)`
- Vergangene Monate: „✓ Gebucht“ ohne Rückgängig. Rücklage dort nicht neu angeboten (E5).
- Chip „✓ Verteilt ›“, sobald keine offene Zeile > 0 bleibt.
- Der alte Schalter „investiert“ ist weg.

Logik: `sheetDraft`, `bookedOf`, `sheetMissing`, `chipOffer` in `src/lib/verteilen.ts`.

## „Dein Polster“ (Screen 18)

- Kein Verteilen-Block mehr.
- Reihenfolge: Kopfkarte · „+ Einzahlen / − Entnehmen“ · „Damit zahlst du“ · „Ziel & Regel“ · Verlauf.
- „Korrigieren“ neben dem Stand öffnet „Aktueller Stand“. Speichert nur bei Enter/Speichern.
- „Ziel & Regel“: nur Ziel und Regel. Zeile: „€ 20.000 · Alles in den Polster“.
- Verlauf → Eintrag → „Eintrag löschen“ (rot umrandet, Papierkorb):
  - nur für Einzahlen/Entnehmen und `…-diff`
  - Start, Korrektur, `m-JJJJ-MM`: ⓘ „Über Korrigieren bzw. im Überschuss-Sheet änderbar.“
  - Rückfrage „Eintrag löschen? Polster danach € X.“
  - Stand < 0: „Geht nicht: Stand würde negativ.“
  - danach Toast mit „Rückgängig“ (5 s)
- „− Entnehmen“ startet mit „Vom Gehalt“ aus.
- `PlanCushionLine` entfernt.

## Golden-Beispiele (Dezember, erfunden)

| Fall | Topf | Polster | Übrig Dez | ① Dez | ① Jän | Jän | Feb | Investiert |
|---|---|---|---|---|---|---|---|---|
| Start | 1.001,81 | 19.423,12 | 3.592,19 | 859,81 | 627,60 | 4.069,40 | 4.039,40 | 3.592,19 |
| Rücklage 500 | 1.501,81 | 19.423,12 | 3.092,19 | 1.359,81 | 377,60 | 4.319,40 | 4.289,40 | 3.092,19 |
| Rücklage 1.255,19 + Polster 576,88 | 2.257,00 | 20.000,00 | 2.337,00 | 2.115,00 | 200,34 | 4.496,66 | 4.466,66 | 1.760,12 |
| dann nur Polster zurück | 2.257,00 | 19.423,12 | 2.337,00 | | | | | |

Tests: `src/db/verteilen-sheet.test.ts` (alle Zahlen), `e2e/verteilen-sheet.spec.ts` (Browser).

## Screenshots

`docs/screenshots/verteilen-sheet/`, je Viewport × hell/dunkel:

- `0-vorher-im-polster`, `0-vorher-verteilt` – Stand auf main (früher aufraeumen-2)
- `1-leer`, `2-angehakt`, `3-gebucht` – das neue Sheet
- `4-polster` – „Dein Polster“ ohne Verteilen-Block
- `5-loeschen-frage` – Rückfrage „Eintrag löschen?“

## Hinweis Tab-Reihenfolge

Rücklage: Haken → ⓘ → Feld. Das ⓘ bleibt per Tastatur erreichbar.
