# Fix-Sprint plan-horizont

Echte Beobachtung im Dezember, Plan „Gleichmäßig“.
Nachgebaut mit erfundenen Testdaten in `reserveSummary.test.ts`.
monthPlan und monthCard bleiben unverändert.

## Der Fall (Testdaten)

„Neuer Monat beginnt am“ 25, aktiv Dezember, Dezember-Überweisung bestätigt.

| Zahlung | Betrag | fällig |
|---|---|---|
| Baurechtszins | 262,00 | Dezember (offen) |
| Entgelt Depot | 35,00 | Jänner, quartalsweise |
| Kontoführung | 14,00 | Jänner, quartalsweise |
| Steuerberater | 1.260,00 | Februar |
| Öffis | 686,00 | Februar |

Topf vor der Dezember-Überweisung € 142, Überweisung € 859,81: vorhanden € 1.001,81.
Damit entstehen genau deine Zahlen: ① € 627,60, „nötig € 49,00“, Σ angespart € 881,81.

## Punkte

| Punkt | erledigt | Beleg |
|---|---|---|
| 1 nötig: offene Zahlungen des laufenden Monats zählen immer | ja | Test „Fall 1“: nötig 2.257,00 mit Baurechtszins |
| 2 Σ angespart (alle offenen) = vorhanden | ja | Test „Invariante“, 5 Topf-Stände |
| 3 H = nächste Zahlung ≥ ①, mindestens 3 Monate | ja | Test „H“: Februar, „€ 627,59 kommen mit dem Jänner-Gehalt.“ |
| 4 Balken in drei Teilen, Prozente Σ 100, Vorsprung | ja | Tests „Balken“ und „Vorsprung“, E2E `data-*` |
| 5 „Wofür?“ bei Gleichmäßig mit Anteilen, Σ = ① | ja | Test „Wofür?“, E2E auf 12 Viewports |

## Wo gingen die 120,00 hin?

Ein Zuordnungsfehler in reserveSummary, nicht in monthPlan.

monthPlan rechnet in zwei Rahmen:
- Die Dezember-Karte (`plan.current`) verteilt den Topf vor der Überweisung. Baurechtszins bekommt dort € 142.
- Der Plan ab dem nächsten Gehalt (`plan.payments`) zahlt die Dezember-Rechnungen zuerst ganz aus dem Stand.
  Baurechtszins ist dort mit vollen € 262 abgezogen. Der Rest € 739,81 geht an die späteren Zahlungen.

reserveSummary nahm Baurechtszins aus dem ersten Rahmen (142), alle anderen aus dem zweiten.
So fehlten 262 − 142 = 120,00.
Jetzt gilt ein Rahmen, der heutige: Baurechtszins hält 262,00. Σ = 1.001,81.

Genau genommen gilt: Σ angespart + Rücklage für offene Monatsrechnungen des Kontos + Überschuss = vorhanden.
Ohne offene Monatsrechnungen und ohne Überschuss (wie im Test) ist Σ angespart = vorhanden.

## Neue Texte

| Schlüssel | Text | Wörter |
|---|---|---|
| plan3.have.ahead | Bis {monat} gedeckt, {betrag} Vorsprung. | 5 |
| plan3.have.later | {betrag} kommen mit dem {gehalt}. | 5 |
| plan3.have.laterMore | {betrag} kommen bis zum {gehalt}. | 5 |
| plan3.have.legend.open | noch offen {prozent} % | 4 |
| plan3.row.monthly | Monatliche Rechnungen | 2 |

## Entscheidungen

- ① sagt weiter „Bis {H} fehlen noch € X.“ Das Warnzeichen kommt nur, wenn auch spätere Gehälter bis H nicht reichen.
- ② erklärt dann „€ X kommen mit dem {Monat}-Gehalt.“ (bei mehreren: „bis zum {Monat}-Gehalt“).
- „Wofür?“ bei Gleichmäßig: monatliche Rechnungen des Kontos als eigene Zeile.
  Der Rest wird nach dem verteilt, was jede Zahlung nach dem Topf noch braucht.
- H gilt für alle Modi.

## Tests

- Unit: 1837 von 1837 grün, 71 Dateien. Davon 31 in `reserveSummary.test.ts`.
- Neu: Fall 1 (Baurechtszins), Invariante Σ angespart = vorhanden, H und Gehalt, „Wofür?“ Σ = ①, Balken Σ 100 %, Vorsprung.
- E2E `plan-drei-antworten.spec`: Σ Anteile = ①, Balken Σ 100 %, Modus Gleichmäßig. 12 Viewports, hell und dunkel.
- Nachweislauf 1 ohne Retries: 2619 grün, 1 rot. Rot: `month.spec:58` WebKit iPhone SE hell.
- Nachweislauf 2 ohne Retries: 2620 grün, 0 rot.
- `month.spec:58` einzeln: Branch 0/20 rot, main 0/20 rot. PR ändert die Datei nicht. Eintrag in `WACKLER.md`.
- Build mit tsc, Farbprüfung und Bundle-Prüfung: grün.
