// haken-gruen-plan-klar: Marcs Jänner 2027, nachgebaut (tests/fixtures/marc-jan-2027.ts) – die Rechnung bleibt, vier
// Anzeigen nach dem Monatswechsel. Dazu der Haken im Grün des Fortschrittsbalkens (Kontrast aus tokens.css).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { monthItems } from './calc';
import { irregularYear } from './grafiken';
import { ringFigures } from './heroDonut';
import { toPay } from './heroMode';
import { expectedBalance } from './kontoBalance';
import { t } from './kontoTexts';
import { monthCard } from './monthCard';
import { billsOf, monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { evenReason, planBar, planLegend } from './planLegend';
import { leftMonths, reserveSummary, setReason } from './reserveSummary';
import { doneLine, reserveConfirmed } from './statusLine';
import { janDataset, janSettings, J_ACTIVE, J_PAST, J_START } from '../../tests/fixtures/marc-jan-2027';
import { marcDataset, marcSettings, M_ACTIVE, M_START } from '../../tests/fixtures/marc-dez-2026';

const ds = janDataset();
const s = janSettings();
const plan = monthPlan(ds, J_ACTIVE, s, J_START);
const sum = reserveSummary({ ds, plan, settings: s, start: J_START });

/** the same month with another pot (the anchor moved by the difference) */
function withPot(pot: number) {
  const settings = janSettings({ anchor: { amount: Math.round((142 + pot - 739.81) * 100) / 100, at: '2026-11-24T08:00:00.000Z' } });
  const p = monthPlan(ds, J_ACTIVE, settings, J_START);
  return { plan: p, sum: reserveSummary({ ds, plan: p, settings, start: J_START }) };
}

describe('1 · Rechnung marc-jan-2027 (unverändert)', () => {
  it('vorhanden 739,81, Rate 187,99 = 2.255,80 / 12 aufgerundet', () => {
    expect(expectedBalance(ds, s)).toBe(739.81);
    expect(plan.mode).toBe('even');
    expect(sum.toSet).toBe(18799);
    expect(Math.ceil(225580 / 12)).toBe(18799);
  });
  it('Überschuss +41,01 / +1.601,34 / −1.398,66', () => {
    expect(leftMonths(ds, plan, J_START).map((m) => [m.period, m.left])).toEqual([
      ['2027-01', 4101],
      ['2027-02', 160134],
      ['2027-03', -139866],
    ]);
    expect(['2027-01', '2027-02', '2027-03'].map((p) => monthCard(ds, p, plan, J_START).direct.total)).toEqual([3157, 3210.67, 3210.67]);
  });
  it('Zu zahlen im Jänner 4.006', () => {
    expect(toPay(ringFigures(monthItems(ds, J_ACTIVE, J_START))).cents).toBe(400600);
  });
  it('Rücklage: nach Februar 350,79 (tiefster Stand), nach Dezember 2027 739,89', () => {
    const end = (p: string) => plan.simulation.months.find((m) => m.period === p)!.end;
    expect(end('2027-02')).toBe(350.79);
    expect([plan.simulation.lowest, plan.simulation.lowestPeriod]).toEqual([350.79, '2027-02']);
    expect(end('2027-12')).toBe(739.89);
  });
});

describe('3 · Plan, oberer Teil', () => {
  it('Legende = großer Betrag: 739,81 und 187,99, kein gestrichelter Teil (nötig 765)', () => {
    expect(planLegend(sum, J_START, true).map((l) => [l.key, l.name, l.cents])).toEqual([
      ['have', 'Schon da', 73981],
      ['fresh', 'Vom Dezember-Gehalt', 18799],
    ]);
    expect(sum.needed).toBe(76500);
    // the bar: the same parts, the same proportion (739,81 : 187,99 = 80 : 20)
    expect(planBar(sum, true)).toEqual({ have: 73981, fresh: 18799, open: 0, pct: [80, 20, 0] });
  });

  it('für jeden Stand: „Vom {Monat}-Gehalt“ = großer Betrag; reicht es nicht, folgt der fehlende Rest', () => {
    let open = 0;
    for (const pot of [0, 100, 300, 500, 577.01, 600, 700, 764.99]) {
      const x = withPot(pot);
      const legend = planLegend(x.sum, J_START, true);
      expect(x.sum.lead, `Topf ${pot}`).toBeNull();
      expect(legend.find((l) => l.key === 'fresh')!.cents, `Topf ${pot}`).toBe(x.sum.toSet);
      const rest = x.sum.needed - x.sum.bar.have - x.sum.toSet;
      const tail = legend.filter((l) => l.key === 'open' || l.key === 'missing').reduce((a, l) => a + l.cents, 0);
      expect(tail, `Topf ${pot}`).toBe(Math.max(0, rest));
      if (tail > 0) open++;
      expect(planBar(x.sum, true).pct.reduce((a, b) => a + b, 0)).toBe(100);
    }
    expect(open).toBeGreaterThan(0);
  });

  it('Satz: ein Zwölftel, sonst „Etwas mehr“ bis zum knappen Monat', () => {
    expect(evenReason(plan, sum)).toBe('twelfth');
    expect(t('plan6.set.twelfth')).toBe('Jeden Monat gleich viel, ein Zwölftel der nächsten 12 Monate.');
    const x = withPot(300);
    expect(x.sum.toSet).toBeGreaterThan(18799);
    expect(evenReason(x.plan, x.sum)).toEqual({ until: '2027-02' });
    expect(t('plan6.set.more', { monat: 'Februar' })).toBe('Etwas mehr, damit es bis Februar reicht.');
  });

  it('„Bei Fälligkeit“ bleibt: marc-dez-2026 739,81 / 149,19 / 686, „im Jänner fällig“', () => {
    const d = marcDataset();
    const st = marcSettings();
    const p = monthPlan(d, M_ACTIVE, st, M_START);
    const x = reserveSummary({ ds: d, plan: p, settings: st, start: M_START });
    expect(planLegend(x, M_START, false).map((l) => l.cents)).toEqual([73981, 14919, 68600]);
    expect(planBar(x, false)).toBe(x.bar);
    expect(setReason(d, p, x, M_START).because).toBe('2027-01');
  });
});

describe('4 · 12 Säulen', () => {
  it('Jänner aktiv: Februar 2027 bis Jänner 2028, Summe 2.255,80; monthPlan endet weiter im Dezember', () => {
    const y = irregularYear(ds, J_ACTIVE, J_START);
    expect(y.bars.map((b) => b.cents)).toEqual([71600, 0, 4900, 0, 26200, 4900, 0, 0, 78180, 0, 34900, 4900]);
    expect([y.bars[0]!.period, y.bars[11]!.period, y.total]).toEqual(['2027-02', '2028-01', 225580]);
    expect(y.bars.filter((b) => b.next).map((b) => b.period)).toEqual(['2027-02']);
    expect([plan.months.length, plan.months[11]!.period]).toEqual([12, '2027-12']);
  });
  it('für jeden aktiven Monat, mit und ohne bestätigte Rücklage; im Plan-Horizont gleich monthPlan', () => {
    for (let i = 0; i < 24; i++) {
      const active = addPeriods('2026-12', i);
      const y = irregularYear(ds, active, J_START);
      expect(y.bars.map((b) => b.period), active).toEqual(Array.from({ length: 12 }, (_, k) => addPeriods(active, k + 1)));
      expect(y.total, active).toBe(y.bars.reduce((a, b) => a + billsOf(ds, b.period, J_START).reduce((c, x) => c + x.amount, 0), 0));
      for (const deposited of [false, true]) {
        const p = monthPlan(ds, active, janSettings({ checks: [{ period: active, deposited, amount: 187.99, answeredAt: '2026-12-26T09:00:00.000Z' }] }), J_START);
        for (const m of p.months) {
          const bar = y.bars.find((b) => b.period === m.period);
          if (bar) expect(bar.cents, `${active} ${m.period}`).toBe(Math.round(m.bills * 100));
        }
      }
    }
  });
});

describe('5 · Zusatzzeile nur ohne eingetragenes Gehalt', () => {
  it('nur der März ist geplant, mit 4.000', () => {
    expect(leftMonths(ds, plan, J_START).filter((m) => m.estimated).map((m) => [m.period, m.salary])).toEqual([['2027-03', 4000]]);
    expect(t('plan6.left.planned', { betrag: '€ 4.000' })).toBe('mit € 4.000 geplant');
  });
});

describe('6 · Statuszeile', () => {
  it('bestätigte Rücklage bleibt im vergangenen Monat', () => {
    expect(reserveConfirmed(s.checks, J_PAST, J_PAST)).toBe(true);
    expect(reserveConfirmed(s.checks, J_PAST, J_ACTIVE)).toBe(true);
    expect(doneLine(21, 'aside')).toBe('Alle 21 bezahlt, Rücklage zur Seite gelegt');
    expect(doneLine(21, 'account')).toBe('Alle 21 bezahlt, Rücklage überwiesen');
  });
  it('nicht bestätigt („Noch nicht“ oder ohne Antwort) und spätere Monate: ohne Zusatz', () => {
    expect(reserveConfirmed(s.checks, J_ACTIVE, J_ACTIVE)).toBe(false);
    expect(reserveConfirmed([{ period: J_PAST, deposited: false, answeredAt: '2026-11-26T09:00:00.000Z' }], J_PAST, J_ACTIVE)).toBe(false);
    expect(reserveConfirmed([{ period: '2027-02', deposited: true, answeredAt: '2026-11-26T09:00:00.000Z' }], '2027-02', J_ACTIVE)).toBe(false);
    expect(doneLine(21, null)).toBe('Alle 21 bezahlt');
  });
});

// ---- 2 · the ticked pea ----
type RGB = [number, number, number];
const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
function block(re: RegExp): Record<string, string> {
  const m = re.exec(css)!;
  const from = css.indexOf('{', m.index) + 1;
  return Object.fromEntries([...css.slice(from, css.indexOf('}', from)).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1]!, x[2]!.trim()]));
}
const light = block(/^:root \{/m);
const THEMES = {
  hell: light,
  'dunkel (System)': { ...light, ...block(/:root:not\(\[data-theme='light'\]\) \{/) },
  'dunkel (Einstellung)': { ...light, ...block(/^:root\[data-theme='dark'\] \{/m) },
};
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const unlin = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toLab(c: RGB): RGB {
  const [r, g, b] = c.map(lin) as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const n = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * n, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * n, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * n];
}
function fromLab([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const n = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * n, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * n, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * n].map((x) => unlin(Math.min(1, Math.max(0, x)))) as RGB;
}
/** a token as RGB: hex, „r g b“, rgb(var()), color-mix(in oklab, a, b p%) */
function rgb(v: Record<string, string>, name: string): RGB {
  const read = (x: string): RGB => {
    x = x.trim();
    const mix = /^color-mix\(in oklab, (.+), (.+) (\d+)%\)$/.exec(x);
    if (mix) {
      const [a, b, p] = [toLab(read(mix[1]!)), toLab(read(mix[2]!)), Number(mix[3]) / 100];
      return fromLab(a.map((c, i) => c * (1 - p) + b[i]! * p) as RGB);
    }
    const ref = /^(?:rgb\()?var\((--[\w-]+)\)\)?$/.exec(x);
    if (ref) return read(v[ref[1]!]!);
    if (x.startsWith('#')) return [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)) as RGB;
    return x.split(' ').map(Number) as RGB;
  };
  return read(v[name]!);
}
const lum = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const lerp = (a: RGB, b: RGB, k: number) => a.map((x, i) => x + (b[i]! - x) * k) as RGB;
const TICK: [number, number][] = [[3, 7.2], [5.6, 9.8], [11, 4.4]];
function toSegment(x: number, y: number, [ax, ay]: [number, number], [bx, by]: [number, number]) {
  const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - k * (bx - ax), y - ay - k * (by - ay));
}
/** the lowest contrast of the tick against the pea's gradient anywhere under it (.pea in index.css) */
function tickContrast(v: Record<string, string>): number {
  const [hi, mid, c, lo, ink] = ['--check-pea-hi', '--check-pea-mid', '--check-pea', '--check-pea-lo', '--check-ink'].map((n) => rgb(v, n)) as [RGB, RGB, RGB, RGB, RGB];
  let worst = Infinity;
  for (let x = 1.5; x < 12.5; x += 0.1)
    for (let y = 3; y < 11.5; y += 0.1) {
      if (Math.min(toSegment(x, y, TICK[0]!, TICK[1]!), toSegment(x, y, TICK[1]!, TICK[2]!)) > 1.1) continue;
      const k = Math.hypot((0.25 + x / 28 - 0.35) / 1.18, (0.25 + y / 28 - 0.3) / 1.08);
      const under = k < 0.2 ? lerp(hi, mid, k / 0.2) : k < 0.45 ? lerp(mid, c, (k - 0.2) / 0.25) : lerp(c, lo, (k - 0.45) / 0.55);
      worst = Math.min(worst, contrast(under, ink));
    }
  return worst;
}

describe('2 · Haken im Grün des Fortschrittsbalkens', () => {
  for (const [mode, v] of Object.entries(THEMES)) {
    it(`${mode}: Grundton = --hero-progress, Häkchen und Erbse ≥ 3:1`, () => {
      expect(rgb(v, '--check-pea')).toEqual(rgb(v, '--hero-progress'));
      const tick = tickContrast(v);
      const onCard = contrast(rgb(v, '--check-pea'), rgb(v, '--card-solid'));
      if (process.env.MESS) console.log(`${mode}: Häkchen ${tick.toFixed(2)}:1, Erbse auf Karte ${onCard.toFixed(2)}:1, Text gedämpft auf Karte ${contrast(rgb(v, '--c-ink-mute'), rgb(v, '--card-solid')).toFixed(2)}:1`);
      expect(tick).toBeGreaterThanOrEqual(3);
      expect(onCard).toBeGreaterThanOrEqual(3);
    });
  }
});
