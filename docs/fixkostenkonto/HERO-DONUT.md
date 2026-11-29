# Hero-Donut

Branch `hero-donut` gegen `main` (Basis `555cbb7`).

Rahmen:
- Datenbankname, Subdomain, Service-Worker-Scope und `start_url` bleiben gleich.
- Das Export-Format bleibt gleich. Es gibt keinen Dexie-Sprung und kein neues Feld.
- Die Rechenlogik bleibt gleich. Alle Beträge kommen aus `monthCard()` / `monthPlan()`.
- Der Donut ist eine reine Sicht darauf (`src/lib/heroDonut.ts`).
- Keine neuen Hex-Werte, Du-Form, höchstens 12 Wörter je Satz, nur erfundene Testdaten.

## Punkte

| Punkt | erledigt | Beleg |
|---|---|---|
| 1 Donut in jedem Monat: SVG 236×236, `role="img"`, aria-label | ✓ | `HeroDonut.tsx`; E2E: Größe 236 px, aria-label nennt alle Teile, Okt/Nov/Dez |
| 1 Außenring r 86, Strich 16, butt, 4 px Lücke, Start 12 Uhr, im Uhrzeigersinn, absteigend, Spur Weiß 7 % | ✓ | `OUTER`, `GAP`, `rotate(-90)`; Unit „nach Betrag absteigend“; E2E Reihenfolge Ring = Legende |
| 1 Segmente als Anteil am Netto; 0 € entfällt | ✓ | `donut()`; Unit „Beispiel 10.000“, „0 € entfällt“, „Überschuss genau 0“ |
| 1 Überschuss < 0: kein Überschuss-Segment, Warn-Segment mit „−“, aria nennt den Fehlbetrag | ✓ | Segment `fehlbetrag` (Farbe `--hero-warn`), `hero-donut-minus`; Unit „Überschuss < 0“; E2E polster-ziel Dezember |
| 1 Kein Netto: leerer Ring + „Gehalt eintragen ›“ | ✓ | `dein-monat-enter-salary`; Unit „kein Netto“; E2E monat-verdichtet |
| 1 Kopf kleiner: 15 px, Unterzeile 12 px | ✓ | `DeinMonatCard.tsx` |
| 2 Innenring r 64, Strich 6, Spur 12 %, Füllung = bezahlt/geplant, Endpunkt r 5 | ✓ | `INNER`; E2E `data-ratio` |
| 2 Zahl 36 px / 600, „%“ 20 px / 500 gedämpft; darunter 9 px, 600, Versalien, 1,4 px | ✓ | `hero-donut-percent`, `hero-donut-sub` |
| 2 11/19 → 58 %; keine Rechnungen „–“ / „keine Rechnungen“ | ✓ | Unit „11 von 19“, „0 Rechnungen“ |
| 2 100 %: „alles bezahlt“, Konfetti-Streifen nie über Text | ✓ | E2E: alles abhaken → „alles bezahlt“, nach dem Fallen keine Erbse über Text (alle Viewports) |
| 2 Rechnungen-Zeile bleibt, aufklappbar, unter der Legende | ✓ | `BillsLine` unverändert, neu unter der Legende |
| 3 „So teilt sich dein Gehalt“ aufklappbar, zu als Standard, Zustand je Gerät | ✓ | bisheriger Schlüssel; E2E zu beim Start, offen nach zwei Neustarts |
| 3 Zeile: Farbfeld 10 px (Radius 2) · Name · % mit 1 Nachkommastelle · Betrag mit 2; Linie 4 px als Anteil, Spur 10 % | ✓ | `Row` in `DeinMonatCard.tsx`; E2E `data-width` = Anteil |
| 3 Antippen öffnet die Posten wie bisher | ✓ | bestehende Specs (monat-ist-monat, monat-verdichtet) grün |
| 3 gestrichelte Trennlinie, „Summe = dein Gehalt“ · Netto, Cent-genau | ✓ | Unit Cent-Summe mit krummen Beträgen; E2E Summe = Netto = Gehalt |
| 3 Beispiel 10.000 → 40/30/12/10/8 % | ✓ | Unit „Beispiel“ |
| 4 Unterste Zeile 13 px: „Überschuss € X“ + Chip | ✓ | `dein-monat-free`, `dein-monat-chip` (`data-kind` in / goal / out) |
| 4 Chip „€ Y in den Polster ›“ / „Polster festlegen ›“ / keiner bei Ziel erreicht | ✓ | `useSurplusOffer`; E2E in → Polster-Screen, Chip weg nach Einzahlen; polster-ziel goal/out |
| 4 Verteilen im Polster-Screen unter der grünen Karte, Texte und Balken wie vorgegeben | ✓ | `MonthSplit`, `CushionSplit`; E2E Titel, Betrag, „Danach ist dein Polster {p} %“ |
| 4 Hauptbutton „€ Y eingezahlt“ bucht; „Anderen Betrag“ mit Abbrechen | ✓ | E2E: `cushionConfirmed['2026-11']` = Y, Stand + Y; polster-feinschliff Abbrechen |
| 4 Logik aus #60/#61 unverändert | ✓ | `polster.ts` unverändert; Unit polster/polster-feinschliff grün |
| 4 Lücken-Block im Polster-Screen; Chip „€ Z aus dem Polster ›“ | ✓ | `data-kind="out"`; E2E polster-ziel Dezember |
| 4 „… zur Seite gelegt“ bleibt unter der Rechnungen-Zeile | ✓ | `DeinMonatCard.tsx`; E2E komplett-ansparen |
| 5 Glanz: Mint oben rechts, Amber unten links, je ≤ 18 %, weicher Schatten, nur Tokens | ✓ | `.hero-sheen` (innere Schatten), `--hero-sheen-mint` 18 %, `--hero-sheen-amber` 14 % |
| 5 Kontrast ≥ 4,5:1 für allen Text inkl. 9-px-Zeile | ✓ | `contrast-hero-donut.test.ts`; Text nutzt `--hero-ink` / `--hero-ink-soft` |
| 5 Farbe nie allein; Legende immer mit Name und Betrag | ✓ | Legende, aria-label, „−“ im Fehlbetrag-Segment |
| 5 `prefers-reduced-motion`: keine Donut-Animation | ✓ | `index.css` `.donut-ring { animation: none }` |

## Neue Tokens

Alle in `src/styles/tokens.css`, nur im hellen `:root`. Die Karte bleibt auch im Dunkelmodus grün.
Die Farben stammen aus vorhandenen Paletten, es gibt keinen neuen Hex-Wert.

Kontrast der Segmente gegen den Kartenverlauf (`--hero-from` / `--hero-to`), Ziel ≥ 3:1 für Grafik:

| Token | Wert | hell: from / to | dunkel: from / to |
|---|---|---|---|
| `--donut-direkt` | 243 247 236 (pea-logo) | 9,98 / 4,54 | 13,90 / 5,99 |
| `--donut-ueberschuss` | 144 227 207 (cat-6 dunkel) | 7,27 / 3,31 | 10,12 / 4,36 |
| `--donut-spielgeld` | 255 228 150 (butter-deep) | 8,67 / 3,94 | 12,08 / 5,20 |
| `--donut-ruecklage` | 200 216 169 (brand-200) | 7,15 / 3,25 | 9,96 / 4,29 |
| `--donut-vermoegen` | 238 201 243 (cat-3 dunkel) | 7,37 / 3,35 | 10,27 / 4,43 |
| `--hero-warn` (Fehlbetrag, vorhanden) | | 8,67 / 3,94 | 8,29 / 3,57 |
| `--hero-ink-soft` (Text, auch 9 px) | | 10,01 / 4,56 | 13,36 / 5,76 |

Dazu ohne Kontrastanspruch (Spuren und Glanz):
- `--donut-track` Weiß 7 %
- `--donut-progress-track` Weiß 12 %
- `--donut-legend-track` Weiß 10 %
- `--hero-sheen-mint` Mint 18 %
- `--hero-sheen-amber` Amber 14 %

## Neue Texte

| Schlüssel | Text | Wörter |
|---|---|---|
| `donut.direkt` | Direkt bezahlt | 2 |
| `donut.ueberschuss` | Überschuss | 1 |
| `donut.spielgeld` | Spielgeld | 1 |
| `donut.ruecklage` | Rücklage | 1 |
| `donut.vermoegen` | Vermögensaufbau | 1 |
| `donut.fehlbetrag` | Fehlbetrag | 1 |
| `donut.aria` | So teilt sich dein Gehalt: {teile} | 5 + Liste |
| `donut.aria.empty` | Noch kein Gehalt eingetragen. | 4 |
| `donut.of` | {x} von {n} | 3 |
| `donut.paid` | bezahlt | 1 |
| `donut.none` | keine Rechnungen | 2 |
| `donut.all` | alles bezahlt | 2 |
| `donut.progress` | {x} von {n} Rechnungen bezahlt | 5 |
| `donut.sum` | Summe = dein Gehalt | 3 |
| `donut.enter` | Gehalt eintragen | 2 |
| `donut.surplus` | Überschuss | 1 |
| `donut.chip.in` | {betrag} in den Polster | 4 |
| `donut.chip.out` | {betrag} aus dem Polster | 4 |
| `donut.chip.goal` | Polster festlegen | 2 |
| `cushion.surplus.title` | {monat}-Überschuss | 1 |
| `cushion.bar.in` | Polster | 1 |
| `cushion.bar.free` | frei | 1 |
| `cushion.after.pct` | Danach ist dein Polster {prozent} %. | 6 |
| `cushion.after.full` | Danach ist dein Polster voll: 100 %. | 7 |
| `cushion.split.paid` | {betrag} eingezahlt | 2 |
| `cushion.split.otherAmount` | Anderen Betrag | 2 |

„In den Polster“, „Frei zum Investieren“ und „Abbrechen“ gab es schon.
„{betrag} eingezahlt“ ist im Auftrag wörtlich vorgegeben. Es steht deshalb in der Polster-Ausnahme von `kontoStatus.test.ts`.

## Entscheidungen und Abweichungen

- **Vorlage:** Der Design-Canvas (Screens 6/6b/7) war für mich nicht erreichbar. Gebaut ist nach den Maßen und Texten im Auftrag.
- **Fehlbetrag:** Ist der Überschuss negativ, füllen die Kosten den Ring. Der Fehlbetrag bekommt seinen Anteil an den Kosten als Warn-Segment mit „−“. Die Legende zeigt ihn als „Fehlbetrag − € X“. So ergibt auch hier die Summe das Netto.
- **Warn-Farbe:** `--hero-warn` ist im hellen Modus derselbe Ton wie Spielgeld. Das „−“ und der Name in der Legende unterscheiden beide.
- **Rücklage:** Die Zeile heißt jetzt kurz „Rücklage“. Die Unterzeile (inkl. Puffer, aus der Rücklage) bleibt.
- **„Vor Spielgeld frei“:** Die Zeile entfällt. Der Überschuss steht unten, der Spielgeld-Anteil in der Legende.
- **99 %:** Fehlt noch eine Rechnung, zeigt die Mitte höchstens 99 %. 100 % heißt immer „alles bezahlt“.
- **Chip nach dem Einzahlen:** Ist der Monat bestätigt, verschwindet der Chip. Die Bestätigung steht im Polster-Screen mit Rückgängig.
- **Glanz:** `check-glass-layers` verbietet Verläufe ins Transparente. Der Glanz ist deshalb ein innerer Schatten aus zwei Token-Farben.

## Testergebnisse

- **Unit-Tests:** 1706 grün in 67 Dateien. Neu sind 11 in `heroDonut.test.ts` und die Kontrastprüfung `contrast-hero-donut.test.ts`.
- **Build:** `pnpm build` (tsc, check-colors, check-glass-layers, check-print-glass, check-bundle) ist sauber.
- **Migrationstests** (v1 → aktuell) sind grün und unverändert.
- **Neue E2E:** `e2e/hero-donut.spec.ts`, 6 Viewports × hell/dunkel: 12 von 12 grün.
- **Angepasste E2E** (der Big-Number-Block und das Verteilen in der Karte sind weg):
  - alle-monate-gleich, komplett-ansparen, monat-verdichtet, monat-ist-monat
  - spielgeld-pille-rechenfehler, polster-ziel, polster-feinschliff, polster-stand-feld, polster-loeschen-rueckfrage

- **Volle Suite ohne Retries, 2 Läufe** nach der letzten Code-Änderung (`762d2ae3`): beide 19 von 19 Projekten grün. Es gab keinen roten Test, also auch keinen neuen Wackler.

| Projekt | Lauf 1 bestanden | Lauf 2 bestanden | übersprungen | fehlgeschlagen |
|---|---|---|---|---|
| desktop 1–5/5 | 681 | 681 | 40 | 0 |
| iphone-15 | 269 | 269 | 452 | 0 |
| iphone-pro-max | 241 | 241 | 480 | 0 |
| ipad-portrait | 257 | 257 | 464 | 0 |
| ipad-landscape | 245 | 245 | 476 | 0 |
| perf (Grenzen aus #59) | 3 | 3 | 0 | 0 |
| perf-feier (iPhone 15 und SE, 4× CPU-Drosselung) | 2 | 2 | 0 | 0 |
| WebKit iPhone SE hell/dunkel | 212 | 212 | 54 | 0 |
| WebKit iPhone 15 hell/dunkel | 230 | 230 | 36 | 0 |
| WebKit iPad hoch hell/dunkel | 228 | 228 | 38 | 0 |
| WebKit iPad quer hell/dunkel | 216 | 216 | 50 | 0 |
| **Summe** | **2584** | **2584** | | **0** |

- iPhone SE (Chromium) läuft in den Viewport-Specs des Desktop-Projekts mit (`test.use`). Dunkel und hell laufen dort ebenso.
- **Netlify-Vorschau:** baut grün (`deploy-preview-65--fixkosten.netlify.app`).
- **Auf dem Weg behoben:** Ein erster Nachweislauf scheiterte in `monat-verdichtet.spec` („Nicht einplanen“). Die Zeile „Direkt bezahlt“ fehlt dort, weil sie 0 € hat. Der Test liest fehlende Zeilen jetzt als 0 € (`rowOf`). Danach liefen beide Läufe neu und vollständig.

## Screenshots

`docs/screenshots/hero-donut/`, je Viewport hell und dunkel:
- `vorher/…-november.jpg`: die Karte auf `main`
- `…-november-zu.jpg`: Donut, Legende zu
- `…-november-auf.jpg`: Legende offen
- `…-dezember.jpg`: Dezember
- `…-polster.jpg`: Verteilen im Polster-Screen
- `…-alles-bezahlt.jpg`: 100 % mit Konfetti-Streifen

## Merge

Squash-Merge nach `main` nach zwei grünen Läufen (Merge-Regel). Die Merge-SHA steht im Abschlussprotokoll.

## Hinweis Production-Deploy

Der Merge nach `main` löst den gewohnten Deploy aus. Es gibt keinen Dexie-Sprung und keine Schreibaktion beim Start. Export und Import bleiben gleich.

Nach dem Deploy zu prüfen:
- Die grüne Karte zeigt den Donut mit Prozent in der Mitte.
- „So teilt sich dein Gehalt“ ist beim ersten Start zu.
- Der Chip unten öffnet den Polster-Screen mit dem Verteilen-Block.
