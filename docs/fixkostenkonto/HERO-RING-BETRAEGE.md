# Hero-Ring: Beträge

Branch `hero-ring-betraege` gegen `main` (Basis `32661c1`, nach #66 sparquote).

Rahmen:
- Datenbankname, Subdomain, Service-Worker-Scope und `start_url` bleiben gleich.
- Es gibt keinen Dexie-Sprung und kein neues Feld im Export.
- Neu ist nur der Geräte-Eintrag `heroRingView` (meta, wie „So teilt sich dein Gehalt“).
- Keine Rechnung ändert sich. Die Beträge kommen aus `monthFigures()`, aus denselben Rechnungen wie „x von n bezahlt“.
- Vorlage: Design-Canvas Screen 8. Ich konnte ihn nicht öffnen. Gebaut ist nach den Maßen im Auftrag.
- Du-Form, höchstens 12 Wörter je Satz, nur erfundene Testdaten.

## Punkte

| Punkt | erledigt | Beleg |
|---|---|---|
| 1 Ring = min(310 px, Innenbreite der Karte); viewBox 236, Geometrie skaliert | ✓ | `HeroDonut.tsx` (`max-width: 310px`, `aspect-square`); E2E Breite = min(310, Innenbreite) ± 1 px, mittig, alle Viewports |
| 1 4 px Abstand oben und unten | ✓ | `my-1` am Ring |
| 2 Ring ist ein Button (≥ 44 × 44), aria-label nennt Ansicht und „Tippen zeigt …“ | ✓ | `hero-donut-toggle`; E2E aria-label in A und B |
| 2 Ansicht A: „58 %“ + „11 VON 19 / BEZAHLT“, Abstand 14 px, Zeilenhöhe 1,7 | ✓ | `Percent` |
| 2 Ansicht B: Betrag 24/600 mit Cent 14/500 gedämpft, 9 px, „BEZAHLT“, Linie 32 × 1 (Weiß 20 %, 11/10 px), „€ …“ 12/500, 7 px, „NOCH OFFEN“ | ✓ | `Euros`; E2E Texte und Versalien |
| 2 zwei Punkte 6 × 6, Abstand 6, aktiv Weiß, sonst Weiß 35 %, aria-hidden | ✓ | `hero-donut-dots`; E2E aktiver Punkt wechselt |
| 2 Ansicht je Gerät merken; Überblendung 150 ms, ohne bei reduzierter Bewegung | ✓ | meta `heroRingView`; E2E über Neustart; `motion-reduce:transition-none` |
| 2 Mitte höchstens 150 px bzw. Innen-Durchmesser − 2 × 12; nowrap; nie am inneren Ring; Stufen 24 → 20 → 18 | ✓ | `middleWidth`, `insideCircle`, `amountSize`; Unit Stufen; E2E jede Textecke im inneren Ring (A und B, € 12.345,67) |
| 3 bezahlt = Ist-Betrag der abgehakten, offen = Plan der übrigen | ✓ | `billsAmounts(monthFigures)`; Unit Beispiel 95 / 250, Ist ≠ Plan |
| 3 keine Rechnungen: „–“ / „KEINE RECHNUNGEN“ | ✓ | Unit; `data-kind="none"` |
| 3 alles bezahlt: „NOCH OFFEN“ entfällt, „ALLES BEZAHLT“ | ✓ | Unit; E2E nach dem Abhaken aller Rechnungen |
| 4 Token `--donut-fehlbetrag` (Koralle), ≥ 3:1, klar anders als Amber | ✓ | `tokens.css`; Kontrast-Test (Farbton ≥ 20°, Abstand ≥ 40); E2E Pixel im Segment nie Amber |
| 4 Segment mit Schraffur (SVG-Pattern, 45°, 2 px Linien) und „−“ am Beginn | ✓ | `FehlbetragPattern`; E2E `data-pattern`, Pixel: Koralle und dunklere Linien |
| 4 Legende: Quadrat im selben Muster, Betrag mit „−“ | ✓ | `FehlbetragSwatch`; E2E |

## Neues Token

| Token | Wert | hell: from / to | dunkel: from / to |
|---|---|---|---|
| `--donut-fehlbetrag` | 255 190 172 (Koralle) | 6,82 / 3,10 | 9,50 / 4,09 |
| zum Vergleich `--donut-spielgeld` | 255 228 150 (Amber) | 8,67 / 3,94 | 12,08 / 5,20 |

Koralle und Amber liegen im Farbton etwa 32° auseinander. Dazu kommt die Schraffur.

Ohne Kontrastanspruch (Punkte und Linie):
- `--donut-dot-on` Weiß
- `--donut-dot-off` Weiß 35 %
- `--donut-rule` Weiß 20 %

## Neue Texte

| Schlüssel | Text | Wörter |
|---|---|---|
| `donut.open` | noch offen | 2 |
| `donut.aria.amounts` | {bezahlt} bezahlt, {offen} noch offen. | 5 |
| `donut.aria.allPaid` | {bezahlt} bezahlt, alles bezahlt. | 4 |
| `donut.aria.none` | Keine Rechnungen. | 2 |
| `donut.tap.amounts` | Tippen zeigt die Beträge. | 4 |
| `donut.tap.percent` | Tippen zeigt den Anteil. | 4 |

„bezahlt“, „keine Rechnungen“ und „alles bezahlt“ gab es schon.

## Entscheidungen

- **Lage der Mitte:** Die Stufen prüfen jede Textzeile und die Linie gegen den inneren Ring, nicht nur die Breite. Bei kleinem Ring wird der lange Betrag so eine Stufe kleiner.
- **Abstände der Schraffur:** 2 px Linien im Abstand von 6 px, gleich auf jedem Bildschirm. Die Linien sind Kartengrün mit 45 % Deckkraft.
- **„−“:** Es steht am Beginn des Segments, im Uhrzeigersinn. Das ist direkt nach dem letzten Kostensegment.
- **Betrag des Fehlbetrags in der Legende:** Er steht jetzt in heller Schrift statt Butter. So hat er vollen Textkontrast. Muster und „−“ zeigen ihn als Fehlbetrag.
- **Überblendung:** Sie läuft nur beim Wechsel durch dich. Die gemerkte Ansicht erscheint beim Start ohne Blenden.
- **Screen-Reader:** Das Ringbild behält seine Beschreibung der Segmente. Der Button beschreibt die Mitte. Die bisherige versteckte Zeile mit dem Fortschritt entfällt, weil der Button ihn nennt.

## Testergebnisse

- **Unit-Tests:** 1758 grün in 70 Dateien. Neu ist `src/lib/heroRing.test.ts`: Beträge, keine Rechnungen, alles bezahlt, Ist ≠ Plan, Schriftstufen. Die Kontrastprüfung hat Koralle dazubekommen.
- **Build:** `pnpm build` (tsc, check-colors, check-glass-layers, check-print-glass, check-bundle) ist sauber.
- **Migrationstests** (v1 → aktuell) sind grün und unverändert.
- **Neue E2E:** `e2e/hero-ring.spec.ts`, 6 Viewports × hell/dunkel: 12 von 12 grün.
- **Angepasste E2E:** `hero-donut.spec` prüft die Ringgröße jetzt als min(310 px, Innenbreite) statt 236 px.

**Volle Suite ohne Retries, 2 Läufe** nach der letzten Code-Änderung (`8fb594a`): beide 19 von 19 Projekten grün. Es gab keinen roten Test, also auch keinen Wackler.

| Projekt | bestanden (je Lauf) | übersprungen | rot |
|---|---|---|---|
| desktop 1–5/5 | 705 | 40 | 0 |
| iphone-15 | 269 | 476 | 0 |
| iphone-pro-max | 241 | 504 | 0 |
| ipad-portrait | 257 | 488 | 0 |
| ipad-landscape | 245 | 500 | 0 |
| perf (Grenzen aus #59) | 3 | 0 | 0 |
| perf-feier | 2 | 0 | 0 |
| WebKit iPhone SE hell/dunkel | 212 | 54 | 0 |
| WebKit iPhone 15 hell/dunkel | 230 | 36 | 0 |
| WebKit iPad hoch hell/dunkel | 228 | 38 | 0 |
| WebKit iPad quer hell/dunkel | 216 | 50 | 0 |
| **Summe** | **2608** | | **0** |

- Ein Container-Neustart hat Lauf 2 im Teil iPhone 15 unterbrochen. Ich habe den Teil verworfen und neu gestartet. Er lief danach grün durch.
- **Netlify-Vorschau:** baut grün (`deploy-preview-67--fixkosten.netlify.app`).

## Screenshots

`docs/screenshots/hero-ring/`, je Viewport hell und dunkel:
- `vorher/…-ring.jpg`, `vorher/…-fehlbetrag.jpg`: `main` mit denselben Testdaten (Fehlbetrag noch Amber)
- `…-a-prozent.jpg`: Ansicht A
- `…-b-betraege.jpg`: Ansicht B mit € 12.345,67
- `…-fehlbetrag.jpg`: Karte mit Fehlbetrag und offener Legende

## Merge

Squash-Merge nach `main` nach zwei grünen Läufen (Merge-Regel). Die Merge-SHA steht im Abschlussprotokoll.

## Hinweis Production-Deploy

Der Merge nach `main` löst den gewohnten Deploy aus. Es gibt keinen Dexie-Sprung und keine Schreibaktion beim Start.

Die gemerkte Ansicht liegt nur auf dem Gerät. Beim ersten Start zeigt jedes Gerät Ansicht A.

Nach dem Deploy zu prüfen:
- Der Ring ist auf dem iPhone fast kartenbreit.
- Antippen zeigt die Beträge. Nach dem Neustart bleibt die Ansicht.
- Ein Monat mit Fehlbetrag zeigt Koralle mit Schraffur.
