// redesign-2-grafiken: contrast of the new graphics and texts, light and dark, from src/styles/tokens.css.
// Every graphic ≥ 3:1 (bars, columns, lines, the parts of the split bar); text ≥ 4.5:1.
// The measured values are printed (MESS) for the protocol.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type RGB = [number, number, number];
const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function block(selector: RegExp): Record<string, string> {
  const m = selector.exec(css);
  if (!m) throw new Error(`block ${selector} missing`);
  const start = css.indexOf('{', m.index) + 1;
  let depth = 1;
  let i = start;
  while (depth > 0) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') depth--;
    i++;
  }
  const out: Record<string, string> = {};
  for (const [, name, value] of css.slice(start, i - 1).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[name!] = value!.trim();
  return out;
}
const light = block(/^:root \{/m);
const darkMedia = { ...light, ...block(/:root:not\(\[data-theme='light'\]\) \{/) };
const darkAttr = { ...light, ...block(/^:root\[data-theme='dark'\] \{/m) };

function resolve(vars: Record<string, string>, name: string): string {
  let v = vars[name];
  if (v === undefined) throw new Error(`token ${name} missing`);
  for (let n = 0; n < 5; n++) v = v.replace(/var\((--[\w-]+)\)/g, (_, ref: string) => vars[ref]!);
  return v;
}
function parse(v: string, under: RGB): RGB {
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16)) as RGB;
  m = /^(\d+) (\d+) (\d+)$/.exec(v);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (m) {
    const a = Number(m[4]);
    return [1, 2, 3].map((i, k) => Number(m![i]) * a + under[k]! * (1 - a)) as RGB;
  }
  throw new Error(`cannot read ${v}`);
}
const rgb = (vars: Record<string, string>, name: string, under: RGB) => parse(resolve(vars, name), under);
/** hsl(h s% l%) → RGB */
function hsl(h: number, s: number, l: number): RGB {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const pct = (v: string) => Number(v.replace('%', ''));

const MESS: string[] = [];

for (const [mode, vars, page] of [
  ['hell', light, [243, 244, 241] as RGB],
  ['dunkel (System)', darkMedia, [14, 20, 17] as RGB],
  ['dunkel (Einstellung)', darkAttr, [14, 20, 17] as RGB],
] as const) {
  describe(`Grafiken · ${mode}`, () => {
    // the flat sheet over the page, the hero/cards as the sheet's lighter glass: the sheet is the measured ground
    const sheet = rgb(vars, '--sheet-flat-bg', page);
    const check = (what: string, fg: RGB, min: number) =>
      it(`${what} ≥ ${min}:1`, () => {
        const c = contrast(fg, sheet);
        MESS.push(`${mode} · ${what}: ${c.toFixed(2)}:1`);
        expect(c).toBeGreaterThanOrEqual(min);
      });
    // alone: the progress bar, the next month, the Polster line and its end dot, the goal line
    check('Fortschritt / nächster Monat / Polster-Linie (--hero-progress)', rgb(vars, '--hero-progress', sheet), 3);
    check('Ziellinie (--c-ink-soft)', rgb(vars, '--c-ink-soft', sheet), 3);
    check('Investiert im Split-Balken (--donut-vermoegen)', rgb(vars, '--donut-vermoegen', sheet), 3);
    check('Rücklage/Polster im Split-Balken (--hero-progress)', rgb(vars, '--hero-progress', sheet), 3);
    check('neutrale Säule (--year-bar)', rgb(vars, '--year-bar', sheet), 3);
    for (const [name, h] of [
      ['rot', 9],
      ['orange', 30],
      ['gelbgrün', 73],
      ['grün', 112],
    ] as const) {
      check(`Überschuss-Säule ${name} (Hue ${h}, unten)`, hsl(h, pct(resolve(vars, '--surplus-s1')), pct(resolve(vars, '--surplus-l1'))), 3);
    }
    // the half circle's segments (and the legend's swatches, the same tokens) on the hero glass: ≥ 3:1
    const hero = rgb(vars, '--hero-bg', page);
    for (const key of ['direkt', 'spielgeld', 'vermoegen', 'ruecklage', 'ueberschuss'] as const)
      it(`Halbkreis-Segment ${key} ≥ 3:1`, () => {
        const c = contrast(rgb(vars, `--donut-${key}`, hero), hero);
        MESS.push(`${mode} · Halbkreis-Segment ${key} (--donut-${key}, auf Hero-Glas): ${c.toFixed(2)}:1`);
        expect(c).toBeGreaterThanOrEqual(3);
      });
    // hero-umschalter-polster-fix: the toggle on the hero glass. Pale segments (Spielgeld, Überschuss in „Zu zahlen“,
    // opacity .2) are muted on purpose and not measured; the legend keeps their full colour.
    const onHero = (what: string, fg: RGB, bg: RGB, min: number) =>
      it(`${what} ≥ ${min}:1`, () => {
        const c = contrast(fg, bg);
        MESS.push(`${mode} · ${what}: ${c.toFixed(2)}:1`);
        expect(c).toBeGreaterThanOrEqual(min);
      });
    const pill = rgb(vars, '--c-control-on', hero);
    onHero('Umschalter gewählt (--c-control-on, auf Hero-Glas)', pill, hero, 3);
    onHero('Umschalter Rand (--c-control-edge, auf Hero-Glas)', rgb(vars, '--c-control-edge', hero), hero, 3);
    onHero('Umschalter Text gewählt (--c-on-control auf --c-control-on)', rgb(vars, '--c-on-control', pill), pill, 4.5);
    onHero('Umschalter Text / Nebenzeile (--c-ink-soft, auf Hero-Glas)', rgb(vars, '--c-ink-soft', hero), hero, 4.5);
    onHero('Zahl (--c-ink, auf Hero-Glas)', rgb(vars, '--c-ink', hero), hero, 4.5);
    // text
    check('Text (--c-ink)', rgb(vars, '--c-ink', sheet), 4.5);
    check('Text gedämpft (--c-ink-soft)', rgb(vars, '--c-ink-soft', sheet), 4.5);
    check('Zusatzzeile „mit … geplant“ (--c-ink-mute)', rgb(vars, '--c-ink-mute', sheet), 4.5);
    check('Textknopf (--c-link)', rgb(vars, '--c-link', sheet), 4.5);
    it('Messwerte', () => {
      // eslint-disable-next-line no-console
      if (process.env.MESS) console.log(MESS.filter((m) => m.startsWith(mode)).join('\n'));
      expect(MESS.length).toBeGreaterThan(0);
    });
  });
}
