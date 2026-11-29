# Wackler

Tests, die in einem Nachweislauf rot waren und auf main genauso wackeln. Regel: der rote Test wird einzeln 20×
wiederholt, auf dem Branch und auf main. Ist er auf main genauso wackelig und berührt der PR seine Datei nicht,
zählt der Lauf als grün. Wird der Test im PR geändert oder ist er auf dem Branch deutlich häufiger rot: kein Merge.

| Test | Häufigkeit Branch / main | vermutete Ursache | gefunden |
|---|---|---|---|
| `gehalt-zum-planen.spec` · iPhone Pro Max hell · Tabwechsel (`toTab`) | 0/20 / 0/20 einzeln; 1× im Gesamtlauf | Hash-Wechsel unter Last der vollen Suite länger als 5 s, bis `main[data-screen="monat"]` sichtbar ist | tests-stabil-2 |
| `perf.spec` „Scrollen Monat: Ø Frame-Zeit < 16 ms“ | 2/20 / 4/20 (16,1–16,5 ms) | Messung liegt knapp an der Grenze (60 Hz ≈ 16,7 ms je Bild); Grenze bewusst nicht gelockert | tests-stabil-2 |
| `import-watchdog.spec` · SIGSTOP · Chromium | 13/13 / 2/2 (immer) | Nach SIGCONT antwortet die Seite nicht in 20 s; `test.fail` überdeckt die Prüfung, der Test zählt deshalb grün | tests-stabil-2 |
