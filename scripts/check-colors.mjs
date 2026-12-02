// Fails when a colour value or the old app name shows up outside the allowed places,
// or when a German quote („…“, ‚…‘) is closed with a straight " or '.
//   node scripts/check-colors.mjs
// Colours: only src/styles/tokens.css. Exceptions: icon files (public/),
// src/lib/categoryColors.ts (hex strings there are database keys, never painted),
// tests, and the theme-color meta tag in index.html (HTML cannot read CSS variables).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set(['src/styles/tokens.css', 'src/lib/categoryColors.ts']);
const COLOR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/;
// the app is "Erbse"; "fixkosten" may only remain where renaming would lose data
const OLD_NAME = /fixkosten/i;
const NAME_OK = [
  /FixkostenDB/, // class name
  /name = 'fixkosten'/, // IndexedDB name
  /'fixkosten-backup'/, // backup format
  /'fixkosten-theme'/, // stored appearance
  /\b(der|die|den|deiner|[Dd]eine|[Dd]iese|keine|zu den|alle)\s+Fixkosten\b/, // the German word as a term
  /Fixkosten oder Sparplan/,
  /Zählt nicht zu Fixkosten, Rücklage und Aufteilung/, // „Nicht einplanen“ ⓘ (spielgeld-planer, dictated text)
  /Monatliche Fixkosten/,
  /Fixkosten einplanen/, // feature name (sprint fixkosten-einplanen), not the old app name
  /\b(für|Konto für)\s+Fixkosten\b/, // „für Fixkosten zur Seite legen“
  /Ø Fixkosten/, // tooltip „im Ø-Monat“
  /Monate Fixkosten/, // polster-ziel: „4,1 Monate Fixkosten“ (Design-Canvas „Polster-Ziel Mockups“)
  /Nach Fixkosten, Rücklage, Vermögensaufbau und Spielgeld/, // plan-drei-antworten ③ (dictated text)
  /Fixkosten ca\./, // polster-ziel: „Ø nächste 12 Monate: Fixkosten ca. € 3.425“
  /\} Fixkosten \+ \$\{/, // hero „€ 5.649 Fixkosten + € 800 Vermögensaufbau“
];

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const problems = [];
for (const file of [...files('src'), 'index.html']) {
  if (!/\.(tsx?|css|html)$/.test(file) || /\.test\.ts$/.test(file)) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const code = line.replace(/rgba?\(var\(--[\w-]+\)[^)]*\)/g, ''); // token references are fine
      if (!ALLOWED.has(file) && COLOR.test(code) && !(file === 'index.html' && line.includes('name="theme-color"'))) {
        problems.push(`${file}:${i + 1}: Farbwert außerhalb von tokens.css → ${line.trim()}`);
      }
      // German quotes close with “ and ‘, never with a straight " or '
      if (/„[^“”\n]*"|‚[^‘’\n]*'/.test(line)) {
        problems.push(`${file}:${i + 1}: gerades Anführungszeichen schließt „…“/‚…‘ → ${line.trim()}`);
      }
      // „heute“ for month logic only via src/lib/activeMonth.ts (timestamps with toISOString are fine)
      if (/new Date\(\)(?!\.toISOString\(\))/.test(line) && file !== 'src/lib/activeMonth.ts' && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
        problems.push(`${file}:${i + 1}: new Date() außerhalb von activeMonth.ts – localToday()/activeMonth() verwenden → ${line.trim()}`);
      }
      // „Fixkostenkonto“ is a term of its own (the account), not the old app name
      const named = line.replace(/fixkostenkonto/gi, '');
      if (OLD_NAME.test(named) && !NAME_OK.some((ok) => ok.test(named)) && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
        problems.push(`${file}:${i + 1}: alter App-Name → ${line.trim()}`);
      }
    });
}

if (problems.length) {
  console.error(`check-colors: ${problems.length} Fund(e)\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('check-colors: keine Farbwerte außerhalb von tokens.css, kein alter App-Name, keine geraden schließenden Anführungszeichen in der UI, Monatslogik nur über activeMonth');
