// hero-umschalter-polster-fix: „Zu zahlen“ with marc-dez-2026 (tests/fixtures, rebuilt), the remembered view, and the
// Polster line with invented moves.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { monthItems } from './calc';
import { formatEUR } from './format';
import { polsterAxis, polsterLine } from './grafiken';
import { ringFigures } from './heroDonut';
import { HERO_MODE_KEY, heroSub, readHeroMode, toPay, writeHeroMode } from './heroMode';
import { marcDataset, M_START } from '../../tests/fixtures/marc-dez-2026';

const ds = marcDataset();
const pay = (p: string) => toPay(ringFigures(monthItems(ds, p, M_START)));
const money = (c: number) => formatEUR(Math.abs(c) / 100, { fixed: true });

describe('Zu zahlen (marc-dez-2026)', () => {
  it('Dezember: € 5.594 = 4.430 + 349 + 815, davon € 815 Vermögensaufbau', () => {
    expect(pay('2026-12')).toEqual({ cents: 559400, wealth: 81500 });
    expect(heroSub('pay', 349219, pay('2026-12'), money)).toBe(`zu zahlen, davon ${money(81500)} Vermögensaufbau`);
  });
  it('Jänner: € 4.826 = 3.137 + 889 + 800, davon € 800 Vermögensaufbau', () => {
    expect(pay('2027-01')).toEqual({ cents: 482600, wealth: 80000 });
  });
  it('ohne Vermögensaufbau: nur „zu zahlen“', () => {
    expect(heroSub('pay', 0, { cents: 120000, wealth: 0 }, money)).toBe('zu zahlen');
  });
  it('Überschuss: „bleibt nach allem übrig“, negativ „fehlt“', () => {
    expect(heroSub('surplus', 1381, pay('2027-01'), money)).toBe('bleibt nach allem übrig');
    expect(heroSub('surplus', -500, pay('2027-01'), money)).toBe('fehlt');
  });
});

describe('Ansicht wird gemerkt', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });
  afterEach(() => delete (globalThis as { localStorage?: unknown }).localStorage);

  it('Standard „Überschuss“', () => expect(readHeroMode()).toBe('surplus'));
  it('„Zu zahlen“ bleibt, zurück zu „Überschuss“ auch', () => {
    writeHeroMode('pay');
    expect(store.get(HERO_MODE_KEY)).toBe('pay');
    expect(readHeroMode()).toBe('pay');
    writeHeroMode('surplus');
    expect(readHeroMode()).toBe('surplus');
  });
  it('ohne localStorage (privat): Standard, kein Fehler', () => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(readHeroMode()).toBe('surplus');
    expect(() => writeHeroMode('pay')).not.toThrow();
  });
});

describe('Polster-Verlauf mit erfundenen Daten', () => {
  const today = new Date(2026, 4, 30); // 30.05.2026
  const moves = [
    { date: '2026-02-01', amount: 1400000, source: 'start' as const },
    { date: '2026-03-01', amount: 50000, source: 'manual' as const },
    { date: '2026-04-01', amount: 60000, source: 'split' as const },
    { date: '2026-05-30', amount: -80000, source: 'manual' as const },
    { date: '2026-05-30', amount: -15000, source: 'manual' as const },
  ];
  const balance = 1415000;
  const line = polsterLine(moves, balance, today);
  const axis = polsterAxis(line, 2000000);

  it('Startwert € 14.000, nicht € 0; Beginn am Start-Eintrag', () => {
    expect(line.start).toBe(1400000);
    expect(line.from).toBe('2026-02-01');
  });
  it('zwei Entnahmen am letzten Tag: eine Stufe; Endpunkt = Stand', () => {
    expect(line.steps.map((s) => [s.date, s.value])).toEqual([
      ['2026-03-01', 1450000],
      ['2026-04-01', 1510000],
      ['2026-05-30', 1415000],
    ]);
    expect(line.steps.at(-1)!.value).toBe(balance);
    expect(line.end).toBe(balance);
  });
  it('Achse: unten > 0 (Minimum − 10 % der Spanne), oben Ziel + 5 %', () => {
    expect(axis.lo).toBeGreaterThan(0);
    expect(axis.lo).toBe(1400000 - 0.1 * (2000000 - 1400000));
    expect(axis.hi).toBe(2000000 + 0.05 * (2000000 - 1400000));
  });
  it('Polster-Anfang vor dem Zeitraum: Start beim Stand vor dem ersten Eintrag', () => {
    const l = polsterLine(moves, balance, new Date(2026, 9, 15)); // Fenster ab 15.04.
    expect(l.start).toBe(1510000);
    expect(l.from).toBe('2026-05-30');
    expect(l.steps.map((s) => s.value)).toEqual([1415000]);
  });
  it('erste Korrektur als Anfang zählt wie der Start-Eintrag', () => {
    const l = polsterLine([{ date: '2026-05-01', amount: 900000, source: 'fix' }], 900000, today);
    expect([l.start, l.steps.length, l.end]).toEqual([900000, 0, 900000]);
  });
  it('stand wirklich auf 0: Achse unten 0', () => {
    const l = polsterLine(
      [
        { date: '2026-05-01', amount: 0, source: 'start' },
        { date: '2026-05-10', amount: 30000, source: 'manual' },
      ],
      30000,
      today,
    );
    expect(l.start).toBe(0);
    expect(polsterAxis(l, 100000).lo).toBe(0);
  });
});
