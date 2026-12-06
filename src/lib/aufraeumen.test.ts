// aufraeumen-1: A (Y nach H), B (Prozentzeile), I (Zähler = Ringmitte). Nur erfundene Testdaten.
import { describe, expect, it } from 'vitest';
import { goldenDataset, P2, P3 } from '../../tests/fixtures/golden-month';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { monthItems } from './calc';
import { ringAmounts, ringFigures, ringProgress } from './heroDonut';
import { t } from './kontoTexts';
import { transferOf } from './monthCard';
import { monthPlan } from './monthPlan';
import { afterHorizon, haveSplit, percents, reserveSummary, type ReserveSummary } from './reserveSummary';
import type { Dataset } from './types';

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('A: „Wegen {H}. Danach ca. € Y.“', () => {
  const s = quelleSettings('even');
  const ds = quelleDataset('even');
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const sum = reserveSummary({ ds, plan, settings: s, start: Q_START });

  it('Y = ① des ersten Gehalts nach H, auf ganze Euro gerundet', () => {
    expect(sum.horizon).toBe('2027-02');
    const next = plan.months.find((m) => m.period > sum.horizon)!;
    expect(next.period).toBe('2027-03');
    const y = afterHorizon(ds, plan, sum, Q_START);
    expect(y).toBe(Math.round(transferOf(ds, next.period, plan, Q_START)) * 100);
    expect(y! % 100).toBe(0);
    expect(y).not.toBe(Math.round(sum.toSet / 100) * 100);
    expect(t('plan3.set.because', { monat: 'Februar' })).toBe('Wegen Februar.');
  });

  it('kein Gehalt nach H → kein „Danach …“', () => {
    const short = { ...plan, months: plan.months.filter((m) => m.period <= sum.horizon) };
    expect(afterHorizon(ds, short, sum, Q_START)).toBeNull();
  });

  it('Y gleich dem aktuellen Betrag (ganze Euro) → kein „Danach …“', () => {
    const y = afterHorizon(ds, plan, sum, Q_START)!;
    expect(afterHorizon(ds, plan, { ...sum, toSet: y + 40 }, Q_START)).toBeNull();
    expect(afterHorizon(ds, plan, { ...sum, toSet: y - 49 }, Q_START)).toBeNull();
    expect(afterHorizon(ds, plan, { ...sum, toSet: y + 51 }, Q_START)).toBe(y);
  });
});

describe('B: „{a} % da · {b} % … · {c} % …“ – ganzzahlig, Summe 100 (größter Rest)', () => {
  const base = (pct: [number, number, number], later: ReserveSummary['later']): ReserveSummary =>
    ({ lead: null, horizon: '2027-02', salaryPeriod: '2027-01', later, bar: { have: 0, fresh: 0, open: 0, pct } }) as unknown as ReserveSummary;

  it('44,4 / 27,8 / 27,8 → 44 · 28 · 28', () => {
    const pct = percents([444, 278, 278]);
    expect(pct).toEqual([44, 28, 28]);
    const split = haveSplit(base(pct, { period: '2027-02', count: 1, cents: 1 }), 25);
    expect(split).toEqual({
      kind: 'split',
      parts: [
        { key: 'have', pct: 44, label: null },
        { key: 'fresh', pct: 28, label: 'Dezember' },
        { key: 'open', pct: 28, label: 'Jänner' },
      ],
    });
  });

  it('Grenzfälle: 33,3 / 33,3 / 33,4 und Drittel → Summe immer 100', () => {
    expect(percents([333, 333, 334])).toEqual([33, 33, 34]);
    expect(percents([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    for (const parts of [[1, 1, 1], [2, 2, 2], [1, 2, 3], [999, 1, 0], [5, 5, 90], [1, 0, 2], [7, 7, 7]]) {
      expect(percents(parts).reduce((a, b) => a + b, 0), parts.join('/')).toBe(100);
    }
  });

  it('Rest über mehrere Gehälter → „später“; 0 % fällt weg; vorhanden ≥ nötig → „✓ Bis H alles da“', () => {
    const more = haveSplit(base([40, 30, 30], { period: '2027-03', count: 2, cents: 1 }), 25);
    expect(more.kind === 'split' && more.parts[2]).toEqual({ key: 'open', pct: 30, label: 'later' });
    expect(t('plan3.have.part', { prozent: 30, monat: t('plan3.have.laterWord') })).toBe('30 % später');
    const none = haveSplit(base([60, 40, 0], null), 25);
    expect(none.kind === 'split' && none.parts.map((p) => p.key)).toEqual(['have', 'fresh']);
    expect(haveSplit({ ...base([100, 0, 0], null), lead: 5 } as ReserveSummary, 25)).toEqual({ kind: 'all', horizon: '2027-02' });
  });
});

describe('I: Zähler = Ringmitte (Rechnungen + Vermögensaufbau vom Netto)', () => {
  /** Golden-Monat nachgebaut: Dezember 20 Posten (15 bezahlt), Jänner 18 */
  function counted(): Dataset {
    const ds = goldenDataset();
    ds.positions.push({
      id: 'g-parken',
      name: 'Parkplatz',
      categoryId: 'g-wohnen',
      history: [{ validFrom: '2026-01', amount: 40, frequency: 'monthly', dueMonths: ALL, dueDay: 2 }],
      createdAt: '2026-01-01T08:00:00.000Z',
      sortOrder: 80,
    });
    ds.oneOffs.push(
      { id: 'o-a', positionId: 'g-strom', period: P2, amount: 20, label: 'Nachzahlung' },
      { id: 'o-b', positionId: 'g-handy', period: P2, amount: 15, label: 'Zusatzpaket' },
    );
    const items = monthItems(ds, P2, 1).filter((i) => !i.key.startsWith('o-'));
    for (const i of items.slice(0, 15)) {
      const positionId = i.key.split('@')[0]!;
      ds.payments.push({ id: `pay-${positionId}`, positionId, period: P2, status: 'paid', plannedAmount: i.amount, actualAmount: i.amount, paidAt: '2026-12-02T09:00:00.000Z' });
    }
    return ds;
  }

  it('aktiver Monat 15 von 20, künftiger Monat 0 von 18 – Vermögensaufbau zählt mit', () => {
    const ds = counted();
    const dec = ringFigures(monthItems(ds, P2, 1));
    const jan = ringFigures(monthItems(ds, P3, 1));
    expect([dec.paidCount, dec.count]).toEqual([15, 20]);
    expect([jan.paidCount, jan.count]).toEqual([0, 18]);
    // the middle (view A) and the line under it say the same
    expect(ringProgress(dec)).toMatchObject({ paid: 15, count: 20 });
    expect(t('donut.of', { x: dec.paidCount, n: dec.count })).toBe('15 von 20');
    expect(t('bills.count', { x: dec.paidCount, n: dec.count })).toBe('15 von 20 bezahlt');
    expect(t('bills.count', { x: jan.paidCount, n: jan.count })).toBe('0 von 18 bezahlt');
    // the savings positions are part of n
    expect(monthItems(ds, P2, 1).filter((i) => i.kind === 'savings' && i.fromNet).length).toBe(2);
    expect(ringAmounts(jan, true)).toMatchObject({ kind: 'planned' });
  });
});
