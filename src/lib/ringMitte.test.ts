// rücklage-quelle-und-ring, Punkt 4 und 5: die Ringmitte zählt Rechnungen + Vermögensaufbau vom Netto; ein gewähltes
// Segment. Nachgebaute Testdaten (tests/fixtures/ring.ts), nur erfundene Zahlen.
import { describe, expect, it } from 'vitest';
import { ringDataset, R_ACTIVE, R_NEXT } from '../../tests/fixtures/ring';
import { goldenDataset, goldenSettings, P2 } from '../../tests/fixtures/golden-month';
import { monthItems } from './calc';
import { donut, ringAmounts, ringFigures, ringProgress, segmentMiddle } from './heroDonut';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import { toKontoSettings } from '../db/settings';

const TODAY = new Date(2026, 11, 4);

describe('Punkt 4: Ringmitte = Rechnungen + Vermögensaufbau', () => {
  const ds = ringDataset();
  const plan = monthPlan(ds, R_ACTIVE, toKontoSettings({}), 1);

  it('aktiver Monat: € 3.714,00 BEZAHLT · € 1.780,00 NOCH OFFEN · 68 % · 15 von 20', () => {
    const f = ringFigures(monthItems(ds, R_ACTIVE, 1));
    expect([f.paid, f.open, f.paidCount, f.count]).toEqual([371400, 178000, 15, 20]);
    expect(ringAmounts(f, false)).toEqual({ kind: 'open', paid: 371400, open: 178000 });
    const p = ringProgress(f);
    expect([p.percent, p.paid, p.count]).toEqual([68, 15, 20]);
  });

  it('Jänner (Gehalt geplant): € 3.985,67 GEPLANT · davon € 800,00 · 0 von 18 · 0 %', () => {
    const card = monthCard(ds, R_NEXT, plan, 1, TODAY);
    expect(card.salary.fallback).toBe(true);
    const f = ringFigures(monthItems(ds, R_NEXT, 1));
    expect(ringAmounts(f, true)).toEqual({ kind: 'planned', total: 398567, wealth: 80000 });
    const p = ringProgress(f);
    expect([p.percent, p.paid, p.count]).toEqual([0, 0, 18]);
  });

  it('„nicht vom Netto“ zählt nicht: eine Einmalzahlung Vermögensaufbau aus anderer Quelle bleibt draußen', () => {
    const d = ringDataset();
    d.positions.push({
      id: 'r-miete-ein',
      name: 'Mieteinnahme angelegt',
      categoryId: 'r-va',
      history: [{ validFrom: R_ACTIVE, amount: 999, frequency: 'once', dueMonths: [12], dueDay: 10, dueDate: '2026-12-10' }],
      createdAt: '2026-12-01T08:00:00.000Z',
      sortOrder: 99,
      account: 'girokonto',
      fromNet: false,
    });
    const items = monthItems(d, R_ACTIVE, 1);
    expect(items.find((i) => i.name === 'Mieteinnahme angelegt')?.fromNet).toBe(false);
    expect(ringFigures(items)).toEqual(ringFigures(monthItems(ringDataset(), R_ACTIVE, 1)));
  });

  it('alles bezahlt → 100 %; nichts fällig → keine Rechnungen', () => {
    expect(ringProgress({ count: 3, paidCount: 3, paid: 100, open: 0, wealth: 0 }).percent).toBe(100);
    expect(ringProgress({ count: 3, paidCount: 2, paid: 9999, open: 1, wealth: 0 }).percent).toBe(99);
    expect(ringAmounts({ count: 0, paidCount: 0, paid: 0, open: 0, wealth: 0 }, true).kind).toBe('none');
  });
});

describe('Punkt 5: gewähltes Segment', () => {
  it('Betrag und „% vom Gehalt“ aus der Legende; Fehlbetrag mit „−“', () => {
    const g = goldenDataset();
    const plan = monthPlan(g, P2, goldenSettings(), 1);
    const ring = donut(monthCard(g, P2, plan, 1, TODAY));
    for (const seg of ring.rows) {
      const m = segmentMiddle(seg);
      expect(m.amount).toBe(seg.cents);
      expect(m.share).toBeCloseTo(Math.abs(seg.share));
    }
    const gap = segmentMiddle({ key: 'fehlbetrag', cents: -12345, share: -3.1 });
    expect(gap).toEqual({ amount: -12345, share: 3.1, gap: true });
  });
});
