# pruef-aufraeumen-3

Nur prüfen. Kein App-Code geändert. Neue Testdaten: `tests/fixtures/marc-dez-2026.ts` (nachgebaut, erfunden,
kein Export). Prüfung: `src/lib/pruef-aufraeumen-3.test.ts` (Unit) und `e2e/pruef-aufraeumen-3.spec.ts` (@kern).

## Testdaten „marc-dez-2026“

- „Neuer Monat beginnt am“ 25, heute 20.12.2026, Plan „Bei Fälligkeit“, Spielgeld € 1.200.
- November-Gehalt € 10.884 (eingetragen), Dezember-Gehalt € 5.300 (eingetragen), Jänner € 6.500 („Gehalt zum Planen“).
- Rücklage: Anker € 142 am 24.11., Dezember-Überweisung € 946,81, bezahlt im Dezember Parqet € 87 und
  Baurechtszins 1220 € 262 → vorhanden € 739,81.
- Unregelmäßig: Steuerberater € 840 (Jänner), Entgelt Depot € 35 und Entgelt Konto € 14 (Jän, Apr, Jul, Okt),
  Öffis € 686 (Februar).
- Polster € 19.423, Ziel € 20.000.
- Erfunden, damit Überschuss und Monate auf den Cent stimmen: Haushalt € 2.478 (Februar „Nur Februar“ € 2.477,67),
  Kredit 1220 € 735, Bausparen € 324, Weihnachten einmalig € 1.135 am 15.12.

### Datenform ETF Sparplan

„Betrag für Dezember“ mit „Nur Dezember“ € 415 (`setMonthAmount`, scope `only`). Historie:

| validFrom | Betrag | changedOn |
|---|---|---|
| 2026-01 | € 400 | – |
| 2026-12 | € 415 | 2026-12-01 |
| 2027-01 | € 400 | 2027-01-01 |

Warum das genau die drei Anzeigen vor #82 ergibt:

- Positionen „€ 415“: der Tab zeigt den Plan des laufenden Monats (Dezember = € 415).
  Chip „ab 01.01.2027 · € 400“: der nächste Eintrag (`nextPlannedChange`).
- Monat „in diesem Monat € 415 statt € 400“: `usualAmount` nimmt € 400, weil November und Jänner gleich sind
  und der Dezember abweicht. Der Chip kommt aus demselben nächsten Eintrag.
- Analyse „Geplante Änderungen“: kein Eintrag. `planChanges` zählt nur Ausgaben-Positionen.
  ETF Sparplan liegt in „Sparen“ (Vermögensaufbau).

Gegenprobe auf a22e1c3 (vor #82), `PRUEF=vorher`: alle drei Anzeigen da, 12/12 grün.

## Ergebnis nach #82

| Punkt | Ergebnis |
|---|---|
| a) Monat, ETF Sparplan | wie erwartet: „statt € 400 geplant, ab Jänner € 400“ (c und d) |
| b) Plan | wie erwartet: € 149,19, „Deckt alles, was im Jänner fällig ist.“, Legende 739,81 / 149,19 / 686 = 1.575, Fällig Jänner 840 („€ 739,81 schon da“), 35, 14; Februar 686; April 35; „Bezahlt im Dezember (2)“ |
| c) Überschuss | wie erwartet: Dezember +€ 3.492,19, Jänner +€ 13,81, Februar +€ 677,33 |
| d) Polster | wie erwartet: „€ 577 bis zum Ziel“, „Reicht für 5,7 Monate Fixkosten.“ |

Hinweis zu den Daten: Haushalt zeigt „ab Februar € 2.477,67“. Das kommt von „Nur Februar“ in den Testdaten.
Es ist nötig, damit der Februar auf den Cent stimmt.

## Lauf test:schnell (1×, ohne Wiederholung)

| Teil | Ergebnis | Dauer |
|---|---|---|
| Unit | 2045 / 2045 grün | 0,8 min |
| Playwright | 34 grün, 0 rot, 0 wackelig, 2 übersprungen | 3,0 min |
| iphone-pro-max / ipad-pro / desktop | grün | 3,2 / 2,6 / 1,5 min Testzeit |
| gesamt | grün | 3,8 min |

Golden unverändert: kein Code in `src/` geändert, nur ein neuer Test.

Screenshots: `docs/screenshots/pruef-aufraeumen-3/{projekt}-{monat|plan|polster}-{vor-82|nach-82}.jpg`.
