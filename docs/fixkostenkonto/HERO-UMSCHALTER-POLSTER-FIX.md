# hero-umschalter-polster-fix – Protokoll

Sprint: Umschalter „Überschuss | Zu zahlen“ im Hero, Polster-Verlauf mit echten Daten. Basis: main `ebab025`
(nach #86). Rechnung unverändert: keine Rechenfunktion, kein cushionMoves, kein Dexie-Feld, kein Export-Feld.

## 1. Hero: Umschalter

- Unter der Zahl zwei Pillen (13 px): „Überschuss“ und „Zu zahlen“. Sie ersetzen das Label „Überschuss“.
- Trefferfläche je Knopf 44 px hoch, `aria-pressed` gesetzt, Gruppe „Ansicht der großen Zahl“.
- Die Zahl ist ein Knopf: Antippen wechselt die Ansicht.
- Nebenzeile 13 px, gedämpft:
  - Überschuss: „bleibt nach allem übrig“, negativ „fehlt“
  - Zu zahlen: „zu zahlen, davon € {VA} Vermögensaufbau“, ohne Vermögensaufbau nur „zu zahlen“
- Zu zahlen = `ringFigures` (#71): alle Rechnungen (direkt und aus der Rücklage) plus Vermögensaufbau vom Netto.
  Neu ist nur `toPay()`, eine Sicht auf diese Werte. Nichts wird neu gerechnet.
- Im Modus „Zu zahlen“ sind Spielgeld und Überschuss im Halbkreis blass (Deckkraft 0,2). Legende unverändert.
- Gilt für aktiven, vergangenen und künftigen Monat.
- Gemerkt in localStorage `erbse.heroModus` (nur „pay“ wird gespeichert). Standard „Überschuss“.
  Kein Dexie-Feld, nicht im Export.
- Wechsel ohne Layout-Sprung (E2E prüft die Kartenhöhe). Übergang 150–180 ms, bei „Bewegung reduzieren“ keiner.

Werte mit marc-dez-2026 (wie erwartet, keine Abweichung):

| Monat | Überschuss | Zu zahlen | davon Vermögensaufbau |
|---|---|---|---|
| Dezember 2026 | € 3.492,19 | € 5.594 (4.430 + 349 + 815) | € 815 |
| Jänner 2027 | € 13,81 | € 4.826 (3.137 + 889 + 800) | € 800 |

## 2. Polster-Verlauf

Ursache „€ 0 am Start“: `polsterLine` begann beim Stand vor dem ersten Eintrag im Zeitraum. Lag der
Start-Eintrag selbst im Zeitraum, war das € 0, und die Linie sprang von null hoch. Die Achse begann bei
95 % des kleinsten Werts, mit dem 0-Start also bei 0. Damit war die Stufe am 21.12. nur wenige Pixel hoch und lag
genau am rechten Rand unter dem Endpunkt.

- a) Startwert: Ist der erste Eintrag ein Start- oder Korrektur-Eintrag im Zeitraum, beginnt die Linie bei
  seinem Tageswert. Sonst beim Stand vor dem ersten Eintrag im Zeitraum. € 0 nur, wenn der Polster auf 0 stand.
- b) Achse (`polsterAxis`): unten kleinster Wert − 10 % der Spanne, oben max(größter Wert, Ziel) + 5 % der Spanne.
  Ziellinie bleibt sichtbar.
- c) Eine Stufe je Tag; mehrere Einträge am selben Tag sind eine Stufe. Die Tage enden 14 px vor dem Rand, so
  bleibt die Stufe von heute sichtbar. Die Linie endet auf Höhe des Stands, der Endpunkt liegt auf ihr.
- d) Die Startbeschriftung zeigt den Startwert.

Mit marc-dez-2026 plus zwei Entnahmen am 21.12. (−€ 1.111, −€ 210): Start € 19.000 am 1.10., Stufe am 30.11.
auf € 19.423, eine Stufe am 21.12. auf € 18.102.

## 3. Tests

- Neu `src/lib/hero-umschalter-polster-fix.test.ts`:
  - Zu zahlen Dezember 5.594 / Jänner 4.826, Nebenzeilen
  - ohne Vermögensaufbau nur „zu zahlen“
  - Modus gemerkt, Standard „Überschuss“, ohne localStorage kein Fehler
  - Polster erfunden: Start 14.000, zwei Einzahlungen, zwei Entnahmen am letzten Tag →
    Start 14.000, Endpunkt = Stand, Achse unten > 0; dazu Anfang vor dem Zeitraum, Korrektur als Anfang, Stand 0
- `grafiken.test`: marc-dez-2026 beginnt bei € 19.000 am 1.10.
- `contrast-grafiken.test`: Umschalter und Nebenzeile auf dem Hero-Glas (Werte unten).
- Neu `e2e/hero-umschalter-polster-fix.spec.ts`: Knopf und Zahl wechseln, aria-pressed, blasse Segmente,
  Neuladen behält die Wahl, Jänner-Werte, Polster-Verlauf; Screenshots.
- Angepasst: `hero-halbkreis`, `hero-halbkreis-fehlt`, `aufraeumen-1`, `redesign-2-grafiken`
  (Nebenzeile jetzt „bleibt nach allem übrig“, liegt unter dem Bogen).

Kontrast (hell / dunkel), auf dem Hero-Glas:

| Was | hell | dunkel | Grenze |
|---|---|---|---|
| Umschalter gewählt (`--c-control-on`) | 16,44 | 14,00 | 3 |
| Umschalter Rand (`--c-control-edge`) | 3,40 | 4,30 | 3 |
| Text gewählt (`--c-on-control` auf `--c-control-on`) | 16,89 | 16,65 | 4,5 |
| Text / Nebenzeile (`--c-ink-soft`) | 7,10 | 7,68 | 4,5 |
| Zahl (`--c-ink`) | 16,44 | 14,00 | 4,5 |

Blasse Segmente gelten als bewusst gedämpft und werden nicht gemessen.

## 4. Prüfung

- `npm run test:schnell` (Fix-Commit, 1 Lauf, keine Wiederholung): grün, 82 bestanden, 0 Fehler, 74 übersprungen,
  **12,0 min** (vitest 93 Dateien, 2425 Tests; Playwright 11,0 min). Specs: kern, aufraeumen-1, hero-halbkreis,
  hero-umschalter-polster-fix, pruef-aufraeumen-3, redesign-2-grafiken.
  - Erster Lauf (8,8 min) war rot: Drei Specs suchten die Nebenzeile innerhalb von `hero-half`. Sie sitzt jetzt
    unter dem Bogen. Specs angepasst, dann der Lauf oben.
- Golden identisch: keine Golden-, Fixture- oder `src/db`-Datei geändert. Golden-Tests, Kopplung #78
  (`ruecklage-gekoppelt`), Migrationen und Token-/Kontrasttests: 42 Dateien, 1167 Tests grün.
- `npm run build` sauber: check-colors, check-print-glass, check-glass-layers, check-bundle.
- Screenshots `docs/screenshots/hero-umschalter-polster-fix/`: hell/dunkel × iphone-pro-max, ipad-pro, desktop;
  je Hero Überschuss, Hero Zu zahlen, Polster-Sheet (18 Dateien).

## 5. Manuell (Marc)

Safari auf fixkosten.netlify.app, vorher frische Sicherung importieren.

- iPhone, Dezember: „Zu zahlen“ → € 5.594, „davon € 815 Vermögensaufbau“, Spielgeld und Überschuss blass
- Zahl antippen → € 3.492,19; App neu laden → die letzte Ansicht bleibt
- iPhone, Polster: Linie startet nicht bei € 0, Stufe am 21.12. sichtbar, Endpunkt € 18.102
- iPad und Desktop: Umschalter erreichbar, nichts abgeschnitten
