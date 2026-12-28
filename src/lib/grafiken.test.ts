// redesign-2-grafiken: the graphics' values with marc-dez-2026 (tests/fixtures, rebuilt) – the brief's expectations.
import { describe, expect, it } from 'vitest';
import { optimizationTimeline } from './analytics';
import { changeLines, halfCircle, irregularYear, polsterLine, splitBar, surplusHue, SURPLUS_STOPS } from './grafiken';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import { cushionOf, toCents } from './polster';
import { leftMonths, reserveSummary } from './reserveSummary';
import { bookedOf, sheetDraft, sheetMissing } from './verteilen';
import { marcDataset, marcSettings, M_ACTIVE, M_START } from '../../tests/fixtures/marc-dez-2026';

const TODAY = new Date(2026, 11, 20);
const ds = marcDataset();
const s = marcSettings();
const plan = monthPlan(ds, M_ACTIVE, s, M_START);
const card = (p: string) => monthCard(ds, p, plan, M_START, TODAY);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('Halbkreis', () => {
  it('Dezember: 4.430 / 1.200 / 815 / 946,81, Überschuss 3.492,19; Σ = Gehalt 10.884', () => {
    const h = halfCircle(card('2026-12'));
    expect(h.legend.map((l) => [l.key, l.cents])).toEqual([
      ['direkt', 443000],
      ['spielgeld', 120000],
      ['vermoegen', 81500],
      ['ruecklage', 94681],
    ]);
    expect(h.left).toBe(349219);
    expect(h.arcs.map((a) => a.key)).toEqual(['direkt', 'spielgeld', 'vermoegen', 'ruecklage', 'ueberschuss']);
    expect(sum(h.arcs.map((a) => a.cents))).toBe(1088400);
    expect(sum(h.arcs.map((a) => a.part))).toBeCloseTo(1, 10);
  });

  it('Jänner: 3.137 / 1.200 / 800 / 149,19, Überschuss 13,81; Σ = 5.300', () => {
    const h = halfCircle(card('2027-01'));
    expect(h.legend.map((l) => l.cents)).toEqual([313700, 120000, 80000, 14919]);
    expect(h.left).toBe(1381);
    expect(sum(h.arcs.map((a) => a.cents))).toBe(530000);
  });

  it('negativ: kein Überschuss-Teil, Anteile an der Summe der Ausgaben', () => {
    const h = halfCircle({
      salary: { value: 3000 } as never,
      direct: { total: 2000 } as never,
      unplanned: { total: 1200 } as never,
      wealth: { total: 400 } as never,
      reserve: { total: 400 } as never,
      left: -1000,
    });
    expect(h.left).toBe(-100000);
    expect(h.arcs.map((a) => a.key)).toEqual(['direkt', 'spielgeld', 'vermoegen', 'ruecklage']);
    expect(h.arcs.map((a) => a.part)).toEqual([0.5, 0.3, 0.1, 0.1]);
  });

  it('ohne Gehalt: leerer Bogen, Legende bleibt', () => {
    const h = halfCircle({ ...card('2026-12'), salary: { ...card('2026-12').salary, value: null }, left: null });
    expect(h.arcs).toEqual([]);
    expect(h.legend).toHaveLength(4);
  });
});

describe('Jahresübersicht (Dezember aktiv)', () => {
  it('J 889, F 686, M 0, A 49, M 0, J 262, J 49, A 0, S 0, O 781,80, N 0, D 349; Σ 3.065,80; Jänner grün', () => {
    const y = irregularYear(ds, M_ACTIVE, M_START);
    expect(y.bars.map((b) => b.letter).join('')).toBe('JFMAMJJASOND');
    expect(y.bars.map((b) => b.cents)).toEqual([88900, 68600, 0, 4900, 0, 26200, 4900, 0, 0, 78180, 0, 34900]);
    expect(y.total).toBe(306580);
    expect(y.bars.filter((b) => b.next).map((b) => b.period)).toEqual(['2027-01']);
  });

  it('Oktober = 35 + 14 + 717,80 + 15 (Amex ab 06.10.2027 gilt für den ganzen Oktober)', () => {
    expect(irregularYear(ds, M_ACTIVE, M_START).bars[9]!.cents).toBe(3500 + 1400 + 71780 + 1500);
  });
});

describe('Säulenfarbe nach Anteil am Gehalt', () => {
  const hue = (pct: number) => surplusHue(pct, 100);
  it('Stützstellen 0 / 2,5 / 10 / 25 %', () => {
    expect(SURPLUS_STOPS.map(([p]) => hue(p))).toEqual(SURPLUS_STOPS.map(([, h]) => h));
    expect(hue(40)).toBe(112);
  });
  it('fließend dazwischen, unter 0 rot', () => {
    expect(hue(1.25)).toBeCloseTo(19.5, 5);
    expect(hue(-5)).toBe(9);
    expect(surplusHue(100, null)).toBe(9);
  });
  it('Dezember 32 % grün, Jänner 0,3 % rot, Februar 10,4 % gelbgrün', () => {
    const [dec, jan, feb] = leftMonths(ds, plan, M_START).map((m) => surplusHue((m.left ?? 0) / 100, m.salary));
    expect(dec).toBe(112);
    expect(jan).toBeLessThan(15);
    expect(feb).toBeGreaterThan(70);
    expect(feb).toBeLessThan(80);
  });
});

describe('Polster-Verlauf', () => {
  it('Stufen ergeben den Stand: Start + Σ Stufen = € 19.423', () => {
    const l = polsterLine(s.cushionMoves, s.cushionBalance!, TODAY);
    expect(l.start + sum(l.steps.map((x) => x.amount))).toBe(1942300);
    expect(l.steps.at(-1)!.value).toBe(1942300);
    expect(l.end).toBe(1942300);
  });
  it('hero-umschalter-polster-fix: beginnt beim Start-Eintrag € 19.000 am 01.10., nicht bei € 0', () => {
    const l = polsterLine(s.cushionMoves, s.cushionBalance!, TODAY);
    expect([l.from, l.start]).toEqual(['2026-10-01', 1900000]);
    expect(l.steps.map((x) => x.value)).toEqual([1942300]);
  });
  it('nur die letzten 6 Monate: ältere Einträge stecken im Startwert', () => {
    const moves = [
      { date: '2026-01-10', amount: 500000 },
      { date: '2026-09-01', amount: 100000 },
      { date: '2026-12-02', amount: -2500 },
    ];
    const l = polsterLine(moves, 597500, TODAY);
    expect(l.from).toBe('2026-09-01');
    expect(l.start).toBe(500000);
    expect(l.steps.map((x) => x.value)).toEqual([600000, 597500]);
  });
});

describe('Aufteilungsbalken', () => {
  const sumR = reserveSummary({ ds, plan, settings: s, start: M_START });
  const c = toCents(card(M_ACTIVE).left!);
  const draft = sheetDraft({ left: c, missing: sheetMissing(s, sumR, M_ACTIVE, M_ACTIVE, c), c: cushionOf(s), booked: bookedOf(s, M_ACTIVE), checked: {} })!;
  it('686 + 577 + 2.229,19 = 3.492,19', () => {
    const bar = splitBar(draft, {});
    expect(bar.map((p) => p.cents)).toEqual([68600, 57700, 222919]);
    expect(sum(bar.map((p) => p.cents))).toBe(draft.surplus);
    expect(bar.every((p) => !p.strong)).toBe(true);
  });
  it('angehakt: volle Farbe', () => {
    expect(splitBar(draft, { cushion: true }).map((p) => p.strong)).toEqual([false, true, false]);
  });
});

describe('Analyse: „nur im {Monat}“ als eine Zeile', () => {
  it('Haushalt, nur im Februar: € 2.402 → € 2.401,67, einmalig −€ 0,33; die Rückkehr entfällt; Σ / Jahr 0', () => {
    const t = optimizationTimeline(ds, M_ACTIVE);
    const lines = changeLines(t.entries).filter((l) => l.entry.position.name === 'Haushalt');
    expect(lines).toHaveLength(1);
    const l = lines[0]!;
    expect(l.kind).toBe('only');
    if (l.kind !== 'only') return;
    expect([l.period, l.usual, l.amount, l.once]).toEqual(['2027-02', 2402, 2401.67, -0.33]);
    const pair = t.entries.filter((e) => e.position.name === 'Haushalt');
    expect(Math.round(sum(pair.map((e) => e.annualDelta)) * 100)).toBe(0);
  });
  it('echte Änderungen bleiben: Amex € 690 → € 717,80', () => {
    const lines = changeLines(optimizationTimeline(ds, M_ACTIVE).entries).filter((l) => l.entry.position.name === 'Amex');
    expect(lines.map((l) => [l.kind, l.entry.from.amount, l.entry.to.amount])).toEqual([['change', 690, 717.8]]);
  });
});
