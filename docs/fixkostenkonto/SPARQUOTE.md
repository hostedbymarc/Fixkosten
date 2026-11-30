# Sparquote

Branch `sparquote` gegen `main` (Basis `83921f8`, nach #65 hero-donut).

Rahmen:
- Datenbankname, Subdomain, Service-Worker-Scope und `start_url` bleiben gleich.
- Es gibt keinen Dexie-Sprung. Neu sind nur zwei additive Felder in den Einstellungen.
- Überschuss, Polster, Plan und die Analyse-Sparquote rechnen unverändert.
- Die Sparquote ist eine reine Sicht (`src/lib/sparquote.ts`, Cent).
- Du-Form, höchstens 12 Wörter je Satz, nur erfundene Testdaten.

## Punkte

| Punkt | erledigt | Beleg |
|---|---|---|
| 1 `cushionMoves[].fromSalary` optional; fehlt es: split → ja, eigene Einzahlung → ja, sonst nein | ✓ | `settings.ts` (Parser behält nur echte Booleans), `fromSalaryOf`; Unit „Standard je Quelle“ |
| 1 `investedConfirmed: { 'YYYY-MM': Cent }` | ✓ | `settings.ts`, `setInvested`; Unit „einmal je Monat, ändern ersetzt“ |
| 1 beides im Export, Import ohne Felder geht | ✓ | Unit „Export und Import“: mit Feldern gleich, ohne Felder wie bisher |
| 2 Zeile unter „Summe = dein Gehalt“, 13 px, gedämpft, Werte hell | ✓ | `DeinMonatCard.tsx` (`dein-monat-sparquote`); E2E Lage und Schriftgröße |
| 2 „Sparquote {Monat} {q1} %“ · „mit Polster und Investiert {q2} %“ nur wenn q2 > q1 | ✓ | Unit „ohne Bestätigungen: nur q1“, „Entnahme größer als Einzahlung: kein q2“; E2E |
| 2 q1 = Vermögensaufbau vom Netto ÷ Netto | ✓ | `monthCard().wealth.total` (nur vom Netto); Unit „Beispiel“ |
| 2 q2 mit Polster vom Gehalt im Zeitraum (− Entnahmen vom Gehalt) und investiert | ✓ | Unit „nur Bewegungen vom Gehalt zählen; Entnahme mindert q2“ |
| 2 eine Nachkommastelle, kaufmännisch; Netto fehlt oder 0 → keine Zeile | ✓ | `permille` in ganzen Zahlen; Unit 7,45 → 7,5; Unit „Netto fehlt oder 0“ |
| 2 ⓘ mit dem vorgegebenen Text | ✓ | `InfoTip`; E2E öffnet den Tooltip |
| 2 Beispiel 10.000 / 800 / 2.000 / 1.000 → „8,0 % · 38,0 %“ | ✓ | Unit „Beispiele“ |
| 3 „€ X investiert“ unter „Frei zum Investieren“, „Anderer Betrag“ mit Abbrechen | ✓ | `Invested` in `CushionSplit`; E2E |
| 3 danach „€ X investiert ✓“ mit „Rückgängig“ (Hinweis 5 s); einmal je Monat | ✓ | E2E: bestätigt, gespeichert, Rückgängig, wieder bestätigt |
| 3 auch bei vollem Polster (Überschuss ganz frei) | ✓ | `data-kind="full"` zeigt „Frei zum Investieren“ und den Button |
| 4 Formular „+ Einzahlen“ / „− Entnehmen“: Schalter „Vom Gehalt“ (an), ⓘ | ✓ | `MoveForm`; E2E Standard an |
| 4 Verlauf: Eintrag antippen → kleines Sheet, Betrag/Datum/Notiz nur Anzeige, Schalter sofort gespeichert | ✓ | `MoveSheet`, `setMoveFromSalary`; E2E |
| 4 „nicht vom Gehalt“ gedämpft im Verlauf | ✓ | E2E nach dem Umschalten |
| Invariante aus #62 bleibt erfüllt | ✓ | `setMoveFromSalary` schreibt über `writeCushion`; Unit `cushionBroken` = null |
| Neustart: alles bleibt | ✓ | E2E nach Reload: q1, q2, gespeicherte Felder |

## Neue Texte

| Schlüssel | Text | Wörter |
|---|---|---|
| `sparquote.line` | Sparquote {monat} {q1} % | 4 |
| `sparquote.more` | mit Polster und Investiert {q2} % | 6 |
| `sparquote.info.title` | Sparquote | 1 |
| `sparquote.info` | Vermögensaufbau plus, was du aus dem Gehalt in den Polster legst und investierst. | 13 (wörtlich vorgegeben) |
| `invested.confirm` | {betrag} investiert | 2 |
| `invested.other` | Anderer Betrag | 2 |
| `invested.toast` | Investiert: {betrag} | 2 |
| `cushion.move.fromSalary` | Vom Gehalt | 2 |
| `cushion.move.fromSalary.info` | Aus, wenn das Geld nicht vom Gehalt kommt. | 8 |
| `cushion.history.notFromSalary` | nicht vom Gehalt | 3 |
| `cushion.entry.note` | Notiz | 1 |

Der ⓘ-Text der Sparquote hat 13 Wörter. Er ist wörtlich vorgegeben und steht deshalb in der Ausnahme `DICTATED` von `kontoStatus.test.ts`.

## Entscheidungen

- **Zeitraum:** Eine Polster-Bewegung zählt für den Monat, in dessen Zeitraum ihr Datum fällt. Mit Monatsbeginn 25 gehört der 24.11. zu November, der 25.11. zu Dezember.
- **Investiert:** Es zählt für den Monat, für den es bestätigt wurde. Das Datum spielt keine Rolle.
- **Rundung:** Erst q1 und q2 auf eine Stelle runden, dann vergleichen. Gleiche Zahlen zeigen nur q1.
- **Frei zum Investieren:** Vor dem Bestätigen gilt der Rest nach dem Polster-Betrag. Nach dem Bestätigen gilt Überschuss − eingelegter Betrag. Bei vollem Polster gilt der ganze Überschuss.
- **Rückgängig im Hinweis:** Es stellt den vorherigen Wert wieder her. Bei einer Änderung über „Anderer Betrag“ ist das der alte Betrag.
- **Zweites Sheet:** Das Verlauf-Sheet öffnet über „Dein Polster“. `BottomSheet` kennt jetzt einen Stapel. Esc und Tab wirken nur im obersten Sheet. Die App bleibt gesperrt, bis das letzte Sheet zu ist. Ein Sheet auf einem Sheet ist deckend.

## Testergebnisse

- **Unit-Tests:** 1733 grün in 69 Dateien. Neu sind `src/lib/sparquote.test.ts` (Rechnung, Zeitraum, Standard je Quelle) und `src/db/sparquote.test.ts` (Aktionen, Invariante, Export/Import).
- **Build:** `pnpm build` (tsc, check-colors, check-glass-layers, check-print-glass, check-bundle) ist sauber.
- **Migrationstests** (v1 → aktuell) sind grün und unverändert.
- **Neue E2E:** `e2e/sparquote.spec.ts`, 6 Viewports × hell/dunkel: 12 von 12 grün.
- **Angepasste E2E:** `polster-ziel.spec`. Bei vollem Polster prüft der Test die Textzeile und „€ X investiert“, nicht mehr den ganzen Block.

**Volle Suite ohne Retries, 2 Läufe** nach der letzten Code-Änderung (`a69df6b`):

| Projekt | Lauf 1 bestanden | Lauf 1 rot | Lauf 2 bestanden | Lauf 2 rot | übersprungen |
|---|---|---|---|---|---|
| desktop 1–5/5 | 692 | 1 (Wackler) | 693 | 0 | 40 |
| iphone-15 | 267 | 2 (Wackler) | 269 | 0 | 464 |
| iphone-pro-max | 241 | 0 | 241 | 0 | 492 |
| ipad-portrait | 257 | 0 | 257 | 0 | 476 |
| ipad-landscape | 245 | 0 | 245 | 0 | 488 |
| perf (Grenzen aus #59) | 3 | 0 | 3 | 0 | 0 |
| perf-feier | 2 | 0 | 2 | 0 | 0 |
| WebKit iPhone SE hell/dunkel | 212 | 0 | 212 | 0 | 54 |
| WebKit iPhone 15 hell/dunkel | 230 | 0 | 230 | 0 | 36 |
| WebKit iPad hoch hell/dunkel | 228 | 0 | 228 | 0 | 38 |
| WebKit iPad quer hell/dunkel | 216 | 0 | 216 | 0 | 50 |
| **Summe** | **2593** | **3** | **2596** | **0** | |

**Wackler-Regel (aus #64) für Lauf 1:**

| Test | rot im Lauf | einzeln 20× Branch | Gegenprobe 20× main | Datei im PR geändert |
|---|---|---|---|---|
| `liquid-glass.spec:458` Tabwechsel-Animation (desktop) | 1× | 0/20 | 0/20 | nein |
| `forecast.spec:37` Jahresvorschau Kopf (iPhone 15) | 1× | 0/20 | 0/20 | nein |
| `forecast.spec:51` Jahresvorschau Chart (iPhone 15) | 1× | 0/20 | 0/20 | nein |

- Ursache bei allen drei: Der Analyse-Screen erscheint unter der Last der vollen Suite nicht in 5 s (`main[data-screen="analyse"]`).
- Auf dem Branch ist das nicht häufiger als auf main, und der PR berührt die Dateien nicht. Lauf 1 zählt deshalb als grün.
- Eingetragen in `docs/fixkostenkonto/WACKLER.md`. In Lauf 2 trat keiner der drei auf.

- **Netlify-Vorschau:** baut grün (`deploy-preview-66--fixkosten.netlify.app`).

## Screenshots

`docs/screenshots/sparquote/`, je Viewport hell und dunkel:
- `vorher/…-november-auf.jpg`: die Karte auf `main`
- `…-1-sparquote.jpg`: Legende offen, Sparquote-Zeile
- `…-2-investiert-frage.jpg`: „€ X investiert“ im Polster-Screen
- `…-3-investiert.jpg`: „€ X investiert ✓“ mit Rückgängig
- `…-4-verlauf-eintrag.jpg`: Verlauf-Sheet mit Schalter „Vom Gehalt“
- `…-5-nicht-vom-gehalt.jpg`: die Karte danach

## Merge

Squash-Merge nach `main`: Lauf 2 ist grün, Lauf 1 nach der Wackler-Regel ebenso (Merge-Regel). Die Merge-SHA steht im Abschlussprotokoll.

## Hinweis Production-Deploy

Der Merge nach `main` löst den gewohnten Deploy aus. Es gibt keinen Dexie-Sprung und keine Schreibaktion beim Start.

Vorhandene Daten:
- Bewegungen ohne `fromSalary` zählen nach ihrer Quelle.
- Eigene Einzahlungen und „Polster aufgefüllt“ zählen als vom Gehalt.
- Der erste Stand, Korrekturen und Entnahmen zählen nicht.
- Ältere Sicherungen bleiben importierbar.

Nach dem Deploy zu prüfen:
- Unter „Summe = dein Gehalt“ steht die Sparquote mit ⓘ.
- Im Polster-Screen steht „€ X investiert“.
- Ein Verlaufseintrag lässt sich antippen und auf „nicht vom Gehalt“ stellen.
