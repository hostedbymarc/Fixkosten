# Feste Regeln für Texte und Screens

Gilt ab Sprint aufraeumen-1 für jeden Sprint.

1. Was neu dazukommt, muss etwas ersetzen.
2. Kein Satz wiederholt eine Zahl, die auf demselben Screen schon sichtbar ist.
3. Erklärungen nur als ⓘ, nie als Dauertext.
4. Abgehakt = Ist, offen = Plan. Bestätigte Überweisung = ①, nie neu gerechnet.

Dazu wie bisher: Du-Form, höchstens 12 Wörter je Satz (`src/lib/kontoStatus.test.ts`).

## Rücklage bestätigen (polster-haken-rueckgaengig)

- Der Knopf heißt überall „In die Rücklage gelegt“, ohne Betrag.
- Danach steht dort „✓ In der Rücklage“ und „Rückgängig“, den ganzen aktiven Monat.
- Rückgängig nimmt nur die Rate dieses Monats zurück. Extra-Buchungen bleiben.
- Ein später von Hand gesetzter Stand gilt. Rückgängig ändert ihn nicht.
- In vergangenen Monaten bleibt die bestätigte Rate fest.

## „Geht in den Polster“ (polster-haken-rueckgaengig)

- Nur bei Vermögensaufbau und nur mit eingerichtetem Polster. Standard: aus.
- Haken und Bewegung entstehen und verschwinden zusammen, in einer Transaktion.
- Höchstens eine Bewegung je Position und Monat. Betrag = Ist, Datum = Tag des Abhakens.
- Nie „vom Gehalt“: Die Position ist schon als Vermögensaufbau abgezogen.
- Nichts nachbuchen. Ein alter Haken ohne Bewegung bleibt ohne.
- Schalter aus, Art geändert, Position gelöscht: Bewegungen bleiben.
- Gibt es keinen Haken mehr, lässt sich der Eintrag im Verlauf löschen.
- Der Polster fällt nie unter 0. Sonst bleibt der Haken und ein Hinweis erscheint.

## „Bis {Monat} alles da“

- Der Zeitraum ist fest: der laufende Monat und die zwei danach.
- Länger nur, wenn eine Zahlung ab Höhe der Rate später kommt (`PLAN-HORIZONT.md`, Punkt 3).
- Der Monat sagt also nicht, wie weit die Rücklage höchstens reicht.
