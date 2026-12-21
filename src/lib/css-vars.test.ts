// redesign-1-grundlook (Fix): every CSS variable the app uses is defined – light and dark – and every variable read
// as a colour channel triple (`rgb(var(--x))`, `rgb(var(--x) / a)`, Tailwind's `v()`/`c()`) resolves to
// „R G B“ or „R G B / A“. A token holding `rgb(…)`/`rgba(…)`/`#…` there makes `rgb(rgb(…))`: invalid, and SVG then
// paints black (the „Dein Plan“ bar and the hero ring after the look change).
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root), 'utf8');
const files = execFileSync('git', ['ls-files', 'src', 'index.html', 'tailwind.config.js'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => /\.(css|tsx?|html|js)$/.test(f) && !/\.test\.tsx?$/.test(f));
const sources = files.map((f) => ({ f, s: read(f) }));
const tokens = read('src/styles/tokens.css');

/** the declarations of one top-level block of tokens.css */
function block(selector: RegExp): Record<string, string> {
  const m = selector.exec(tokens);
  if (!m) throw new Error(`block ${selector} missing`);
  const start = tokens.indexOf('{', m.index) + 1;
  let depth = 1;
  let i = start;
  while (depth > 0) {
    if (tokens[i] === '{') depth++;
    if (tokens[i] === '}') depth--;
    i++;
  }
  const out: Record<string, string> = {};
  const body = tokens.slice(start, i - 1).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[name!] = value!.trim();
  return out;
}
const light = block(/^:root \{/m);
const themes: Record<string, Record<string, string>> = {
  hell: light,
  'dunkel (data-theme)': { ...light, ...block(/^:root\[data-theme='dark'\] \{/m) },
  'dunkel (System)': { ...light, ...block(/:root:not\(\[data-theme='light'\]\) \{/) },
};

/** every name defined somewhere: in any CSS rule, or set inline from TSX (`'--x': …`, `setProperty('--x', …)`) */
const defined = new Set<string>();
for (const { f, s } of sources) {
  if (f.endsWith('.css')) for (const [, n] of s.matchAll(/(--[\w-]+)\s*:/g)) defined.add(n!);
  else {
    for (const [, n] of s.matchAll(/['"`](--[\w-]+)['"`]\s*[:,]/g)) defined.add(n!);
    // CSS written as strings (the boot splash): `{--x:…;` / `;--x:…`
    for (const [, n] of s.matchAll(/[{;`](--[\w-]+):/g)) defined.add(n!);
  }
}

interface Use {
  name: string;
  where: string;
  triple: boolean;
  fallback: boolean;
  prefix: boolean;
}
const uses: Use[] = [];
for (const { f, s } of sources) {
  for (const m of s.matchAll(/(rgba?\(\s*)?var\((--[\w-]+)(\$\{)?\s*(,)?/g)) {
    uses.push({ name: m[2]!, where: f, triple: !!m[1], fallback: !!m[4], prefix: !!m[3] });
  }
  if (f === 'tailwind.config.js') {
    for (const [, n] of s.matchAll(/\bv\('([\w-]+)'\)/g)) uses.push({ name: `--${n}`, where: f, triple: true, fallback: false, prefix: false });
    for (const [, n] of s.matchAll(/\bc\('([\w-]+)'\)/g)) uses.push({ name: `--c-${n}`, where: f, triple: true, fallback: false, prefix: false });
  }
}

function resolve(vars: Record<string, string>, name: string): string | undefined {
  let v = vars[name];
  for (let n = 0; v !== undefined && n < 8 && v.includes('var('); n++) {
    v = v.replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/g, (_, ref: string, fb?: string) => vars[ref] ?? fb ?? `var(${ref})`);
  }
  return v;
}
const TRIPLE = /^\d{1,3} \d{1,3} \d{1,3}( \/ (0?\.\d+|1|0))?$/;

describe('CSS-Variablen', () => {
  it('findet Verwendungen (Selbsttest)', () => {
    expect(uses.length).toBeGreaterThan(300);
    expect(uses.some((u) => u.name === '--reserve-vorhanden' && u.triple)).toBe(true);
  });

  it('jede verwendete Variable ist definiert (oder hat einen Ersatzwert)', () => {
    const missing = uses
      .filter((u) => !u.fallback && (u.prefix ? ![...defined].some((d) => d.startsWith(u.name)) : !defined.has(u.name)))
      .map((u) => `${u.name} (${u.where})`);
    expect([...new Set(missing)]).toEqual([]);
  });

  for (const [theme, vars] of Object.entries(themes)) {
    it(`${theme}: jede Variable in :root löst vollständig auf`, () => {
      const broken = Object.keys(vars).filter((n) => /var\(--/.test(resolve(vars, n) ?? ''));
      expect(broken).toEqual([]);
    });

    it(`${theme}: Variablen in rgb(var(…)) sind Kanal-Tripel „R G B“`, () => {
      const bad = [...new Set(uses.filter((u) => u.triple && !u.prefix && u.name in vars).map((u) => u.name))]
        .map((n) => [n, resolve(vars, n)!] as const)
        .filter(([, v]) => !TRIPLE.test(v))
        .map(([n, v]) => `${n}: ${v}`);
      expect(bad).toEqual([]);
    });
  }

  it('„Dein Plan“-Balken und Hero-Ring: Rücklage-Grün, hell und dunkel', () => {
    for (const vars of Object.values(themes)) {
      expect(resolve(vars, '--reserve-vorhanden')).toBe(resolve(vars, '--donut-ruecklage'));
      expect(resolve(vars, '--reserve-neu-schraffur')).toBe(resolve(vars, '--donut-ruecklage'));
      expect(resolve(vars, '--donut-progress-track')).toBe(resolve(vars, '--line'));
    }
    expect(resolve(themes.hell!, '--hero-progress')).toBe('62 143 46');
    expect(resolve(themes['dunkel (data-theme)']!, '--hero-progress')).toBe(resolve(themes['dunkel (data-theme)']!, '--c-green'));
    expect(resolve(themes['dunkel (System)']!, '--hero-progress')).toBe(resolve(themes['dunkel (System)']!, '--c-green'));
  });
});
