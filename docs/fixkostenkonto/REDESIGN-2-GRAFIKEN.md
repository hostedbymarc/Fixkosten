# redesign-2-grafiken – Protokoll

Sprint: Hero als Halbkreis, Kurzkarten, Sheets ohne Karten mit Grafiken. Vorlage: Canvas „Erbse – Polster-Ziel
Mockups“, Seite „Look 20.12.“, Board 28 (hell) und Board 29 (dunkel). Basis: main `de34a6d` (nach #85).
Rechnung unverändert: neue Grafiken lesen nur vorhandene Werte.

## 0. Testdaten (Entscheidung A)

`tests/fixtures/marc-dez-2026.ts` an Marcs Gerät angeglichen, eigener Commit:

- „Cash“ € 400 statt „Bausparen“ € 324
- Haushalt € 2.402, nur im Februar € 2.401,67
- Amex € 690 → € 717,80 ab 06.10.2027, dazu „Amex Turbopunkte“ € 15 im Oktober
- Folge: Überschüsse € 76 kleiner; zwei Erwartungen in fix-nur-monat angepasst

Oktober ergibt € 781,80 (717,80 + 49 + 15). Kein Ausweichwert nötig.

## 1. Was sich ändert

| Bereich | Umsetzung |
|---|---|
| Hero | Halbkreis: Direkt, Spielgeld, Vermögensaufbau, Rücklage, Überschuss. Mitte Überschuss oder „−€ X fehlt“ |
| Legende | 4 Zeilen immer sichtbar, ersetzt den Aufklapper. Sparquote-Zeile entfällt |
| Status | Fortschrittsbalken in Rücklage-Grün, solange etwas offen ist. Innerer Ring entfällt |
| Knopf | volle Breite: „Überschuss verteilen“ bzw. „€ X aus dem Polster“ |
| Zukunft | gleiches Layout, geplante Werte, kein Fortschrittsbalken |
| Kurzkarte Polster | Titel, Stand 26/300, Verlaufsbalken, „€ X bis zum Ziel“; Tipp öffnet das Sheet |
| Kurzkarte Nächster großer Monat | Monat und Betrag, Unterzeile, Mini-Jahr 110 × 40; Tipp öffnet „Dein Plan“ |
| Sheets | eine Glasfläche, feine Linien, Titel 24/500, runder Schließen-Knopf, Deckkraft .92 plus Blur |
| Plan | a) zur Seite legen, b) „Unregelmäßig, nächste 12 Monate“, c) „Fällig“, d) Überschuss-Säulen mit Farbton |
| Polster | Stand 52/300, Stufenlinie mit gestrichelter Ziellinie, Achse Start / Monat / „heute“, Knöpfe, Verlauf |
| Überschuss | Betrag 52/300, Hinweis, Split-Balken stark/blass 30 %, Zeilen mit Haken, Farbfeld, Name, Feld |
| Analyse | onlyMonthAt-Paar als eine Zeile: „Haushalt, nur im Februar: € 2.402 → € 2.401,67“, rechts „einmalig −€ 0,33“ |

Werte aus dem Board (marc-dez-2026, heute 20.12.2026), alle im Spec `redesign-2-grafiken` geprüft:

- Unregelmäßig: J 889, F 686, M 0, A 49, M 0, J 262, J 49, A 0, S 0, O 781,80, N 0, D 349; Summe € 3.065,80
- Überschuss-Säulen: Dezember grün (Hue 112), Jänner rot (Hue 11), Februar gelbgrün (Hue 74)
- Split: € 835,19 + € 577 + € 2.080
- Polster-Linie endet bei € 19.423

## 2. Auslegungen

- Status der Karte „Nächster großer Monat“: zu kurz → Fehlbetrag; schon angespart oder gedeckt → „Schon angespart“;
  kommt mit dem nächsten Gehalt → „kommt mit dem {Monat}-Gehalt“; sonst „Mit deinem Plan bist du vorbereitet.“
- Plan-Säulen „Überschuss“: Gehalt und „aus dem Polster“ als Unterzeile entfallen, wie im Board
- Sheet-Deckkraft .92 (Vorgabe ≥ .90). WebKit headless zeichnet keinen Blur in Screenshots. Auf den
  iPhone-Bildern wirkt das Sheet deshalb durchsichtiger. Gemessen: rgba(250, 251, 249, .92)
- „Transparenz reduzieren“ → deckend, wie in #85
- Split-Balken Rücklage/Polster nutzt `--hero-progress` (Rücklage-Grün), damit er 3:1 erreicht
- Fläche unter der Polster-Linie: flaches Grün statt Verlauf nach unten (Regel gegen Transparenz-Verläufe)

## 3. Kontrast

Gemessen in `src/lib/contrast-grafiken.test.ts` (Werte mit `MESS=1`). Grund ist das Sheet-Glas bzw. das Hero-Glas.

| Element | hell | dunkel | Grenze |
|---|---|---|---|
| Fortschritt / nächster Monat / Polster-Linie (--hero-progress) | 3,89 | 8,48 | 3 |
| Ziellinie (--c-ink-soft) | 7,00 | 8,48 | 3 |
| Investiert im Split-Balken (--donut-vermoegen) | 3,03 | 6,42 | 3 |
| Rücklage/Polster im Split-Balken (--hero-progress) | 3,89 | 8,48 | 3 |
| neutrale Säule (--year-bar) | 3,13 | 3,11 | 3 |
| Überschuss-Säule rot (Hue 9, unten) | 7,22 | 3,77 | 3 |
| Überschuss-Säule orange (Hue 30, unten) | 5,27 | 5,44 | 3 |
| Überschuss-Säule gelbgrün (Hue 73, unten) | 3,27 | 9,17 | 3 |
| Überschuss-Säule grün (Hue 112, unten) | 3,70 | 8,01 | 3 |
| Halbkreis-Segment direkt (--donut-direkt, auf Hero-Glas) | 2,37 | 4,30 | (1,5, #85) |
| Halbkreis-Segment spielgeld (--donut-spielgeld, auf Hero-Glas) | 1,68 | 8,28 | (1,5, #85) |
| Halbkreis-Segment vermoegen (--donut-vermoegen, auf Hero-Glas) | 3,08 | 5,82 | (1,5, #85) |
| Halbkreis-Segment ruecklage (--donut-ruecklage, auf Hero-Glas) | 2,74 | 7,69 | (1,5, #85) |
| Halbkreis-Segment ueberschuss (--donut-ueberschuss, auf Hero-Glas) | 3,34 | 7,17 | (1,5, #85) |
| Text (--c-ink) | 16,19 | 15,44 | 4,5 |
| Text gedämpft (--c-ink-soft) | 7,00 | 8,48 | 4,5 |
| Textknopf (--c-link) | 5,73 | 10,89 | 4,5 |

**Offen:** drei Halbkreis-Segmente liegen hell unter 3:1 (Direkt 2,37, Spielgeld 1,68, Rücklage 2,74). Die Farben
stammen aus #85 und dem Board, unverändert. Jeder Wert steht zusätzlich als Text in der Legende. Dunkel liegen alle
über 4,3. Für 3:1 müssten Spielgeld und Direkt deutlich dunkler werden. Das weicht vom Board ab. Entscheidung bei Marc.

Neue Tokens für 3:1: `--year-bar` hell .50 / dunkel .34 (vorher .22), `--surplus-l1` hell 36 % (vorher 42 %).

## 4. Specs

| Spec | Änderung | Grund |
|---|---|---|
| hero-donut.spec.ts → hero-halbkreis.spec.ts | neu geschrieben | Halbkreis statt Donut |
| hero-ring.spec.ts → hero-halbkreis-fehlt.spec.ts | neu geschrieben | Fehlbetrag-Fall im Halbkreis |
| sparquote.spec.ts | gelöscht | Sparquote-Zeile entfällt; Unit-Tests der Rechnung bleiben |
| redesign-2-grafiken.spec.ts | neu | alle Board-Werte, Screenshots hell/dunkel × 3 Projekte |
| perf.spec.ts | neuer Test „Plan-Sheet öffnen“ | Vorgabe Perf |
| 26 weitere | Erwartungen angepasst | Legende statt Aufklapper, Polster-Ziel per `data-goal`, 4 Plan-Karten |

## 5. Prüfung

| Prüfung | Ergebnis |
|---|---|
| test:schnell (28 Specs, ein Lauf) | grün: 399 bestanden, 717 übersprungen, 0 Fehler, **51,5 min** |
| vitest | 90 Dateien grün, darin Golden, #78, Migrationen, Token-Test (css-vars) |
| Neue Unit-Tests | `grafiken.test.ts` (Halbkreis, Jahr, Polster-Linie, Split, Analyse-Paar), `contrast-grafiken.test.ts` |
| Desktop-Projekt, alle berührten und folgenden Specs | grün; zwei start-screen-Tests (CPU 6× gedrosselt) nur unter Last rot, allein grün |
| `npm run build` | sauber: check-colors, check-print-glass, check-glass-layers, check-bundle |
| Perf | 6 von 6 grün, siehe unten |
| Screenshots | hell und dunkel × iphone-pro-max, ipad-pro, desktop in `docs/screenshots/redesign-2-grafiken` |

**Offen: test:schnell ≤ 20 min nicht erfüllt (51,5 min).** Grund: der Branch berührt 28 Specs. Viele davon laufen
6 Viewports × hell/dunkel im Desktop-Projekt. Wie in #85 kein Selbst-Merge.

In den Specs gefundene App-Fehler, behoben:

- Halbkreis: Tipp neben eine offene Legenden-Zeile klappte sie schon bei pointerdown zu. Der Knopf darunter rutschte
  weg, der Tipp („Plan ansehen“) ging ins Leere. Jetzt erst nach dem Klick
- Polster-Sheet: Konfetti lag über „Stand korrigieren“. Jetzt eigener Streifen unter den Knöpfen

Prüfskripte:

- `test:schnell` nimmt `perf.spec.ts` aus (misst per CDP auf ruhiger Maschine, nicht in WebKit) und überspringt
  gelöschte Specs
- `check-glass-layers`: drei Verläufe ins Transparente gefunden (iOS „Ganze Seite“ zeigt sie schwarz). Streifen jetzt
  deckend (`--bar-stripe`/`--bar-gap`), Fläche unter der Polster-Linie flach (`--chart-area`) statt Verlauf.
  Die Prüfung erkennt jetzt `hsl()` ohne Alpha als deckend und mehrere Stopp-Positionen (`0 2px`)

Perf (Chromium mit iPhone-Pro-Max-Profil, Projekt perf; ms):

| Messung | vorher (main) Ø / Max | nachher Ø / Max | Arbeit je Frame Ø |
|---|---|---|---|
| Scrollen Monat | 14,6 / 51,5 | 14,4 / 34,1 | 0,5 → 0,5 |
| Plan öffnen (neu) | 23,3 / 65 | 22,5 / 60,6 | 6,9 → 5,5 |
| Scrollen Analyse | 15,4 / 21 | 15,1 / 18,6 | 0,5 → 0,4 |
| Tabwechsel | 13,4 / 42,7 | 13,8 / 41,6 | 1,6 → 1,5 |
| Feier iPhone 15 | 15,6 / 25 | 16,7 / 29,3 | 3,1 → 5,3 |
| Feier iPhone SE | 15,1 / 39,2 | 15,1 / 22,4 | 3,2 → 2,3 |

Gemessen auf derselben Maschine, gleicher Spec, je einmal hintereinander. CLS überall 0. Long Tasks: nur beim
Öffnen von „Dein Plan“ einer (vorher 54 ms, nachher 57 ms), das ist das Einhängen des Sheets.

„Plan öffnen“ ist neu. Das Sheet gleitet auf dem Compositor; die Frame-Spanne misst dabei vor allem das Warten
auf den nächsten Takt. Main lag in 3 Läufen bei Ø 16,9–19,9 ms, dieser Branch bei 19,7–20,1 ms. Geprüft wird
deshalb die Arbeit je Frame (< 16 ms) und ein Long Task < 100 ms, wie bei der Feier.

Screenshots: `docs/screenshots/redesign-2-grafiken`, je Projekt hell und dunkel: Monat oben, Kurzkarten, Plan,
Polster, Überschuss, Analyse.

## 6. Manuell (Marc)

- iPhone: Halbkreis antippen, Legende hebt Zeile hervor
- Polster-Sheet: Linie, Ziel, „heute“ lesbar
- Plan-Sheet: Säulen und Farbtöne wie im Board
- „Transparenz reduzieren“ an: Sheets deckend
- Kontrast der drei hellen Halbkreis-Segmente beurteilen
