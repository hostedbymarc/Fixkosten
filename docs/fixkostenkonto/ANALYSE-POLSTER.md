# Analyse `analyse-polster` (nur lesen)

Stand: main `387b50e`, 11.12.2026. Es gibt keine Änderung an App-Code, Tests oder Daten.
Die Zahlen sind in Cent gerechnet und als € ausgegeben.

Grundlage für B und D sind die Golden-Daten aus `tests/fixtures/quelle.ts` mit Dezember-Gehalt 7.715,00.
Sie sind auch in `src/db/aufraeumen-2.test.ts` nachgebaut:

- Überschuss 3.592,19
- Bis Februar fehlen 1.255,19
- Polster 19.423,12 von 20.000,00
- Regel „Alles“
- Topf 1.001,81

Für die Zahlen lief ein temporärer Vitest. Er wurde wieder gelöscht und nicht committet.

## A. Verlauf und Löschen

### A1 Bewegungsarten

| Art | wo erzeugt | im Verlauf? | löschbar? | Rückgängig? |
|---|---|---|---|---|
| `start` „Stand eingetragen“ | `setCushionBalance`, erster Wert (kontoActions.ts:226); Migration in parseCushion (settings.ts:384) | ja | nein | nein |
| `fix` „Korrektur“ | `setCushionBalance`, jeder neue Wert im Feld „Aktueller Stand“ (kontoActions.ts:227) | ja | nein | nein |
| `split` `m-JJJJ-MM` „Polster aufgefüllt · Monat“ | `confirmCushion` (:282), aus „Verteilen“ (`distributeSurplus` :470) | ja | nein | ja: Block „✓ Verteilt · Rückgängig“ (`undoDistribution`, unbegrenzt im aktiven Monat) und Toast |
| `gap` `m-JJJJ-MM` „Aus Polster genommen · Monat“ | `confirmCushion` mit negativem Betrag (Polster.tsx:285) | ja | nein | ja: „Rückgängig“ im Block (`undoCushion`) und Toast |
| `split`/`gap` `m-JJJJ-MM-diff` „Differenz · Monat“ | `settleCushionDiff` (:403) | ja | nein | nur per Toast, 5 s (`removeCushionMove`) |
| `manual` +, „Eingezahlt“ oder eigene Notiz | `addCushionMove` (:328) über „+ Einzahlen“ (Polster.tsx:1010) | ja | nein | nur per Toast, 5 s |
| `manual` −, „Entnommen“ oder eigene Notiz | `addCushionMove` über „− Entnehmen“ | ja | nein | nur per Toast, 5 s |
| `fromSalary` (Kennzeichen an einer Bewegung) | MoveForm-Schalter (Polster.tsx:1004), `setMoveFromSalary` (:357) | als „nicht vom Gehalt“ | – | Schalter im Eintrag |
| `reservePulls` „Rücklage“ | `addReservePull` (:455) über „Verteilen“ | **nein** | nein | ja: „Rückgängig“ im Verteilt-Block, nur im aktiven Monat |
| `investedConfirmed` „investiert“ | `setInvested` (:366), Schalter in der Zeile „Frei“ (Polster.tsx:610) | **nein** | – | Schalter aus oder Toast |
| `cushionGoal` (Ziel) | `setCushionGoal` (:195) | nein | ja: leeres Feld, dann Rückfrage | – |
| Stand löschen (alles) | `setCushionBalance(null)` (:210) | löscht den ganzen Verlauf | ja: Rückfrage | nein |

**Löschen allgemein:** Ein Eintrag im Verlauf öffnet `MoveSheet` (Polster.tsx:1115). Dort stehen nur Betrag, Datum und Notiz. Ändern lässt sich nur der Schalter „Vom Gehalt“. Es gibt **keine Löschen-Aktion**.

### A2 Warum ist „test +€ 100“ nicht löschbar?

| Frage | Befund |
|---|---|
| Art | Fast sicher `manual` mit `note: "test"`, id `x-2026-12-10`, `fromSalary: true`. `moveLabel` zeigt die Notiz statt „Eingezahlt“ (Polster.tsx:1158). |
| Warum nicht löschbar | Der einzige Löschweg ist `removeCushionMove`. Ihn erreicht man nur über „Rückgängig“ im Toast (Polster.tsx:1017), und der Toast verschwindet nach 5 s. MoveSheet bietet nichts. |
| Folge | Neutralisieren geht nur mit einer Gegenbuchung oder einer Korrektur. Beide bleiben dauerhaft im Verlauf. |

### A3 Was würde Löschen eines Eintrags ändern?

| Bereich | Wirkung |
|---|---|
| cushionBalance | Wird neu = Σ der übrigen Bewegungen. `removeCushionMove` setzt `max(0, Σ)`. Ist Σ < 0, bricht die Invariante und `CushionWriteError` meldet „Speichern fehlgeschlagen“. Es wird nichts geschrieben. |
| Invariante #62 (`cushionBroken`, settings.ts:406) | Es gilt Stand = Σ Bewegungen. Jeder bestätigte Monat hat genau eine `m-JJJJ-MM`. Löschen von `m-JJJJ-MM` selbst bricht das, denn die Regex in :383 trifft nur `m-…-diff`. Das wird also abgelehnt. |
| Meilensteine | Bleiben gefeiert (`cushionMilestones` sinkt nie). |
| Sparquote | Ändert sich, wenn die Bewegung „Vom Gehalt“ ist und in den Monat fällt (sparquote.ts:59). |
| Monatskarte (Übrig, ①) | Keine Wirkung. Der Polster steckt nicht in `left` (monthCard.ts:216). |
| Plan / Chip / Verteilen-Vorschlag | Die Projektion startet vom neuen Stand. „Polster“-Vorschlag und Platz bis zum Ziel ändern sich. |
| Nicht löschen dürfen | `start` und `fix`: Sie bilden den echten Kontostand ab, korrigieren geht über „Aktueller Stand“. `m-JJJJ-MM`: nur über „Rückgängig“ des Monats. Zu löschen ist nur `manual` und `-diff`. |

### A4 Was hat „Entnehmen −€ 100“ gebucht?

| Feld | Wert |
|---|---|
| Art | `manual`, −10.000 Cent, id `x-2026-12-11`, Label „Entnommen“ |
| fromSalary | **true**. MoveForm startet den Schalter immer „an“ (Polster.tsx:1004). Die Vorgabe `defaultFromSalary` wäre für − aber „aus“. |
| Polster | 19.523,12 → 19.423,12 (nachgerechnet, Fall f) |
| Monatskarte Dezember | Übrig 3.592,19 und ① 859,81 bleiben unverändert. |
| Sparquote Dezember | Der Polster-Anteil ist +100 − 100 = 0. Neutral nur, weil beide Bewegungen in die Periode Dezember fallen. |
| Topf | unverändert 1.001,81 |

## B. „Verteilen“-Block

### B1 Code-Pfad

| Schritt | Ort |
|---|---|
| Block wählen | `MonthSplit` (Polster.tsx:568). Er zeigt `Distribute`, wenn der Monat ≤ aktiv ist und Überschuss > 0 oder schon gebucht. |
| Vorbelegung | `splitDraft` (verteilen.ts:41): Rücklage = min(Überschuss, fehlt bis H). Polster = Regel auf den Rest, höchstens bis zum Ziel. Frei = Rest. |
| Eingabe | `reserveText` und `cushionText` (Polster.tsx:666f.). `undefined` heißt: der Vorschlag gilt. |
| Tippen „Verteilen“ | `book()` (Polster.tsx:725) |
| Speichern | `distributeSurplus` (kontoActions.ts:479) → `addReservePull` (:455) und `confirmCushion` (:270) in einer Transaktion |
| investiert | Wenn der Schalter an ist, setzt `setInvested(d.free)` ihn neu (Polster.tsx:729). |

**Gebucht werden alle angezeigten Werte, nicht nur die geänderten.** Ein unberührtes Feld gilt als Vorschlag und wird mitgebucht.

### B2 Fälle mit Golden-Daten

Vorher: Topf 1.001,81 · Polster 19.423,12 · Übrig Dez 3.592,19 · ① Dez 859,81 · ① Jän 627,60 · Übrig Jän 4.069,40 · Übrig Feb 4.039,40 · Verlauf 1 Eintrag.

| Fall | gebucht | Topf | Polster | Übrig Dez | ① Dez | ① Jän | Übrig Jän | Übrig Feb | Verlauf |
|---|---|---|---|---|---|---|---|---|---|
| a) nur Rücklage 500 | Rücklage 500,00 **+ Polster 576,88** | 1.501,81 | 20.000,00 | 3.092,19 | 1.359,81 | 377,60 | 4.319,40 | 4.289,40 | +1 „Polster aufgefüllt · Dezember +576,88“ |
| b) nur Polster 0 | Rücklage 1.255,19 | 2.257,00 | 19.423,12 | 2.337,00 | 2.115,00 | 200,34 | 4.496,66 | 4.466,66 | unverändert (Rücklage nicht im Verlauf) |
| c) beides unverändert | Rücklage 1.255,19 + Polster 576,88 | 2.257,00 | 20.000,00 | 2.337,00 | 2.115,00 | 200,34 | 4.496,66 | 4.466,66 | +1 „Polster aufgefüllt · Dezember“ |
| d) c, dann Rückgängig | beides entfernt | 1.001,81 | 19.423,12 | 3.592,19 | 859,81 | 627,60 | 4.069,40 | 4.039,40 | wie vorher |

In Fall a steht im Feld „Polster“ weiter 576,88, weil die Regel „Alles“ auf den Rest 3.092,19 wieder bis zum Ziel füllt.

Frei nach Buchung: a 2.515,31 · b 2.337,00 · c 1.760,12.

### B3 Neuer Vorschlag nach dem Buchen?

| Situation | Ergebnis |
|---|---|
| aktiver Monat, gebucht | Der Block zeigt „✓ Verteilt“, und der Chip zeigt „✓ Verteilt“. Es gibt kein zweites Angebot. |
| Rückgängig | Der Entwurf kommt mit frischem Vorschlag zurück (Fall d). Das ist korrekt. |
| **Monat wird Vergangenheit, nur Rücklage gebucht (Fall b)** | `pulls` zählen nur im aktiven Monat (Polster.tsx:574, verteilen.ts:105). Im Jänner zeigt Dezember wieder „Verteilen ›“ mit Polster 576,88. Die Rücklage-Zeile fehlt (missing = 0), deshalb gibt es keine Doppelbuchung der Rücklage. Die Rücklage ist aber nicht mehr rückgängig zu machen und nicht mehr sichtbar. |
| Überschuss ändert sich nach Buchung | `SurplusDiff` bietet nur für den Polster die Differenz an. |

### B4 Schalter „investiert“

| Frage | Befund |
|---|---|
| Was | `investedConfirmed[Monat] = Frei` in Cent. Das zählt nur für die Sparquote (q2). |
| Wann | **Sofort** beim Umlegen, mit eigenem Toast. Nicht erst mit „Verteilen“. |
| Mit Verteilen | War der Schalter an, setzt `book()` ihn auf den neuen Frei-Wert. |
| Topf / Polster / Übrig | Keine Wirkung (Fall e: q2 4,5 → 27,4 %, nach Verteilen 34,8 %). |

### B5 Gab es heute eine 576,88-Buchung, die nicht im Verlauf steht?

| Frage | Befund |
|---|---|
| Unsichtbare Polster-Buchung möglich? | **Nein.** Jede Polster-Buchung ist eine `cushionMove` und steht im Verlauf. Die Invariante erzwingt Stand = Σ Bewegungen. |
| Marcs Stand 19.423,12 | Nach einer 576,88-Buchung stünde der Polster bei 20.000,00 (Fall a/c). Also ist heute keine 576,88 im Polster. |
| Wahrscheinlich | Marc hat „Verteilen“ getippt und danach „Rückgängig“. `undoDistribution` nimmt **auch die Rücklage** zurück. Oder er hat gar nicht gebucht. Das lässt sich mit dem Export prüfen: `cushionConfirmed["2026-12"]`, `reservePulls`. |
| Nicht im Verlauf | `reservePulls` (Rücklage), `investedConfirmed`, Ziel- und Regeländerungen |
| Wo sichtbar | Rücklage: ① der Monatskarte (+X), Topf, „✓ Verteilt · Rücklage € X“ im aktiven Monat. investiert: Sparquote-Zeile, Schalter. |

## C. Inventar der Maske „Dein Polster“

### C1 Elemente von oben nach unten (Ziel gesetzt, Dezember mit Überschuss)

| # | Text | Datenquelle | Tippen | bucht? |
|---|---|---|---|---|
| 1 | Titel „Dein Polster“ | – | – | nein |
| 2 | „Geschafft · Ziel € 20.000“ | cushionGoal | – | nein |
| 3 | „€ 19.423,12“ (40 px) | cushionBalance | – | nein |
| 4 | Balken mit Marken 25/50/75 | balance/goal | – | nein |
| 5 | „97 % · fehlt € 576,88“, „Nächstes Etappenziel …“ | cushionPercent | – | nein |
| 6 | „Dezember-Überschuss verteilen“, € 3.592,19 | monthCard.left | – | nein |
| 7 | Balken in 3 Farben | splitShares | – | nein |
| 8 | Rücklage ⓘ [1.255,19] | pullSuggestion | Feld | nein (erst 11) |
| 9 | Polster [576,88] | splitDraft | Feld | nein (erst 11) |
| 10 | Frei € 1.760,12 · „investiert“-Schalter | splitDraft.free | Schalter | **ja, sofort** investedConfirmed |
| 11 | Knopf „Verteilen“ | – | bucht | **ja**: reservePull + Polster-Monat |
| 12 | „+ Einzahlen“ / „− Entnehmen“ | – | öffnet Formular | nein |
| 12a | Formular: Betrag, Notiz, „Vom Gehalt“, „Einzahlen“/„Entnehmen“, „Abbrechen“ | – | Speichern | **ja**: manual-Bewegung |
| 13 | „Damit zahlst du“ ⓘ: n Monate Fixkosten / + Spielgeld, „Am Ziel: n“ | cushionCover | ⓘ | nein |
| 14 | „Ziel & Regel · € 20.000 · Alles ›“ | goal, rule | klappt auf | nein |
| 14a | Polster-Ziel [20.000] | cushionGoal | Enter/Speichern | ja: Ziel (leer → Rückfrage) |
| 14b | Aktueller Stand [19.423,12] | cushionBalance | Enter/Speichern | **ja**: `fix`-Bewegung (leer → löscht alles) |
| 14c | Regel „Alles in den Polster“ / „Fester Anteil: n %“ + Feld % | cushionRule/Share | Radio/Blur | ja: Regel (keine Bewegung) |
| 15 | „Verlauf“: 5 Einträge, „Alle anzeigen ›“ | cushionMoves | öffnet Eintrag | nein |
| 15a | Eintrag: Betrag, Datum, Notiz, Schalter „Vom Gehalt“ | move | Schalter | ja: fromSalary |

### C2 Alle Wege, die Polster und Topf ändern (app-weit)

| Ort | Aktion | Polsterstand | Rücklage-Topf |
|---|---|---|---|
| Polster: Verteilen | „Verteilen“ | + (split) | + reservePull |
| Polster: Verteilt | „Rückgängig“ | − Monat | − alle Pulls des Monats |
| Polster: Lücke | „Aus Polster genommen“ | − (gap) | – |
| Polster: Differenz | „Differenz in den Polster“/„entnehmen“ | ± (-diff) | – |
| Polster / PolsterCard | „+ Einzahlen“ / „− Entnehmen“ | ± (manual) | – |
| Polster: Ziel & Regel | „Aktueller Stand“ | ± (fix) bzw. alles löschen | – |
| Toasts (5 s) | „Rückgängig“ | entfernt die Bewegung | entfernt den Pull |
| Monatskarte | „Überwiesen“ (`answerMonthCheck`, DeinMonatCard.tsx:247) | – | + Überweisung |
| Monatscheck-Karte | „Ja“ / Betrag (KontoCheckCard.tsx:62/85) | – | + Überweisung / neuer Anker |
| Einstellungen | „Schon zur Seite gelegt“ (`setAnchor`, KontoParts.tsx:184) | – | neuer Anker |
| Monat / Kategorien | Rechnung abhaken (Konto „Rücklage“) | – | − Betrag |
| Einstellungen | Backup „Ersetzen“ | alles | alles |
| Plan („Dein Plan“) | – | – (`PlanCushionLine` ist nirgends eingebunden) | – |

### C3 Doppelte Wege und doppelte Zahlen

| Doppelung | Wo |
|---|---|
| „+ Einzahlen“ / „− Entnehmen“ | PolsterCard (Monat) und Maske |
| Polster erhöhen | Verteilen, Einzahlen, Korrektur „Aktueller Stand“: drei Wege |
| Rückgängig | Toast und Block (Verteilen); bei Einzahlen nur Toast |
| Stand 19.423,12 | Karte (#3) und Feld „Aktueller Stand“ (#14b) |
| Ziel 20.000 | „Ziel € 20.000“ (#2), Zusammenfassung (#14), Feld (#14a) |
| fehlt 576,88 | „fehlt € 576,88“ (#5) und Polster-Vorschlag (#9) |
| Überschuss | Monatskarte und Maske (#6) |
| Ziel setzen | PolsterCard „Leg dein Polster-Ziel fest ›“, Chip, Einstellungen „Polster ›“: alle öffnen dieselbe Maske |

### C4 „Ziel & Regel · Alles“

| Teil | Bedeutung |
|---|---|
| Zeile | Klappzeile (Polster.tsx:893). Rechts steht „{Ziel} · {Regel}“, ohne Ziel „– · Alles“. |
| Inhalt | Polster-Ziel, Aktueller Stand, Regel „Überschuss bis zum Ziel“ |
| Regel „Alles“ | Überschuss nach der Rücklage ganz in den Polster, höchstens bis zum Ziel (`cushionDelta`, polster.ts:98) |
| Regel „Fester Anteil: n %“ | ⌊Rest × n/100⌋, höchstens bis zum Ziel. n zwischen 1 und 99, Vorgabe 50. |
| Wirkt auf | Vorschlag im Verteilen-Block, Projektion im Plan, Chip. Sie bucht selbst nichts. |
| Unklar | Der „Aktueller Stand“ steckt unter „Ziel & Regel“, ist aber eine Buchung. |

## D. Datenintegrität

### D1 Prüfung je Fall

Topf = Anker + bestätigte Überweisungen + reservePulls − Rücklage-Rechnungen, nach `expectedBalance` (kontoBalance.ts:35).

| Fall | Σ Bewegungen = Stand | cushionBroken | Topf − Topf vorher = Σ Pulls | ok |
|---|---|---|---|---|
| vorher | 19.423,12 = 19.423,12 | null | – | ✓ |
| a | 20.000,00 = 20.000,00 | null | 500,00 = 500,00 | ✓ |
| b | 19.423,12 = 19.423,12 | null | 1.255,19 = 1.255,19 | ✓ |
| c | 20.000,00 = 20.000,00 | null | 1.255,19 = 1.255,19 | ✓ |
| d | 19.423,12 = 19.423,12 | null | 0,00 = 0,00 | ✓ |
| f (test/Entnehmen) | 19.423,12 = 19.423,12 | null | 0,00 | ✓ |

Außerdem gilt in a bis c: Übrig Dez = 3.592,19 − Rücklage. Der Polster ändert Übrig nicht.

### D2 Wege, die eine Invariante verletzen könnten

| Weg | Ergebnis |
|---|---|
| Alle Polster-Schreibwege | Laufen durch `writeCushion`. Bei Bruch wird nichts geschrieben, Toast „Speichern fehlgeschlagen“. |
| `removeCushionMove` mit Σ < 0 | Wird abgelehnt (gut). |
| `setInvested`, `addReservePull`, `undoDistribution` (Pulls) | Laufen über `writeKonto` ohne Prüfung. Es gibt aber keine Polster-Invariante zu brechen. |
| Rücklage eines vergangenen Monats | Bleibt im Topf, ist aber nicht mehr sichtbar oder rückgängig zu machen (B3). Das ist keine Invariante, aber eine Lücke in der Nachvollziehbarkeit. |
| Backup-Import | `parseCushion` repariert fehlende Monatsbewegungen aus `start` (settings.ts:389). |
| **Keine Verletzung gefunden.** | |

## E. Befunde und Empfehlungen (nicht umgesetzt)

### Bugs

| # | Befund | Schwere |
|---|---|---|
| E1 | „Verteilen“ bucht den unberührten Polster-Vorschlag mit (Fall a). Der Nutzer erwartet nur seine Änderung. | hoch (ungewollte Buchung) |
| E2 | „Rückgängig“ im Verteilt-Block nimmt Rücklage **und** Polster zurück. Einzeln geht es nicht. | mittel |
| E3 | Einträge im Verlauf sind nach 5 s nicht mehr löschbar (A2). Ein Test-Eintrag bleibt für immer. | mittel |
| E4 | „Vom Gehalt“ steht bei „− Entnehmen“ standardmäßig an, entgegen `defaultFromSalary`. Eine Entnahme senkt die Sparquote. | niedrig |
| E5 | Ist der Monat vorbei, zeigt Dezember nach einer reinen Rücklage-Buchung wieder „Verteilen ›“. Die Rücklage ist dann weder sichtbar noch rückgängig zu machen (B3). | niedrig |
| E6 | `PlanCushionLine` ist toter Code. | niedrig |

### UX-Probleme

| # | Befund |
|---|---|
| U1 | Die Maske mischt drei Aufgaben: Monat verteilen, Polster buchen, Ziel einstellen. |
| U2 | Die Rücklage wird im Polster-Screen gebucht, erscheint aber nicht im Polster-Verlauf. |
| U3 | Ein Buchungsfeld („Aktueller Stand“) liegt unter „Ziel & Regel“. |
| U4 | Stand, Ziel und Fehlbetrag stehen je zwei- bis dreimal da (C3). |
| U5 | „investiert“ bucht sofort, „Verteilen“ erst auf Knopfdruck: zwei Logiken in einem Block. |

### Empfehlungen

| # | Empfehlung |
|---|---|
| R1 | **„Überschuss verteilen“ fachlich aus „Dein Polster“ lösen.** Ein eigenes Sheet „{Monat}-Überschuss“ über den Chip „Verteilen ›“. Es verteilt auf Rücklage, Polster und Frei. „Dein Polster“ bleibt Stand, Ziel und Verlauf. Grund: Die Rücklage gehört nicht zum Polster (U1, U2). |
| R2 | Im Verteilen-Sheet jede Zeile mit eigenem Haken oder Schalter „buchen“. Gebucht wird nur, was angehakt ist (E1). Alternativ eine Vorschau „Es wird gebucht: …“. |
| R3 | Rückgängig je Zeile (Rücklage / Polster) statt gemeinsam (E2). |
| R4 | Im Eintrag des Verlaufs „Eintrag löschen“ für `manual` und `-diff`, mit Rückfrage. Nicht für `start`, `fix` und `m-JJJJ-MM` (A3). |
| R5 | „Vom Gehalt“ bei Entnehmen standardmäßig aus (E4). |
| R6 | „Aktueller Stand“ aus „Ziel & Regel“ herausnehmen, z. B. als „Stand korrigieren“ am Stand (U3). |
| R7 | „investiert“ zusammen mit „Verteilen“ buchen (U5). |
| R8 | Gebuchte Rücklage im Verlauf eines vergangenen Monats sichtbar halten, etwa auf der Monatskarte bei ① (E5). |
| R9 | `PlanCushionLine` entfernen oder einbinden (E6). |
