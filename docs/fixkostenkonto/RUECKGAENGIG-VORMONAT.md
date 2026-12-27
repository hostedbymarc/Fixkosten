# rueckgaengig-vormonat

Keine Rechenfunktion, kein Schema, kein Export geändert.

## „Rückgängig“ im vergangenen Monat

- Im Sheet „{Monat}-Überschuss“ haben Polster und Investiert jetzt auch im vergangenen Monat „Rückgängig“.
- Es sind dieselben Aktionen wie im aktiven Monat: `undoCushion` und `setInvested(…, null)`.
- Der Polster-Eintrag des Monats und seine Differenzen gehen zurück. Andere Einträge bleiben, auch spätere.
- Ein gefeiertes Polster-Ziel bleibt gefeiert, wie im aktiven Monat.
- Eine gebuchte Rücklage bleibt im vergangenen Monat fest, ohne „Rückgängig“.
- Nicht betroffen: ein fehlender Betrag, der aus dem Polster kam (`CushionSplit`). Dort gilt „Rückgängig“ weiter nur im aktiven Monat.

## Plan-Satz „Gleichmäßig“

`evenReason()` in `src/lib/planLegend.ts`:

| Fall | Satz |
|---|---|
| genau ein Zwölftel | Jeden Monat gleich viel, ein Zwölftel der nächsten 12 Monate. |
| höhere Rate wegen eines knappen Monats | Etwas mehr, damit es bis {Monat} reicht. |
| nur per „Überschuss verteilen“ erhöht | kein Satz |

## Testdaten

Der Dezember in `marc-jan-2027` hatte vereinfachte Beträge und einen Überschuss von € 4.780,19.
Er trägt jetzt die Beträge aus `marc-dez-2026` und ergibt € 3.492,19. Ab Jänner ist alles gleich.
