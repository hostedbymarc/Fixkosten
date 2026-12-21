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

// redesign-1-grundlook: text on every surface ≥ 4.5:1, light and dark, against the most unfavourable point of the
// shimmer behind it (the base, each colour field at full strength, all five on top of each other). The full sweep
// over the screen compositions is src/lib/contrast-luxe2.test.ts; this is the build's quick guard.
const tokens = readFileSync('src/styles/tokens.css', 'utf8');
function block(re) {
  const m = re.exec(tokens);
  if (!m) throw new Error(`check-colors: Block ${re} fehlt in tokens.css`);
  let i = tokens.indexOf('{', m.index) + 1;
  const start = i;
  for (let depth = 1; depth > 0; i++) depth += tokens[i] === '{' ? 1 : tokens[i] === '}' ? -1 : 0;
  return Object.fromEntries([...tokens.slice(start, i - 1).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
}
const lightVars = block(/^:root \{/m);
const themes = { hell: lightVars, dunkel: { ...lightVars, ...block(/^:root\[data-theme='dark'\] \{/m) } };
function rgba(v, name) {
  let s = v[name];
  if (s === undefined) throw new Error(`check-colors: Token ${name} fehlt`);
  for (let n = 0; n < 5; n++) s = s.replace(/var\((--[\w-]+)\)/g, (_, r) => v[r]);
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((k) => parseInt(m[1].slice(k, k + 2), 16)).concat(1);
  m = /^(\d+) (\d+) (\d+)$/.exec(s);
  if (m) return [+m[1], +m[2], +m[3], 1];
  m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(s);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  throw new Error(`check-colors: ${name} nicht lesbar: ${s}`);
}
const over = (t, b) => [0, 1, 2].map((k) => t[k] * t[3] + b[k] * (1 - t[3]));
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const HUES = ['sky', 'peach', 'lilac', 'mint', 'lime'];
const SURFACES = ['--glass-bg', '--card-bg', '--hero-bg', '--glass-strong-bg', '--glass-clear-bg'];
const TEXT = ['--c-ink', '--c-ink-soft', '--c-ink-mute', '--c-ink-faint', '--c-accent-ink', '--c-paid-ink'];
const contrastRows = [];
for (const [theme, v] of Object.entries(themes)) {
  const base = rgba(v, '--mesh-base').slice(0, 3);
  const field = (h, b) => over([...rgba(v, `--mesh-${h}`).slice(0, 3), Number(v[`--mesh-a-${h}`])], b);
  const points = [base, ...HUES.map((h) => field(h, base)), HUES.reduce((b, h) => field(h, b), base)];
  for (const surface of SURFACES) {
    let grounds = points.map((p) => over(rgba(v, surface), p));
    if (surface === '--hero-bg')
      grounds = grounds.flatMap((g) => [g, ...['--hero-sheen-amber', '--hero-sheen-mint', '--hero-sheen-peach'].map((t) => over(rgba(v, t), g))]);
    // inside the hero the inks are remapped (src/index.css .hero)
    for (const fg of surface === '--hero-bg' ? ['--hero-ink', '--hero-ink-soft', '--hero-over'] : TEXT) {
      const min = Math.min(...grounds.map((g) => ratio(rgba(v, fg).slice(0, 3), g)));
      contrastRows.push([theme, surface, fg, min]);
    }
  }
  contrastRows.push([theme, '--c-tab-on', '--c-ink', ratio(rgba(v, '--c-ink').slice(0, 3), rgba(v, '--c-tab-on').slice(0, 3))]);
  contrastRows.push([theme, '--c-btn', '--c-on-btn', ratio(rgba(v, '--c-on-btn').slice(0, 3), rgba(v, '--c-btn').slice(0, 3))]);
}
for (const [theme, surface, fg, min] of contrastRows)
  if (min < 4.5) problems.push(`tokens.css: Kontrast ${theme} ${fg} auf ${surface} = ${min.toFixed(2)} < 4,5 (ungünstigste Stelle des Schimmers)`);
if (process.env.CHECK_COLORS_REPORT)
  console.log(contrastRows.map(([t, s, f, m]) => `${t}\t${s}\t${f}\t${m.toFixed(2)}`).join('\n'));

// Green only for Rücklage, Polster progress and the active tab (the brand token stays for logo and icon)
for (const file of files('src')) {
  if (!/\.tsx?$/.test(file) || /\.test\.ts$/.test(file)) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/\b(fill|bg|text|border)-green\b|--c-green\b/.test(line) && !/konto\/Polster\.tsx$/.test(file))
        problems.push(`${file}:${i + 1}: Grün nur für Rücklage, Polster-Fortschritt und aktiven Tab → ${line.trim()}`);
    });
}

if (problems.length) {
  console.error(`check-colors: ${problems.length} Fund(e)\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('check-colors: keine Farbwerte außerhalb von tokens.css, Text ≥ 4,5:1 auf jeder Glasfläche (hell und dunkel, ungünstigste Schimmer-Stelle), kein alter App-Name, keine geraden schließenden Anführungszeichen in der UI, Monatslogik nur über activeMonth');
