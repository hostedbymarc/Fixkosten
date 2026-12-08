# Sprint chip-verteilt

Zwei Punkte nach PR #74. Kein neues Schema, keine Rechenänderung.

## 1. Chip auf der Monatskarte

| Überschuss | Chip |
|---|---|
| positiv, noch nicht verteilt | „Verteilen ›“ (ohne Betrag, der Überschuss steht links daneben) |
| verteilt | „✓ Verteilt“ |
| negativ | „€ X aus dem Polster ›“ (unverändert) |
| negativ, schon genommen | kein Chip (unverändert) |

„Verteilt“ heißt: „Verteilen“ ist gebucht (Rücklage des aktiven Monats oder Polster).
Gibt es nichts zu buchen (keine Rücklage offen, Polster voll oder ohne Ziel), zählt „investiert“.
Spätere Monate zeigen nie „✓ Verteilt“. Der Chip öffnet weiter „Dein Polster“ beim Monat.
Logik: `chipOffer()` in `src/lib/verteilen.ts`. Tests: `src/db/chip-verteilt.test.ts`.

Entfernte Texte: „{betrag} in den Polster“, „Polster festlegen“.
Neue Texte: „Verteilen“, „Verteilt“.

## 2. Wackler `spielgeld-pille-rechenfehler`

- PR #74 berührt die Datei nicht. In ihrem Importbaum (21 Dateien) war nur `kontoTexts.ts` geändert, nur Texte.
- Zufall: nein. Die Zustände kommen aus einem gesäten Generator (mulberry32), jeder Lauf ist gleich.
- Gemeinsamer Zustand: nein. Jeder Test baut seinen Datensatz selbst, keine Datenbank, keine Uhr.
- Zeit: ja. 600 Zustände × `monthPlan` (≈ 6 ms je Aufruf, meist date-fns `format`/`parse`) = 3–4 s.
  vitest bricht nach 5 s ab. Laufen alle Testdateien parallel, reicht das manchmal nicht.
- Fix: Die Property-Tests haben eine eigene Grenze von 30 s. Die Arbeit ist fest; ein Hänger bleibt ein Fehler.
- Kein anderer Unit-Test liegt nah an 5 s (nächster: 1,7 s).

## 3. Wackler `plan-optionen.spec:185` (im Beweislauf 23 gefunden)

- Rot in Lauf 23, desktop 4/5. Steht schon dreimal in `WACKLER.md`.
- Ursache: Der Toast „Sicherung importiert“ steht 8 s und hat kein Schließen.
  Er liegt über `plan-how-toggle`. Der Klick wartet still, bis er weg ist.
- Der Test importiert zweimal. Das kostet bis zu 16 s von 30 s.
- Fix nur im Test: ausdrücklich auf das Verschwinden warten, eigene Grenze 60 s.
- Nachweis: 20× einzeln unter Last grün (vorher 3/3 Branch, 2/2 main rot).
- In der App unverändert: Der Toast verdeckt im Plan 8 s den Knopf „Wie?“.
