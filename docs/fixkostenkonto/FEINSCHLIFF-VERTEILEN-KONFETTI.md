# Sprint feinschliff-verteilen-konfetti

Basis: main fb44251 (nach PR #78). Keine Rechnung ändert sich, der Golden-Test bleibt identisch.

## 1 · Überschuss-Sheet: Vorschlag klar machen

| Punkt | Umsetzung |
|---|---|
| 1a | Zeilen „In die Rücklage“, „In den Polster“, „Investiert“ (`verteilen.reserve`, `verteilen.cushion`). |
| 1b | Unter dem Betrag, 13 px, `text-ink-soft`: „Vorschlag. Beträge änderbar, der Rest rechnet sich mit.“ (`verteilen-hint`). Das ⓘ der Rücklage (`reserve-pull-info`) ist weg, mit seinen vier Texten `pull.info*`. |
| 1c | Stift-Icon links im Feld (`PencilIcon`, `text-ink-mute`, aria-hidden). Ein Tippen in die Zeile (nicht auf Haken oder Knopf) setzt den Cursor ins Feld. Feld 160 px breit. |
| 1d | `sheetChanged()` (src/lib/verteilen.ts): ein Feld ist „geändert“, wenn der getippte Betrag vom Vorschlag abweicht (das andere Feld bleibt, wie es ist). Dann rechts unter dem Feld „geändert · zurücksetzen“; „zurücksetzen“ löscht das Getippte, der Vorschlag ist wieder da. Investiert rechnet live mit (unverändert). |
| 1e | `sheetShares(d, checked)`: nur angehakte oder gebuchte Zeilen färben den Balken. Ohne Haken ist er leer. |

## 2 · Feier „Monat erledigt“ immer sichtbar

| Punkt | Umsetzung |
|---|---|
| 2a | `FeierHost` (src/components/FeierHost.tsx) in App.tsx, für jeden Bildschirm. Grundlage `feierDone(ringFigures(monthItems(ds, aktiv)))`: alle Rechnungen und der Vermögensaufbau aus dem Netto, wie „x von n“ in der Ringmitte. Auslöser `feierLive()`: der aktive Monat wechselt von offen zu alle bezahlt, nach einem Haken (`tickSignal`), egal wo abgehakt wurde (Liste, Bearbeiten-Dialog). |
| 2b | Overlay `.feier-overlay`: `position: fixed; inset: 0; z-index: 35; pointer-events: none` – über Inhalt und Tab-Leiste, unter Sheets (40) und Toasts (50). Dieselben Erbsen in Token-Farben, 70 (iPhone SE: 48), ca. 1,8 s (`FEIER_MS`), danach weg. Dazu der Toast „{Monat} erledigt ✓“ (3 s). |
| 2c | Jeder neue Wechsel auf „alle bezahlt“, auch nach Haken weg und wieder dran. Nie beim Öffnen der App, nie ohne Haken (Import), nie bei einem neuen aktiven Monat, nie in einem anderen Monat. |
| 2d | „Bewegung reduzieren“: kein Overlay, nur der Toast. |
| 2e | Die ruhenden Erbsen am unteren Rand der Karte bleiben. Sie fallen dort nicht mehr (das Fallen ist jetzt das Overlay). Der Haken im Hero springt weiter einmal. |

`celebratedMonths` wird weiter geschrieben (Datenformat unverändert), steuert aber das Overlay nicht.

## Texte

Neu:
- „In die Rücklage“ (3 Wörter)
- „In den Polster“ (3)
- „Vorschlag. Beträge änderbar, der Rest rechnet sich mit.“ (8)
- „geändert“ (1), „zurücksetzen“ (1), Screenreader: „Auf den Vorschlag zurücksetzen“ (4)
- „{Monat} erledigt ✓“ (2)

Entfernt:
- „Rücklage“ (1) und „Polster“ (1) als Zeilennamen
- ⓘ „Rücklage vorziehen“ (2), „Erklärung: Rücklage vorziehen“ (3), „Bis {Monat} fehlen {Betrag}. Das legst du jetzt vor.“ (9), „Spätere Gehälter brauchen dann weniger.“ (5)

## Tests

- Unit: src/lib/feinschliff-verteilen-konfetti.test.ts (Auslöser, Ringmitte, Erbsen, Balken, geändert).
- E2E: e2e/feinschliff-verteilen-konfetti.spec.ts, 6 Viewports × hell/dunkel.
- Angepasst (das Fallen ist jetzt das Overlay): feier, monat-feinschliff, monat-verdichtet, alle-monate-gleich, hero-donut, perf (Feier-Messung am Overlay).

Screenshots: docs/screenshots/feinschliff-verteilen-konfetti/. „00-vorher-*“ sind die Sheet-Bilder von main fb44251.
