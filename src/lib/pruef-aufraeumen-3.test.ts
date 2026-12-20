// pruef-aufraeumen-3: Marcs Dezember 2026, nachgebaut (tests/fixtures/marc-dez-2026.ts) – die Anzeigen nach #82.
import { describe, expect, it } from 'vitest';
import { planChanges } from './calc';
import { dueItems } from './calc';
import { expectedBalance } from './kontoBalance';
import { monthDeviation } from './monthCard';
import { monthPlan } from './monthPlan';
import { cushionCover } from './polster';
import { polsterHead, polsterSentence } from './polsterText';
import { positionNote } from './positionNote';
import { dueGroups, planLegend } from './planLegend';
import { leftMonths, reserveSummary } from './reserveSummary';
import { marcDataset, marcSettings, M_ACTIVE, M_START } from '../../tests/fixtures/marc-dez-2026';

const TODAY = new Date(2026, 11, 20);
const plain = (s: string | null) => (s ?? '').replace(/[\s\u00a0\u202f]/g, ' ');

describe('pruef-aufraeumen-3 · marc-dez-2026', () => {
  const ds = marcDataset();
  const s = marcSettings();
  const plan = monthPlan(ds, M_ACTIVE, s, M_START);

  it('Rücklage: Anker 142 + 946,81 − 87 − 262 = 739,81', () => {
    expect(expectedBalance(ds, s)).toBe(739.81);
  });

  it('Datenform ETF: vor #82 „€ 415 statt € 400“, nächste Änderung 1.1.2027 € 400, nicht in „Geplante Änderungen“', () => {
    const etf = dueItems(ds, M_ACTIVE, M_START).find((i) => i.position.name === 'ETF Sparplan')!;
    expect(etf.planned).toBe(415);
    expect(monthDeviation(etf)).toEqual({ x: 415, y: 400 });
    expect(planChanges(ds).some((c) => c.position.name === 'ETF Sparplan')).toBe(false);
  });

  it('a) Nebenzeile ETF Sparplan (seit fix-nur-monat-anzeige: das Paar)', () => {
    const etf = dueItems(ds, M_ACTIVE, M_START).find((i) => i.position.name === 'ETF Sparplan')!;
    expect(plain(positionNote(etf, TODAY))).toBe('nur im Dezember, sonst € 400');
  });

  it('b) Plan: 149,19, Legende 739,81 / 149,19 / 686 = 1.575, Fällig nach Monat, 2 bezahlt', () => {
    const sum = reserveSummary({ ds, plan, settings: s, start: M_START });
    expect(sum.toSet).toBe(14919);
    expect(sum.needed).toBe(157500);
    expect(planLegend(sum, M_START).map((l) => [l.name, l.cents])).toEqual([
      ['Schon da', 73981],
      ['Vom Dezember-Gehalt', 14919],
      ['Vom Jänner-Gehalt', 68600],
    ]);
    expect(dueGroups(sum.next.slice(0, 5)).map((g) => [g.period, g.payments.map((p) => [p.name, p.amount, p.saved])])).toEqual([
      ['2027-01', [['Steuerberater', 84000, 73981], ['Entgelt Depot', 3500, 0], ['Entgelt Konto', 1400, 0]]],
      ['2027-02', [['Öffis', 68600, 0]]],
      ['2027-04', [['Entgelt Depot', 3500, 0]]],
    ]);
    expect(sum.paid.map((p) => [p.name, p.period])).toEqual([['Parqet', '2026-12'], ['Baurechtszins 1220', '2026-12']]);
  });

  it('c) Überschuss der nächsten Monate: +3.492,19 / +13,81 / +677,33', () => {
    expect(leftMonths(ds, plan, M_START).map((m) => [m.period, m.salary, m.estimated, m.left])).toEqual([
      ['2026-12', 10884, false, 349219],
      ['2027-01', 5300, false, 1381],
      ['2027-02', 6500, true, 67733],
    ]);
  });

  it('d) Polster: € 577 bis zum Ziel, Reicht für 5,7 Monate Fixkosten.', () => {
    expect(plain(polsterHead(s.cushionBalance!, s.cushionGoal).left)).toBe('€ 577 bis zum Ziel');
    expect(polsterSentence(cushionCover(plan, s.cushionBalance!, s.cushionGoal))).toBe('Reicht für 5,7 Monate Fixkosten.');
  });
});
