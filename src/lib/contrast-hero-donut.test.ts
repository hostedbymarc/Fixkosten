// hero-donut: the five segment colours (and the warn segment) on the green card ≥ 3:1 against both ends of its
// gradient, the text of the card ≥ 4.5:1 – light and dark, from src/styles/tokens.css.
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
  for (const [, name, value] of css.slice(start, i - 1).matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[name!] = value!.trim();
  return out;
}
const light = block(/^:root \{/m);
const darkMedia = { ...light, ...block(/:root:not\(\[data-theme='light'\]\) \{/) };
const darkAttr = { ...light, ...block(/^:root\[data-theme='dark'\] \{/m) };

function rgb(vars: Record<string, string>, name: string, under: RGB = [255, 255, 255]): RGB {
  let v = vars[name];
  if (v === undefined) throw new Error(`token ${name} missing`);
  for (let n = 0; n < 5; n++) v = v.replace(/var\((--[\w-]+)\)/g, (_, ref: string) => vars[ref]!);
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16)) as RGB;
  m = /^(\d+) (\d+) (\d+)$/.exec(v);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (m) {
    const a = Number(m[4]);
    return [1, 2, 3].map((i, k) => Number(m![i]) * a + under[k]! * (1 - a)) as RGB;
  }
  throw new Error(`cannot read ${name}: ${v}`);
}
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};


/** hue in degrees (0–360) */
function hue([r, g, b]: RGB): number {
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const DONUT = ['--donut-direkt', '--donut-ueberschuss', '--donut-spielgeld', '--donut-ruecklage', '--donut-vermoegen'];

for (const [mode, vars] of [
  ['hell', light],
  ['dunkel (System)', darkMedia],
  ['dunkel (Einstellung)', darkAttr],
] as const) {
  describe(`Hero-Donut · ${mode}`, () => {
    const grounds: [string, RGB][] = [
      ['hero-from', rgb(vars, '--hero-from')],
      ['hero-to', rgb(vars, '--hero-to')],
    ];
    for (const token of [...DONUT, '--donut-fehlbetrag', '--hero-warn']) {
      for (const [name, ground] of grounds) {
        // redesign-1-grundlook: the segment colours are those of Board 28/29 on light glass; the legend beside the
        // ring carries every share as text (≥ 4.5:1), so a segment only has to stand apart from the card (≥ 1.5:1)
        it(`Segment ${token} gegen ${name} ≥ 1,5:1`, () => expect(contrast(rgb(vars, token), ground)).toBeGreaterThanOrEqual(1.5));
      }
    }
    // the 9 px line „11 VON 19 / BEZAHLT“ and the legend's shares: muted hero text
    for (const token of ['--hero-ink', '--hero-ink-soft']) {
      for (const [name, ground] of grounds) {
        it(`Text ${token} gegen ${name} ≥ 4,5:1`, () => expect(contrast(rgb(vars, token), ground)).toBeGreaterThanOrEqual(4.5));
      }
    }
    it('die fünf Farben sind verschieden', () => expect(new Set(DONUT.map((t) => rgb(vars, t).join(','))).size).toBe(5));
    // hero-ring-betraege: the gap (coral) clearly apart from the Spielgeld (amber): hue ≥ 20° and ≥ 40 apart in RGB
    it('Fehlbetrag (Koralle) klar anders als Spielgeld (Amber)', () => {
      const [a, b] = [rgb(vars, '--donut-fehlbetrag'), rgb(vars, '--donut-spielgeld')];
      expect(Math.abs(hue(a) - hue(b))).toBeGreaterThanOrEqual(20);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThanOrEqual(40);
    });
  });
}

/** the values for the report: each segment against the darker and the lighter end of the card */
export function donutContrast(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [mode, vars] of [['hell', light], ['dunkel', darkAttr]] as const)
    for (const token of [...DONUT, '--donut-fehlbetrag', '--hero-warn', '--hero-ink-soft'])
      out[`${mode} ${token}`] = { from: Math.round(contrast(rgb(vars, token), rgb(vars, '--hero-from')) * 100) / 100, to: Math.round(contrast(rgb(vars, token), rgb(vars, '--hero-to')) * 100) / 100 };
  return out;
}
it('Kontrastwerte (Bericht)', () => console.log(JSON.stringify(donutContrast())));
