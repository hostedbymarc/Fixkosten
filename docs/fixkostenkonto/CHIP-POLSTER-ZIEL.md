# Sprint chip-polster-ziel

Zwei Nachfragen zu #75. Kein neues Schema, keine Rechenänderung, keine neuen Texte.

## 1. Wo setzt man das Polster-Ziel ohne den Chip „Polster festlegen ›“?

Der alte Chip erschien bei: Konto an, kein Polster-Ziel, positiver Überschuss, Monat noch nicht bestätigt.
Er öffnete „Dein Polster“ beim Monat.

Der Weg fehlt nicht. Ohne Ziel gibt es drei Einstiege:

| Einstieg | wann sichtbar |
|---|---|
| Kachel „Dein Polster“ unter der Monatskarte: „Leg dein Polster-Ziel fest ›“ | aktiver Monat, sobald das Konto eingerichtet ist |
| Chip „Verteilen ›“ auf der Monatskarte | positiver Überschuss |
| Einstellungen → „Polster ›“ | immer mit Konto |

Alle öffnen „Dein Polster“. Ohne Ziel ist „Ziel & Regel“ dort schon offen, mit dem Feld für das Ziel.
Der Chip wird deshalb nicht wiederhergestellt.

Test: `e2e/chip-polster-ziel.spec.ts` – leere Datenbank → Onboarding → Konto → Kachel → Ziel € 5.000.

## 2. Import-Toast verdeckt keine Bedienelemente

- Platz: unverändert direkt über der Tab-Leiste (Desktop: unten in der Inhaltsspalte).
- Tippen oder Wischen schließt jeden Toast. Ein halb abgebrochenes Wischen federt zurück.
- „Sicherung importiert“ steht höchstens 4 s (vorher 8 s).
- Öffnet sich ein Sheet, schließt ein schon stehender Toast. So liegt er nie über den Knöpfen des Sheets.
  Ein Toast, der mit dem Sheet im selben Tipp kommt (unter 300 ms), bleibt.
- Der Workaround aus #75 in `plan-optionen.spec.ts` ist entfernt. Der Test ist wieder wie vor #75.

Test: `e2e/chip-polster-ziel.spec.ts` – Lage über der Tab-Leiste, Tippen, Wischen, ≤ 4 s, Sheet öffnet → Toast weg,
„Wie?“ im Plan sofort klickbar.
