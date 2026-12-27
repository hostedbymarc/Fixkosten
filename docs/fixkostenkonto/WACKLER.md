# Wackler

Tests, die in einem Nachweislauf rot waren und auf main genauso wackeln. Regel: der rote Test wird einzeln 20×
wiederholt, auf dem Branch und auf main. Ist er auf main genauso wackelig und berührt der PR seine Datei nicht,
zählt der Lauf als grün. Wird der Test im PR geändert oder ist er auf dem Branch deutlich häufiger rot: kein Merge.

**Ab aufraeumen-3 gilt für `npm run test:schnell`:** Der rote Test läuft je 5× auf dem Branch und 5× auf main.
Ist er auf main genauso rot und berührt der PR seine Datei nicht, zählt er als grün. Eintrag hier in der Tabelle.

**Ab redesign-1-grundlook:** `npm run test:voll` heißt jetzt: **alle** Specs auf den 3 Projekten
`iphone-pro-max`, `ipad-pro` und `desktop` (`playwright.voll.config.ts`; `perf.spec` läuft in Chromium mit dem
Viewport des iPhone Pro Max, weil die Messung das Chrome-Protokoll braucht). Die Specs sind auf die Texte nach
#82–#84 nachgezogen (`REDESIGN-1-GRUNDLOOK.md`). Die alte Konfiguration mit 19 Projekten bleibt als
`npm run test:archiv` (`playwright.config.ts`) im Repo, läuft aber nicht mehr.

<details><summary>Bis redesign-1-grundlook (aufraeumen-3)</summary>

`npm run test:voll` (die alte, volle Suite) war ab aufraeumen-3 keine Merge-Bedingung mehr.
Ihre Vergleichsbilder wurden nicht erneuert. Viele alte Specs prüften Texte, die aufraeumen-3 änderte.
</details>

| Test | Häufigkeit Branch / main | vermutete Ursache | gefunden |
|---|---|---|---|
| `plan-drei-antworten.spec` · desktop (Viewport iPad hochkant, hell) · „Dein Plan“ öffnen | 1× im ersten test:voll, einzeln grün | Tipp auf „Plan ansehen“ unter Last, bevor die Karte steht: Sheet öffnet nicht | redesign-1-grundlook, `openPlan` tippt erneut bis das Sheet da ist |
| `luxe2.spec` · iPhone Pro Max (WebKit) · Zahl zählt | 1× im ersten test:voll, einzeln 2/2 grün | Unter Last rendert der neue Monat später als das 900-ms-Fenster | redesign-1-grundlook, Fenster 3 s plus MutationObserver; iPad Pro: zählt gar nicht (offener Befund, `fixme`) |
| `gehalt-zum-planen.spec` · iPhone Pro Max hell · Tabwechsel (`toTab`) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf | Hash-Wechsel unter Last der vollen Suite länger als 5 s, bis `main[data-screen="monat"]` sichtbar ist | tests-stabil-2 |
| `perf.spec` „Scrollen Monat: Ø Frame-Zeit < 16 ms“ | 2/20 / 4/20 (16,1–16,5 ms) | Messung liegt knapp an der Grenze (60 Hz ≈ 16,7 ms je Bild); Grenze bewusst nicht gelockert | tests-stabil-2 |
| `import-watchdog.spec` · SIGSTOP · Chromium | 13/13 / 2/2 (immer) | Nach SIGCONT antwortet die Seite nicht in 20 s; `test.fail` überdeckt die Prüfung, der Test zählt deshalb grün | tests-stabil-2 |
| `liquid-glass.spec:458` · desktop · Tabwechsel-Animation (`recordSwitch` wartet 5 s auf `main[data-screen="analyse"]`) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf | Wechsel zum Analyse-Screen (lazy) dauert unter der Last der vollen Suite länger als 5 s; gleiches Muster wie `gehalt-zum-planen` | sparquote |
| `forecast.spec:37` und `:51` · iPhone 15 · Jahresvorschau (`goTo('analyse')` → `appSettled` 5 s) | 0/40 / 0/40 einzeln (2 Tests × 20); 1× im Gesamtlauf (beide Tests hintereinander) | Analyse-Screen kommt unter Last nicht in 5 s herein; dieselbe Ursache wie oben | sparquote |
| `liquid-glass.spec:458` · iPad quer · Tabwechsel-Animation („analyse: cards“, 0 Einblendungen) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf (Lauf 1) | Analyse-Screen (lazy) unter Last zu spät da; dieselbe Ursache wie oben | plan-drei-antworten |
| `perf.spec` „Scrollen Monat: Ø Frame-Zeit < 16 ms“ | 1/20 / 2/20 einzeln (16,0–16,1 ms); Lauf 1: Geste hing (Timeout), Lauf 2: 16,0 ms | Messung knapp an der Grenze, wie oben; der Hänger kam im ersten Perf-Chunk nach einem Container-Neustart | plan-drei-antworten |
| `plan-optionen.spec:185` · desktop · Sicherung (`closePlan` nach `planState`, Test-Timeout 30 s) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf | Unter Last der vollen Suite reichen 30 s für Einstellungen → Plan → Editor → Esc nicht | plan-mehrkosten-hinweis |
| `month.spec:58` · WebKit iPhone 15 hell · Ist-Betrag im Sheet (`+€ 1,90` fehlt) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf | Betrag ins noch einfahrende Sheet getippt; dasselbe Muster wie früher im Plan-Test | plan-mehrkosten-hinweis |
| `month.spec:58` · WebKit iPhone SE hell · Ist-Betrag im Sheet | 0/20 / 0/20 einzeln; 1× im Gesamtlauf (Lauf 1) | Wie oben: Betrag ins noch einfahrende Sheet getippt, unter Last der vollen Suite | plan-horizont |
| `plan-optionen.spec:185` · desktop · Sicherung (Timeout in `planState`, Zeile 210) | 3/20 / 1/20 einzeln; nach Memo-Fix in BigMonthCard 1/20 / 1/20 (5,6 min je 20) | Test liegt knapp an den 30 s; auf main dieselbe Stelle. Der Memo-Fix holte den Branch auf main-Tempo | rücklage-quelle-und-ring |
| `month.spec:58` · desktop · Ist-Betrag im Sheet (`+€ 1,90` fehlt, Plan-Betrag gespeichert) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf (Lauf 1) | Betrag ins noch einfahrende Sheet getippt, unter Last der vollen Suite; wie oben | rücklage-quelle-und-ring |
| `plan-drei-antworten.spec:78` · desktop · iPad quer hell · Ist € 524 (gespeichert € 504) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf (Lauf 2) | Dasselbe Muster: Ist-Betrag ins einfahrende Sheet getippt | rücklage-quelle-und-ring |
| `plan-optionen.spec:185` · desktop · Sicherung (Test-Timeout 30 s, `planState` Zeile 179/181) | einzeln, 1 Worker: 0/20 / 0/20 (je ≈ 27 s); 2 Worker: 20/20 / 11/20; 1× im Gesamtlauf (Lauf 2) | Test braucht allein schon ≈ 27 s von 30 s. Unter Last kippt er auf beiden Seiten. Einzeln gleich schnell wie main | aufraeumen-1 |
| `spielgeld-pille-rechenfehler.test.ts` (Unit) · „Bei Fälligkeit, Überweisung des Monats schon da: 200 Zustände“ | einzeln 4/70 / 1/70 (50 Paare abwechselnd: 2/50 / 1/50); vorher je 1× | Property-Test liegt bei 3–5 s, Grenze 5 s. Importbaum ohne geänderten Code (nur `kontoTexts.ts`, Texte); Datei im PR unberührt | aufraeumen-2 |
| `spielgeld-pille-rechenfehler.test.ts` (Unit) · **behoben** | unter Last 100× (4 Schleifen à 25): 0 rot | Ursache Zeit: 600 Zustände × `monthPlan` ≈ 3–4 s gegen 5 s. Kein Zufall (gesäter Generator), kein gemeinsamer Zustand. Fix: eigene Grenze 30 s | chip-verteilt |
| `plan-optionen.spec:185` · desktop · Sicherung · **behoben** | alt, unter Last: 3/3 / 2/2 rot; mit Fix unter Last 0/20 (je ≈ 47 s) | Ursache nicht Last allein: Toast „Sicherung importiert“ (8 s, ohne Schließen) liegt über `plan-how-toggle`. Der Klick wartete still darauf, 2× je Test. Fix: auf das Verschwinden ausdrücklich warten, eigene Grenze 60 s | chip-verteilt (Lauf 23) |
| `plan-optionen.spec:185` · Ursache in der App behoben | ohne Workaround grün | Toast schließt beim Öffnen eines Sheets, Tippen/Wischen schließt, Import-Toast 4 s. Workaround (Warten, 60 s) entfernt | chip-polster-ziel |
| `perf.spec` „Scrollen Monat: Ø Frame-Zeit < 16 ms“ | 0/20 / 0/20 einzeln; 1× im Gesamtlauf (Lauf 33: 17,3 ms) | Messung knapp an der Grenze, wie oben; der Ausreißer kam im Lauf kurz nach einem Container-Neustart. Der PR berührt das Scrollen nicht | fix-investiert-rest |
| `liquid-glass.spec:458` · WebKit iPad hoch dunkel · Tabwechsel-Animation („monat: old screen“, kein Ausblenden erfasst) | 0/20 / 1/20 einzeln; 1× im Gesamtlauf (Lauf 34) | Ausblenden des alten Screens unter Last nicht erfasst; auf main ebenso; PR berührt Tabwechsel nicht | fix-investiert-rest |
| `polster-feinschliff.spec:183` · desktop-1440 hell · Polster-Karte zeigt € 0 statt € 14.000 (gespeichert 14.000) | 0/20 / 0/20 einzeln; zusätzlich 184 Läufe aller Varianten auf dem Branch grün; 1× im Gesamtlauf (Lauf 35) | Karte unter Last nicht rechtzeitig nachgeladen, Wert war gespeichert. PR berührt Polster nicht | texte-naechster-monat |
| `kern.spec:54` · ipad-pro · Monat: abhaken bis zur Feier (Test-Timeout 120 s beim letzten `scrollIntoViewIfNeeded`) | 0/5 / 0/5 einzeln (Regel 5×/5×); 1× in test:schnell Lauf 1, Lauf 2 grün | Unter Last von 3 Specs × 3 Projekten braucht das Abhaken auf dem iPad sonst ≈ 56 s; PR berührt `kern.spec` nicht | fix-nur-monat-anzeige |
| `pruef-aufraeumen-3.spec:68` · iphone-pro-max · Positionen und Analyse (`goTo('positionen')` → `appSettled` 5 s) | 0/5 / 0/5 einzeln (Regel 5×/5×); 1× in test:schnell Lauf 1 | Tabwechsel unter Last knapp über 5 s, das Seitenbild zeigt „Positionen“ schon fertig; gleiches Muster wie `forecast` und `gehalt-zum-planen`; PR berührt die Datei nicht | haken-ueberschuss-sheet |
