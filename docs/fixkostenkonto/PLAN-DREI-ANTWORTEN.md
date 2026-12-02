# Sprint plan-drei-antworten

„Dein Plan“ beantwortet nur noch drei Fragen.
Grundlage: Sprint-Prompt plus Entscheidung „1A und 2A“.

## Punkte

| Punkt | erledigt | Beleg |
|---|---|---|
| Untertitel „Für unregelmäßige Zahlungen. Ab {Monat}-Gehalt.“ | ja | `plan3.sub`, E2E `plan-sub` |
| ① Zur Seite legen: Betrag, „vom {Monat}-Gehalt“, gedeckt/fehlt, „Wofür?“ | ja | `SetCard`, E2E ① = Rücklage der Monatskarte |
| ① Betrag 0: „Diesen Monat nichts zur Seite legen ✓“ | ja | `plan-set-zero` |
| ② Schon vorhanden: Betrag, „von € nötig“, Balken, Legende in % | ja | `HaveCard`, `HaveBar` |
| ② „Seit {25.}: n bezahlt · € Summe“ | ja | E2E „Seit 25.10.: 1 bezahlt · € 524,00“ |
| ② „Als Nächstes fällig“: max. 5, „Alle anzeigen ›“ | ja | `plan-next-row`, `plan-next-all` |
| ② Bezahlte Zeile mit ✓ und Ist, „+ € 20,00 teurer · aus der Rücklage bezahlt“ | ja | E2E `plan-paid-row`, `plan-paid-extra` |
| ③ Übrig nach allem = Überschuss der Monatskarte | ja | E2E ③ = `dein-monat-free-value`, vor und nach dem Haken |
| ③ „Nächste Monate“ offen: aktueller + 2, „eingetragen/geplant“, „aus dem Polster“ | ja | `leftMonths()`, Unit + E2E |
| „Wie wird angespart?“ eingeklappt, Segmente, „Eigene“ nur bei custom, ⓘ, Editor | ja | `HowSection`, E2E Tastatur Enter/Leertaste |
| Polster-Ziel-Karte, Antworten, Vorschläge, Polster-Texte entfernt | ja | E2E: „Polster deckt/reicht“ = 0 |
| „Nächster großer Monat“ ohne „Polster deckt es“ | ja | `BigMonthCard`, E2E gehalt-zum-planen |
| Höchstens eine Warnung je Screen | ja | ① vor ③; ③ warnt nur ohne ①-Warnung |
| Abhaken im Monat sofort sichtbar, Zeile blendet 150 ms ein | ja | `.anim-row-in`, reduzierte Bewegung ohne |
| Farben nur über Tokens | ja | `--reserve-vorhanden`, `--reserve-neu-schraffur`, check-colors grün |
| monthCard()/monthPlan() unverändert | ja | kein Diff in `monthCard.ts`, `monthPlan.ts` |
| reserveSummary() rein, in Cent, getestet | ja | `reserveSummary.test.ts`, 19 Tests |
| Plan- und Spar-Modi in Daten und Logik unverändert | ja | kein Diff in `settings.ts`, `kontoActions.ts` |
| Datensicherheit (Dexie, Export, Import, SW, Subdomain) | ja | keine Änderung, Migrationstests grün |

## Woher kommt „angespart“?

Aus `monthPlan()`, unverändert (Entscheidung 1A).
Der Topf heute wird in Fälligkeitsreihenfolge verteilt.
Das ergibt `BigPayment.saved` je Zahlung.
Vorhanden = Stand + bestätigte Überweisungen − Rechnungen seither.
Abgehakte Zahlungen fallen in `reserveSummary()` aus „nötig“.
Sie fallen auch aus „Als Nächstes fällig“.

## Rechnet monthCard Mehrkosten?

Ja, aber je nach Modus anders. Nichts davon wurde geändert.

| Fall | ① | ③ Übrig |
|---|---|---|
| „Bei Fälligkeit“, Rücklage-Zahlung + € 20 | Summe ① über Folge-Gehälter + € 20 | Zahlungsmonat gleich |
| „Gleichmäßig“, Rücklage-Zahlung + € 20 | + € 10 | − € 10 |
| Girokonto-Rechnung + € 20 | – | − € 20 |

Golden-Beispiel (Topf € 500, Kfz € 360 im Dezember, Steuerberater):

| | vorher | Kfz abgehakt, Ist € 380 | Haken weg |
|---|---|---|---|
| vorhanden | 500,00 | 120,00 | 500,00 |
| Kfz | offen 360,00 | ✓ | offen 360,00 |
| Steuerberater angespart | 140,00 | 120,00 | 140,00 |
| Mehrkosten | – | 20,00 | – |
| nötig | 360,00 | 0,00 | 360,00 |
| ① (Bei Fälligkeit) | 0,00 | 0,00 | 0,00 |

Im Jänner-Gehalt steht beim Steuerberater „€ 20,00 mehr, wegen Kfz-Versicherung“.

## Abweichungen und Befunde

- „Dein Spielgeld“ bleibt in ③. Sonst gäbe es keinen Ort zum Ändern.
- Offene Zahlungen des laufenden Zeitraums stehen in „Als Nächstes fällig“.
  Sie zählen nicht zu „nötig“. Die Überweisung dieses Monats hat sie schon gedeckt.
- Befund Hotel Lissabon: gelöst im Nachtrag `plan-mehrkosten-hinweis` (unten).
- Die Tabelle „Deine nächsten Gehälter“ (12 Zeilen) ist weg.
  Ältere Specs prüfen jetzt ③ „Nächste Monate“ (3 Zeilen).

## Neue Texte

| Schlüssel | Text | Wörter |
|---|---|---|
| plan3.sub | Für unregelmäßige Zahlungen. Ab {gehalt}. | 5 |
| plan3.set | Zur Seite legen | 3 |
| plan3.set.from | vom {gehalt} | 2 |
| plan3.set.covered | Damit sind alle Zahlungen bis {monat} gedeckt. | 7 |
| plan3.set.missing | Bis {monat} fehlen noch {betrag}. | 5 |
| plan3.set.zero | Diesen Monat nichts zur Seite legen | 6 |
| plan3.set.what | Wofür? {n} Zahlungen | 3 |
| plan3.set.what.one | Wofür? 1 Zahlung | 3 |
| plan3.row.due | fällig {datum} | 2 |
| plan3.row.dueMonth | fällig im {monat} | 3 |
| plan3.row.rate | Rate {k} von {m} | 4 |
| plan3.row.last | letzte Rate | 2 |
| plan3.row.even | gleichmäßig angespart | 2 |
| plan3.row.extra | {betrag} mehr, wegen {zahlung} | 4 |
| plan3.row.round | Aufgerundet | 1 |
| plan3.row.sum | Summe | 1 |
| plan3.row.evenSum | Gleichmäßig pro Monat | 3 |
| plan3.have | Schon vorhanden | 2 |
| plan3.have.of | von {betrag} nötig | 3 |
| plan3.have.legend.have | vorhanden {prozent} % | 3 |
| plan3.have.legend.new | dieses Gehalt {prozent} % | 4 |
| plan3.have.ok | Danach bis {monat} alles gedeckt. | 5 |
| plan3.have.miss | − {betrag} fehlen bis {monat}. | 4 |
| plan3.have.since | Seit {datum}: {n} bezahlt · {betrag} | 5 |
| plan3.have.next | Als Nächstes fällig | 3 |
| plan3.have.all | Alle anzeigen › | 2 |
| plan3.have.less | Weniger anzeigen | 2 |
| plan3.have.saved | {betrag} angespart | 2 |
| plan3.have.paid | bezahlt | 1 |
| plan3.have.extra.salary | + {betrag} teurer · aus dem {gehalt} | 6 |
| plan3.have.extra.spread | + {betrag} teurer · verteilt auf {n} Gehälter | 7 |
| plan3.have.extra.pot | + {betrag} teurer · aus der Rücklage bezahlt | 6 |
| plan3.left | Übrig nach allem | 3 |
| plan3.left.text | Nach Fixkosten, Rücklage, Vermögensaufbau und Spielgeld. | 6 |
| plan3.left.months | Nächste Monate | 2 |
| plan3.left.salary | Gehalt {betrag} · {art} | 3 |
| plan3.left.entered | eingetragen | 1 |
| plan3.left.planned | geplant | 1 |
| plan3.left.cushion | aus dem Polster | 3 |
| plan3.how | Wie wird angespart? {modus} | 4 |
| plan3.how.recommended | empfohlen | 1 |
| plan3.how.custom | Eigene | 1 |
| plan3.how.edit | Einzelne Zahlungen anpassen › | 3 |

## Tests

| Prüfung | Ergebnis |
|---|---|
| Unit (vitest, alle) | 71 Dateien, 1818 Tests grün |
| `reserveSummary.test.ts` | 19 Tests grün (Golden, Mehrkosten, Modi, Cent, ① = Karte, ③) |
| Migration / DB (`src/db`) | 21 Dateien, 178 Tests grün |
| `pnpm build`, `tsc -b`, `check-colors` | grün |
| E2E `plan-drei-antworten` | 12 Viewports grün; korrigierter Test 20/20 auf desktop-1440 hell |
| Nachweislauf 1 (alle Projekte, ohne Retries) | 2616 grün, 2 rot, 2 nicht gelaufen |
| Nachweislauf 2 (alle Projekte, ohne Retries) | 2617 grün, 1 rot, 2 nicht gelaufen |

Die roten Tests, alle nicht in diesem PR geändert:

| Test | Lauf | einzeln 20× Branch / main |
|---|---|---|
| `liquid-glass.spec:458` · iPad quer | 1 | 0/20 / 0/20 |
| `perf.spec:173` „Scrollen Monat“ | 1 und 2 | 1/20 / 2/20 |

Nach der Wackler-Regel zählen beide Läufe als grün. Einträge in `WACKLER.md`.
„Nicht gelaufen“: die zwei Perf-Tests nach dem roten Scroll-Test (seriell).

Ein früherer Lauf 2 war rot im eigenen Test (Hotel Lissabon mit € 504 statt € 524).
Ursache: der Betrag kam ins noch einfahrende Sheet. Der Test wartet jetzt.
Danach beide Läufe neu gestartet.

## Screenshots

- nachher: `docs/screenshots/plan-drei-antworten/{viewport}-{hell|dunkel}-{zu|auf|abgehakt}.jpg`
- vorher (main 9be47ec): `docs/screenshots/plan-drei-antworten/vorher/{viewport}-{hell|dunkel}-{zu|auf}.jpg`

## Nachtrag plan-mehrkosten-hinweis

### Hotel Lissabon: Ist € 524, Plan € 504

Gemessen im Browser, Daten wie bei dir, „Bei Fälligkeit“, Topf € 0.
① und ③ jeder Monatskarte, vor und nach dem Haken:

| Monat (Gehalt) | ① vorher | ① nachher | Δ① | ③ vorher | ③ nachher | Δ③ |
|---|---|---|---|---|---|---|
| Oktober 2026 (September-Gehalt) | 3.488,50 | 3.488,50 | 0,00 | −560,50 | −560,50 | 0,00 |
| November 2026 (Oktober-Gehalt) | 5.649,00 | 5.669,00 | +20,00 | 1.370,00 | 1.350,00 | −20,00 |
| Dezember 2026 (November-Gehalt) | 3.143,00 | 3.143,00 | 0,00 | 3.876,00 | 3.876,00 | 0,00 |
| Jänner bis September 2027 | gleich | gleich | 0,00 | gleich | gleich | 0,00 |

Σ Δ① = +20,00. ③ jedes Monats = −Δ① dieses Monats.
Kein ③ sinkt ohne passendes ①. Die Zahlen bleiben.
Der Topf ist leer, also trägt das laufende Oktober-Gehalt die € 20.

### Hinweis in ② aus der Wirkung

`extraWhere()` vergleicht ① jedes Gehalts mit und ohne die Mehrkosten.
monthCard und monthPlan bleiben unverändert.

| Wirkung | Text |
|---|---|
| ein Gehalt trägt alles | „+ € 20,00 teurer · aus dem {Monat}-Gehalt“ |
| mehrere Gehälter | „+ € 20,00 teurer · verteilt auf {n} Gehälter“ |
| kein ① steigt | „+ € 20,00 teurer · aus der Rücklage bezahlt“ |

Golden-Daten, Kfz Ist 380 statt 360:

| Modus, Topf | ① | ③ | Text |
|---|---|---|---|
| Bei Fälligkeit, € 0 | Dezember +20 | Dezember −20 | aus dem Dezember-Gehalt |
| Bei Fälligkeit, € 500 | Jänner +20 | Jänner −20 | aus dem Jänner-Gehalt |
| Gleichmäßig, € 500 | Dez +10, Jän +10 | je −10 | verteilt auf 2 Gehälter |
| beide, € 3.000 | – | – | aus der Rücklage bezahlt |

„Ein Gehalt trägt alles“ gilt auch für ein späteres Gehalt.
Sonst hieße es „verteilt auf 1 Gehälter“.

### Tests Nachtrag

| Prüfung | Ergebnis |
|---|---|
| Unit (vitest) | 1826 grün, davon 6 neu für den Hinweis |
| E2E `plan-drei-antworten` | 12 Viewports grün, Hotel: „aus dem Oktober-Gehalt“ |
| Nachweislauf 1 (ohne Retries) | 2620 grün, 0 rot |
| Nachweislauf 2 (ohne Retries) | 2618 grün, 2 rot |

Rote Tests in Lauf 2, nicht im PR geändert, einzeln 20× Branch / main:
`plan-optionen.spec:185` 0/20 / 0/20 · `month.spec:58` WebKit 0/20 / 0/20.
Nach der Wackler-Regel grün; Einträge in `WACKLER.md`.
