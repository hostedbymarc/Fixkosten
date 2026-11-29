# tests-stabil-2

Keine Produktänderung. Der Start-Screen-Befund ist kein echter Fehler (siehe unten). Alle Änderungen liegen in `e2e/`.

## Tabelle

| Test | Ursache | Fix | Beleg vorher → nachher (rot/50) |
|---|---|---|---|
| `start-screen.spec` erster Paint | Leere Datenbank: die App blendet den Start-Bildschirm sofort aus (200 ms) und zeigt den Einrichtungs-Dialog. Unter CPU 6× kam das „App-Start“-Bild oft erst danach – gezählt wurden die weißen Dialog-Knöpfe. | Zustand vor und nach dem Bild lesen: Start-Bildschirm vorn → wie bisher geprüft; sonst nie Weiß außerhalb des Dialogs. Grenze < 0,1 % unverändert. Neu: ganzer App-Start Bild für Bild (Screencast), Gegenprobe mit künstlichem Blitz. | main 7/50, Branch 9/50 → 0/50 |
| `liquid-glass.spec:645` Balken | Unter Last kommt das erste Bild einer Animation später; der Test verglich Bildzeiten mit festem 20-ms-Fenster. | Plan der App prüfen: jeder `animate()`-Aufruf mit Zeitpunkt und Delay. Balken starten nicht vor dem Ende der Karten; 20 ms Versatz exakt aus den Delays eines Durchgangs. | unter CPU-Last 5/50 → 0/50 (ohne Last 0/50) |
| `setup.spec` WebKit iPhone 15 dunkel | Engine-Absturz bei `page.reload` spät in langen Läufen. Einzeln nicht nachstellbar (main 0/50). | Neuer Kontext mit derselben IndexedDB (`storageState({ indexedDB: true })`) statt Reload. | 0/50 → 0/50 (Absturz nur im Gesamtlauf) |
| `import-watchdog.spec` SIGSTOP (im Nachweis aufgefallen) | 1. Der Stopp kam per Konsole verzögert, unter Last war der Import schon fertig → kein Hänger. 2. Danach: Stopp traf die Seite vor der Bestätigung der Dateiauswahl → Deadlock bis Timeout. | Seite wartet nach „committed“ 5 s (der Stopp trifft sicher); Dateiauswahl wird erst nach SIGCONT abgewartet. | WebKit 1/4 → 0/8, Chromium 0/13 |
| `monat-ohne-einplanen.spec` Pixelvergleich (im Nachweis aufgefallen) | Zwei gleiche Aufnahmen einer 1658 px hohen Liste dauerten unter Last einmal länger als 5 s. Die Seite stand still (gemessen). | Bild wartet bis 20 s. Vergleich bleibt exakt (`maxDiffPixels: 0`). | 0/40 → 0/40 (einmal im Gesamtlauf) |

## Start-Bildschirm: kein weißer Blitz

- `html` und `body` tragen ab dem ersten Byte die Grundfarbe (inline in `index.html`).
- Der Einrichtungs-Dialog erscheint erst, wenn der Start-Bildschirm entfernt ist.
- Neuer Test: der ganze App-Start Bild für Bild unter CPU 6× und langsamem Netz, 10 Viewport-Fälle. Kein Bild mit Weiß außerhalb des Dialogs.
- Gegenprobe: ein künstlicher weißer Blitz beim Ausblenden wird erkannt.
- Standalone-Modus (iOS): dasselbe `index.html`, Startbilder in der Grundfarbe. In Chromium nicht nachstellbar – Begründung, kein Testbeleg.

## Volle Suite ohne Retries (Commit 3dce599)

| Lauf | Teile | Ergebnis |
|---|---|---|
| 1 | 19/19 | grün |
| 2 | 19/19 | grün |
| 3 | 2/19, abgebrochen | rot: `gehalt-zum-planen.spec` (Desktop, iPhone Pro Max hell) – nach Hash-Wechsel kam `main[data-screen="monat"]` nicht in 5 s |

Frühere Läufe dieses Sprints fanden nacheinander den Watchdog-Test, den Pixelvergleich und einmal `perf` „Scrollen Monat“ (Ø 16 ms bei Grenze < 16 ms). Jeder dieser Fehler lag in einer Datei, die vorher nicht geändert war.

## Offen

- `gehalt-zum-planen.spec`: Tabwechsel unter Last länger als 5 s – gleiche Art wie oben, nicht behoben.
- `perf` „Scrollen Monat“: einmal genau an der Grenze (16 ms). Grenze nicht gelockert.
- `import-watchdog.spec` Chromium: nach SIGCONT antwortet die Seite nicht in 20 s; `test.fail` überdeckt das. Genauso auf main.

## Merge

Nicht gemergt. Die Merge-Regel verlangt drei grüne Läufe in Folge; Lauf 3 war rot.
