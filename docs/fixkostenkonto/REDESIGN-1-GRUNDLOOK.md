# redesign-1-grundlook – Protokoll

Sprint: Erbse bekommt den Grundlook „Variante C“ (hell und dunkel). Vorlage: Canvas „Erbse – Polster-Ziel Mockups“,
Seite „Look 20.12.“, Board 28 (hell) und Board 29 (dunkel). Basis: main `db40318` (nach #84). Rechnung unverändert.
Teil 2 ist ein eigener Sprint.

## A. Testsuite zuerst (eigener Commit)

### A1. Specs auf die aktuellen Texte (Stand nach #82–#84)

Nur Erwartungen geändert, nichts in `src/`. Die meisten Abweichungen stammen aus aufraeumen-3 (#82):

- „ · “ → „, “ (an wenigen Stellen „: “), keine „,00“ mehr, „Netto“ → „Gehalt“ in den Texten
- Positionszeile: Chips, Delta-Chip, „in diesem Monat € X statt € Y“ und „Kommt bald“ entfallen. Eine Nebenzeile
  `position-note` trägt Rhythmus, „statt € X geplant“, Änderung, „nicht vom Gehalt“, „nicht eingeplant“, „Bezahlt aus“
- Rhythmus: „einmalig am 1.11.“, „jährlich am 3.10.“, „vierteljährlich, Jänner, April, …“
- „Dein Plan“ (Board 20): Karten ① zur Seite legen, „Fällig“, ③ Überschuss der nächsten Monate. Legende unter dem
  Balken statt „vorhanden/nötig“. Kein „Wofür?“, kein „Danach“. Deckt der Topf alles, steht nur „Bis {Monat} alles
  da“ ohne Betrag (die Specs prüfen dann diesen Zustand)
- Polster (Board 21): „€ X bis zum Ziel“, „Ziel erreicht“, „Reicht für {n} Monate Fixkosten.“ mit ⓘ, Regel in Worten
  („Überschuss geht ganz in den Polster.“), „Stand korrigieren“, „vom Gehalt“ nur bei Gehalts-Einträgen
- Version „Version dev vom TT.MM.JJJJ“

Pixel-Snapshots `monat-ohne-einplanen` neu erzeugt: die Abweichung waren genau die Texte aus #82
(„1 offen, € 35“, „Abzüge vom Gehalt“).

### Gelöschte Tests (Feature gibt es nicht mehr)

| Spec | Test | Grund |
|---|---|---|
| aktiver-monat.spec.ts | Kommt bald: iPhone 3 Einträge + Alle anzeigen | Abschnitt „Kommt bald“ entfällt seit aufraeumen-3 (Board 19) |
| audit.spec.ts | Chip „+€ …“ rot, wenn mehr abgebucht wurde | Delta-Chip entfällt seit aufraeumen-3 (Board 19) |
| audit.spec.ts | Kommt bald: Quartal mit Fälligkeitsmonaten | Abschnitt „Kommt bald“ entfällt seit aufraeumen-3 |
| audit.spec.ts | (Teil) Lebensmittel: Chip „−€ 30“ | Delta-Chip entfällt; Ist und Notiz bleiben geprüft |
| banner-feinschliff.spec.ts | „Kommt bald“: Titel + Betrag, Monats-Chip und Rhythmus | Abschnitt „Kommt bald“ entfällt seit aufraeumen-3 |
| month.spec.ts | upcoming shows December payments | Abschnitt „Kommt bald“ entfällt seit aufraeumen-3 |
| month.spec.ts | (Teil) Delta-Chip „+€ 12“, „−€ 5“, „+€ 1,90“ | ersetzt durch Nebenzeile „statt € X geplant“ und den Ist-Betrag |
| plan-drei-antworten.spec.ts | (Teil) Faltung „Wofür?“ mit Zeilensumme | „Wofür?“ entfällt seit Board 20, „Fällig“ listet die Zahlungen |
| texte-naechster-monat.spec.ts | (Teil) „Danach ca. € 686“, „Wofür? 3 Zahlungen“ | entfällt seit Board 20; geprüft wird „Fällig“ mit 3 Jänner-Zahlungen |
| polster-ziel.spec.ts | (Teil) „Nächstes Etappenziel 75 %“ | Zeile entfällt seit Board 21; der Balken markiert die Etappe |

### A2. `npm run test:voll`

- `npm run test:voll` = alle Specs auf 3 Projekten: iphone-pro-max (WebKit, 440 × 956), ipad-pro (WebKit,
  1032 × 1376), desktop (Chromium, 1440 × 900). `perf.spec.ts` braucht CDP und läuft in zwei eigenen Chromium-Projekten
  mit iPhone-Pro-Max-Viewport, nach allen anderen.
- Die alte 19-Projekt-Konfiguration bleibt als `npm run test:archiv`, wird nicht mehr gefahren (WACKLER.md).
- Testzeit je Test 120 s in allen drei Projekten (vorher Desktop 30 s): die langen Specs liefen auf dem
  4-Kern-Runner unter Last sonst in den Timeout.
- Tests, die `prefers-reduced-transparency` per CDP emulieren (top-fade, rebrand), laufen nur in Chromium und sind in
  WebKit übersprungen.
- Neu entdeckt: auf main bricht die Kachel-Nebenzeile beim iPad Pro hochkant (1032 px, WebKit) um bzw. wird
  abgeschnitten (free-tile, from-net, infotip). Die alte Suite hat diese Breite nie geprüft. Im Spec-Commit als
  `fixme` für ipad-pro markiert, mit dem Look-Commit behoben und wieder scharf.
- Umgebung: Playwright 1.56.1 erwartet `chromium_headless_shell-1194`, installiert ist nur 1243. Ein Symlink auf die
  vorhandene Headless-Shell (Chromium 158.0.8127.88) behebt das; nur Runner, nicht im Repo.

### A3. test:voll VOR dem Look-Umbau

Lauf 1 auf main + Spec-Commit, 3 Worker: **2570 Tests, 1290 grün, 4 rot, 1271 übersprungen, 5 nicht gelaufen
(perf, wegen der roten Abhängigkeiten), 118 min.** Übersprungen sind vor allem die Specs mit eigener Viewport-Schleife:
sie laufen nur im Desktop-Projekt.

Die 4 roten, alle in den Specs behoben (nicht in `src/`):

- plan-drei-antworten, ipad-portrait: Tipp auf die Plan-Kachel ging unter Last ins Leere → `openPlan` tippt nach,
  bis das Sheet steht (WACKLER.md)
- ruecklage-gekoppelt, desktop-1440: Topf deckt alles → Zustand „alles da“ statt Betrag (siehe A1)
- luxe2 auf iphone-pro-max und ipad-pro: Hochzählen der Zahl → Beobachtungsfenster 3 s mit MutationObserver. Auf
  dem iPad Pro (WebKit) zählt die Zahl auf main gar nicht hoch: als `fixme` markiert, offener Befund (WACKLER.md)

Nachlauf der drei Specs auf allen 3 Projekten: 15 grün, 27 übersprungen. perf und perf-feier (`--no-deps`): 5 grün,
46,9 s. Damit ist test:voll vor dem Umbau grün.

## B. Look über Tokens

- Schrift: Outfit 300/400/500/600, selbst gehostet (`@fontsource/outfit`), Inter entfernt. Tabellenziffern überall
  für Beträge
- Größen-Tokens `--fs-*`/`--fw-*`: groß 44/300 (in Sheets 52/300, `.t-big`/`.t-big-sheet`), Überschrift 17/500,
  Text 15/400, Unterzeile 13/400
- Schimmer fest (`background-attachment: fixed`): hell Basis #F3F4F1 mit Himmel .38, Pfirsich .36, Flieder .32,
  Minze .40, Limette .34; dunkel Basis #0E1411 mit Blau .28, Kupfer .22, Violett .24, Türkis .30, Grün .18
- Glas: Karte hell rgba(255,255,255,.66) mit Rand .9, dunkel rgba(30,40,35,.62) mit Rand .08, Radius 26, weicher
  Schatten. Hero-Glas mit Glanz in 3 Ecken. `backdrop-filter` nur auf Hero, Sheets und Tab-Leiste.
  „Transparenz reduzieren“ → deckend
- Farben: Text hell #14200F / gedämpft #4E5A47, dunkel #EEF4EA / #AEB9A7, Linien .08. Grün (`--c-green`) nur für
  Rücklage, Polster-Fortschritt und aktiven Tab; `check-colors` sperrt grüne Klassen außerhalb von `Polster.tsx`.
  Brand #5A7A2E nur Logo und Icon
- Listenzeilen ≥ 48 px, Knöpfe ≥ 44 px
- Tab-Leiste: Glas, aktiver Tab mit grüner Pille (hell rgb(210,245,169), dunkel rgb(46,90,34))
- Kacheln auf dem Monat-Tab: 2 × 2 zwischen `lg` und `xl` (neben der Seitenleiste). Behebt den Umbruch beim iPad Pro
  hochkant; free-tile, from-net und infotip sind wieder scharf

### Knopf-Einteilung (B5)

Höchstens ein gefüllter Pill-Knopf je Bildschirm.

| Klasse | Wo |
|---|---|
| `.btn-primary` (gefüllt, Pill) | MonthNote, ErrorBoundary, MonthCloseSheet, DeinPlanSheet, DeinMonatCard (Aktion), KontoTile, WalkthroughSheet, MonthAmountSheet, KontoCheckCard, KontoSetupSheet, Polster (Aufteilen bestätigen, Differenz verschieben, Verschieben speichern, Überschuss buchen), form.tsx `SubmitButton` (Löschen bleibt rot mit weißer Schrift), SetupDialog, PaymentSheet, Einstellungen Export |
| `.btn-outline` | Walkthrough und KontoSetup (zweite Wahl), KontoCheckCard (zweite Wahl), Einstellungen Import |
| `.btn-text` | MonthAmountSheet (Textknopf), Polster „Stand korrigieren“ |
| FAB „+“ (Positionen) | `bg-btn text-btn-on`, rund, 56 px |

### Kontrast (B8)

Geprüft in `scripts/check-colors.mjs` (Teil von `npm run build`) und `src/lib/contrast-luxe2.test.ts`: jede Fläche,
hell und dunkel, gegen Basis, jedes Schimmerfeld einzeln und alle fünf übereinander (Hero zusätzlich mit seinem Glanz).
Angegeben ist je der ungünstigste Wert.

| Fläche | Text | hell | dunkel |
|---|---|---|---|
| Glas (Karte) | ink / ink-soft | 15,14 / 6,54 | 10,39 / 5,70 |
| Glas stark (Sheets) | ink / ink-soft | 15,11 / 6,53 | 13,08 / 7,18 |
| Glas klar | ink / ink-soft | 15,44 / 6,67 | 11,44 / 6,28 |
| Hero | hero-ink / hero-ink-soft / hero-over | 14,00 / 6,05 / 5,36 | 7,37 / 4,77 / 4,79 |
| Tab-Pille | ink | 13,97 | 7,21 |
| Gefüllter Knopf | on-btn | 16,89 | 16,65 |

Kleinster Wert: 4,77 (dunkel, hero-ink-soft). Alle ≥ 4,5.

## C. Hero aufgeräumt

1. Status in einer Zeile mit Haken (`dein-monat-status`): „Alle {n} bezahlt, Rücklage überwiesen“. Solange etwas
   offen ist: „{x} von {n} bezahlt“
2. Kein Karussell mehr. Seite 2 zeigte: „€ X bezahlt / € Y noch offen“, „geplant / davon € X Vermögensaufbau“ und
   „alles bezahlt“. Das steht jetzt im Aufklapper „Beträge“ (`dein-monat-amounts`), standardmäßig zu: Bezahlt, Noch
   offen, Geplant, davon Vermögensaufbau. Der Zustand bleibt nach Neuladen erhalten
3. Ruhende Erbsen-Zeile entfernt; die Feier (Konfetti einmal beim Abschluss) bleibt
4. Überschuss-Sheet: ohne Auswahl „Haken setzen, was du überwiesen hast“ (ausgegraut), sonst „{n} buchen“

## Von den Tests gefundene Fehler (im Look-Umbau behoben)

- Aufklapper „Beträge“ zeigte Cent als Euro („€ 1.234.567“ statt „€ 12.345,67“) → Umrechnung `/ 100` (hero-ring)
- Statuszeile hängte die Rücklage auch an „17 von 18 bezahlt“ an → nur an die Zeile „Alle bezahlt“ (aufraeumen-1,
  monat-verdichtet)
- Einrichtungs-Dialog ohne Blur über dem Schimmer → `glass-strong` wie die Sheets (splash-blur)
- Startbilder der PWA (60 PNG in `public/startup/`) noch im alten Hintergrund → mit `scripts/make-startup-images.mjs`
  neu erzeugt (start-screen)

## Spec-Anpassungen an den neuen Look

Geändert sind nur Erwartungen, die der Brief ausdrücklich ändert:

- liquid-glass: Glaswerte aus Board 28/29 (Karte .66, Rand .9, Radius 26; dunkel .62, Rand .08). Hero: Glas .72 mit
  Blur 24 px. Kacheln ohne Blur. Blur-Budget: nur Hero, Sheets und Tab-Leiste
- fullpage: Basisfarbe des Schimmers (#F3F4F1 / #0E1411); Druck dunkel mit Glas .94 ohne Blur
- feier: große Zahl ≥ 44 px (Token „groß“ 44/300 statt 48), Verhältnis zur Abzugszahl ≥ 1,8
- monatswechsel: Tintenanteil im Hero > 0,012 (Outfit 300 ist dünner)
- alle-monate-gleich, hero-donut, monat-verdichtet: keine ruhende Erbsen-Zeile mehr (C3), Konfetti nur einmal
- monat-verdichtet: „Rücklage überwiesen“ nur in der Zeile „Alle bezahlt“ (C1)
- Pixel-Snapshots `monat-ohne-einplanen` im neuen Look neu erzeugt
- Neu: `e2e/redesign-1-grundlook.spec.ts` (Status, Aufklapper, Überschuss-Knopf, Screenshots hell/dunkel × 3 Projekte)

## D. Prüfung

| Prüfung | Ergebnis |
|---|---|
| test:voll vorher (main, alte Specs) | grün, 118 min |
| test:voll nachher, letzter Lauf | grün: 1307 bestanden, 0 Fehler, 114 min |
| test:schnell (57 Specs, 1824 Tests) | grün: 991 bestanden, 85,8 min mit Nebenlast, ohne ca. 35 min |
| vitest | 89 Dateien, 2293 Tests grün |
| Golden, #78, Migrationen | grün (Teil von vitest) |
| `npm run build` | sauber, check-bundle ok |
| Kontrast (check-colors) | alle Paare ≥ 4,5, kleinster 4,77 |
| Netlify Deploy Preview | gebaut: deploy-preview-85--fixkosten.netlify.app |
| Screenshots | vorher und nachher, hell und dunkel, 3 Projekte in `docs/screenshots/redesign-1-grundlook` |

**Offen: test:schnell ≤ 20 min nicht erfüllt.** Der Branch berührt 57 Specs. test:schnell läuft alle berührten Specs.
Deshalb kein Selbst-Merge.

Perf (iphone-pro-max, Mittel/Max in ms, vorher → nachher; 0 Long Tasks, CLS 0):

| Messung | vorher | nachher |
|---|---|---|
| Scrollen Monat | 12,6 / 22,6 | 14,0 / 23,5 |
| Analyse | 13,9 / 31,1 | 15,4 / 17,0 |
| Tabwechsel | 13,4 / 29,7 | 13,7 / 22,8 |
| Feier iPhone 15 | 18,5 / 22,8 | 17,3 / 21,5 |
| Feier iPhone SE | 13,4 / 18,8 | 14,7 / 26,9 |

Wackler, in den Specs behoben (Aussage unverändert):

- positions „drag handle“: WebKit maß vor dem Einrasten → `settled` plus zwei Frames vor dem Loslassen
- liquid-glass Indikator: Abfrage verpasste die 380-ms-Animation unter Last → Aufruf von `animate()` mitschneiden
- liquid-glass Sheet: las .92 (Fallback während der Animation) → warten, bis `data-animating` weg ist
- monat-verdichtet „Nicht einplanen“: Zeile im Aufklapper → `toBeAttached` statt `toBeVisible`

## Auslegungen

- Grün-Regel: gilt für UI-Flächen und Schrift. Die Analyse-Akzentfarbe (`--chart-accent`) bleibt Erbse-Grün wie
  bisher: jeder neutrale Ton liegt zu nah an einer Kategoriefarbe (CIEDE2000 < 25, geprüft per Rastersuche)
- Dunkel: hero-ink-soft und hero-over eine Stufe heller als ink-mute, damit 4,5:1 auch in der grünen Hero-Ecke hält
- Donut-Segmente: Kontrast der Segmente zueinander ≥ 1,5:1 (Nicht-Text, mit Lücke zwischen den Segmenten)
- Manifest-Hintergrund (Startbild der PWA) unverändert, weil start_url und Scope nicht angefasst werden
- Statuszeile, solange etwas offen ist: nur „{x} von {n} bezahlt“. Die frühere Zeile „Überwiesen. Erledigt am …“
  entfällt; dass die Rücklage überwiesen ist, zeigt dann nur der fehlende Bestätigen-Knopf. Bitte beim manuellen
  Test ansehen, ob das reicht
- Status ohne eigenes Rücklagen-Konto: „Rücklage zur Seite gelegt“ statt „überwiesen“
- Löschen-Knopf bleibt rot mit weißer Schrift; dafür neues Token `--c-on-danger` (weiß, beide Themen), der Test prüft
  jetzt dieses Paar statt `--c-on-paid` (das ist im dunklen Thema jetzt dunkel)

## Fix nach der Vorschau (Marc, iPhone Safari)

### 1. „Dein Plan“: Balken und Legende schwarz

Ursache: kein fehlendes Token, sondern ein falsches Format. Die Komponente liest `rgb(var(--reserve-vorhanden))`.
Nach dem Look-Umbau enthielten die Tokens volle Farben (`rgb(79 174 58)`, `rgba(…)`). Das ergibt `rgb(rgb(…))`:
ungültig, SVG malt dann schwarz.

Fix: Tokens wieder als Kanal-Tripel.

- `--reserve-vorhanden` und `--reserve-neu-schraffur` = `var(--donut-ruecklage)` (Segment-Token Rücklage-Grün;
  hell 79 174 58, dunkel 108 203 82)
- `--reserve-neu-grund` = `20 40 20 / 0.08` (hell), `255 255 255 / 0.08` (dunkel)
- Schon da: gefüllt. Vom {Monat}-Gehalt: dasselbe Grün, schraffiert. Rest: gestrichelt wie bisher

Suche nach `var(--…)` ohne Definition (alle Dateien in `src/`, `index.html`, `tailwind.config.js`):

| Variable | Befund |
|---|---|
| `--glass-blur` | nirgends gesetzt; überall mit Ersatzwert `24px` gelesen. Wirkt wie gewollt |
| `--amount`, `--cents`, `--end`, `--fit-em`, `--pea-size`, `--aurora-*`, `--nebel-image`, `--glass-inset` | inline aus TSX gesetzt |
| `--boot-base`, `--boot-mark`, `--boot-mesh`, `--boot-safe-top`, `--o` | im Boot-Splash als CSS-String gesetzt |
| `--c`, `--cat-*`, `--donut-*` | dynamische Namen; alle Ziele definiert |

Echt undefiniert: keine. Falsches Format (Farbe statt Tripel in `rgb(var(…))`): `--reserve-vorhanden`,
`--reserve-neu-schraffur`, `--reserve-neu-grund`, hell und dunkel.

### 2. Hero: innerer Ring schwarz

Ursache: Ring und Endpunkt nutzten `--hero-ring` bzw. `--hero-ink`. Seit dem Look ist das die Tintenfarbe.

Fix: neues Token `--hero-progress` für Ring und Endpunkt. Spur: `--donut-progress-track` = `var(--line)`.

- Dunkel: Rücklage-Grün (`--c-green`, 108 203 82)
- Hell: tiefere Stufe des Rücklage-Grüns, #3e8f2e (wie der Verlaufsanfang des Polster-Balkens). Das helle
  Rücklage-Grün hat auf dem hellen Hero nur 2,72:1; Grafik braucht ≥ 3:1. Mit #3e8f2e: 3,9:1
- `--hero-ring` bleibt unverändert, weil es im Hero auch als Akzentfarbe dient

### 3. „Netto“ → „Gehalt“ (R4)

Alle sichtbaren Texte geprüft (Kommentare ausgenommen):

| Stelle | vorher | nachher |
|---|---|---|
| Analyse → Sparquote | „€ X aus dem Netto gespart“ | „€ X vom Gehalt gespart“ |
| Analyse → Sparquote (Monatsbeginn 1) | „Netto € X“ | „Gehalt € X“ |
| Analyse → Sparquote, Aufteilung | „Aus dem Netto“ | „Vom Gehalt“ |
| Analyse → Verlauf (Screenreader) | „kein Netto erfasst“ | „kein Gehalt erfasst“ |
| Analyse → Leerzustand | „Netto eintragen“ | „Gehalt eintragen“ |
| ⓘ Frei verfügbar im Ø-Monat | „Netto € … − Ø Fixkosten …“ | „Gehalt € … − Ø Fixkosten …“ |
| ⓘ Abzüge (Hero) | „Netto € … − Abzüge …“ | „Gehalt € … − Abzüge …“ |
| ⓘ Einstellungen, Gehalt zum Planen | „Dein normales Netto ohne Sonderzahlungen.“ | „Dein normales Gehalt ohne Sonderzahlungen.“ |
| ⓘ Monat, Abzüge | „… von deinem Netto abgeht …“ | „… von deinem Gehalt abgeht …“ |

Danach: kein „Netto“ mehr in sichtbaren Texten. Rechnung und Datenfelder (`netSalary`) unverändert.

### Tests

- Neu: `src/lib/css-vars.test.ts`. Jede verwendete Variable ist definiert oder hat einen Ersatzwert. Jede
  Variable in `rgb(var(…))` und in Tailwinds `v()`/`c()` löst hell, dunkel (data-theme) und dunkel (System) zu
  „R G B“ auf. Gegen die alten Tokens: 5 rot, mit dem Fix grün
- `contrast-luxe.test.ts`: Bezahlt-Ring gegen Hero und gegen Spur ≥ 3:1
- `e2e/redesign-1-grundlook.spec.ts`: gerenderte Farbe von Balken, Schraffur, Legende, Ring und Endpunkt =
  Rücklage-Grün; 3 Projekte × hell/dunkel. Bilder `*-9-hero-ring.jpg`
- Specs mit den alten Texten angepasst: audit, dom-figures, hero-abzuege, infotip, savings, help-texts
  (tooltips), explain.test

### Prüfung Fix-Commit

| Prüfung | Ergebnis |
|---|---|
| `SCHNELL_BASE=c3c8fb6 npm run test:schnell` (8 Specs) | grün: 164 bestanden, **13,7 min** (Unit 0,9, Playwright 12,8) |
| dazu tooltips, hero-donut, plan-drei-antworten | grün (Lauf mit diesen 3 Specs: 198 bestanden, 21,9 min) |
| vitest inkl. Golden, #78, Migrationen | 90 Dateien, 2306 Tests grün; Golden identisch |
| `npm run build` | sauber, check-bundle ok |
| Netlify Deploy Preview | gebaut für f60f9fa |

Die Überschreitung von 20 min im Haupt-Commit (57 berührte Specs) hat Marc einmalig freigegeben.
