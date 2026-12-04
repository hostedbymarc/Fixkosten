// rücklage-quelle-und-ring, Punkte 1 und 2: „Bezahlt aus“ je Monat und „Rücklage +€ X“ (Vorziehen), auf den
// nachgebauten Testdaten des Dezember-Falls (tests/fixtures/quelle.ts). Nur erfundene Zahlen.
import { describe, expect, it } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { expectedBalance } from './kontoBalance';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import { reserveSummary } from './reserveSummary';
import type { KontoSettings } from '../db/settings';
import type { Dataset, PaidFrom } from './types';

const TODAY = new Date(2026, 11, 4);
const JAN = '2027-01';
const FEB = '2027-02';
const cents = (v: number | null) => Math.round((v ?? NaN) * 100);

function look(ds: Dataset, s: KontoSettings) {
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const card = (p: string) => monthCard(ds, p, plan, Q_START, TODAY);
  const dec = card(Q_ACTIVE);
  return {
    plan,
    topf: cents(expectedBalance(ds, s)),
    left: cents(dec.left),
    direct: cents(dec.direct.total),
    reserve: cents(dec.reserve.total),
    jan: card(JAN),
    feb: card(FEB),
    sum: reserveSummary({ ds, plan, settings: s, start: Q_START }),
  };
}

const tick = (ds: Dataset, id: string, amount: number, paidFrom?: PaidFrom): Dataset => ({
  ...ds,
  payments: [
    ...ds.payments,
    { id: `${id}@${Q_ACTIVE}`, positionId: id, period: Q_ACTIVE, status: 'paid', plannedAmount: amount, actualAmount: amount, paidAt: '2026-12-01T09:00:00.000Z', ...(paidFrom ? { paidFrom } : {}) },
  ],
});

describe('Punkt 1: „Bezahlt aus“ (Golden: Topf € 1.001,81, Übrig Dezember € 4.248,51, Baurechtszins € 262)', () => {
  const s = quelleSettings('even');
  const ds0 = quelleDataset('even');
  const base = look(ds0, s);

  it('Ausgangslage: Topf 1.001,81 · Übrig Dezember 4.248,51', () => {
    expect([base.topf, base.left]).toEqual([100181, 424851]);
  });

  it('abgehakt, Quelle Rücklage → Topf 739,81, Übrig 4.248,51', () => {
    const r = look(tick(ds0, 'h-baurecht', 262), s);
    expect([r.topf, r.left, r.direct, r.reserve]).toEqual([73981, 424851, base.direct, base.reserve]);
  });

  it('abgehakt, Quelle Direkt → Topf 1.001,81, Übrig 3.986,51, ② Direkt +262,00', () => {
    const r = look(tick(ds0, 'h-baurecht', 262, 'direct'), s);
    expect([r.topf, r.left, r.direct - base.direct, r.reserve]).toEqual([100181, 398651, 26200, base.reserve]);
    // monthPlan plans the later salaries with the higher pot
    expect(cents(r.jan.reserve.total)).toBeLessThan(cents(base.jan.reserve.total));
  });

  it('Direkt-Posten € 50, abgehakt, Quelle Rücklage → Topf −50,00, ② −50,00, Übrig +50,00', () => {
    const r = look(tick(ds0, 'q-garage', 50, 'reserve'), s);
    expect([r.topf - base.topf, r.direct - base.direct, r.left - base.left, r.reserve - base.reserve]).toEqual([-5000, -5000, 5000, 0]);
  });

  it('offen, aber „Bezahlt aus“ gewählt: wirkt in der Planung dieses Monats gleich (Plan-Betrag)', () => {
    const open = { ...ds0, positions: ds0.positions.map((p) => (p.id === 'h-baurecht' ? { ...p, paidFromIn: { [Q_ACTIVE]: 'direct' as const } } : p)) };
    const r = look(open, s);
    const ticked = look(tick(ds0, 'h-baurecht', 262, 'direct'), s);
    expect([r.topf, r.left, r.direct]).toEqual([100181, 398651, ticked.direct]);
    expect(cents(r.jan.reserve.total)).toBe(cents(ticked.jan.reserve.total));
  });

  it('zurück auf Standard → exakt die Ausgangswerte', () => {
    const back = { ...ds0, payments: ds0.payments.map((p) => ({ ...p })) };
    const r = look(back, s);
    expect([r.topf, r.left, r.direct, r.reserve]).toEqual([base.topf, base.left, base.direct, base.reserve]);
    expect(r.plan.months.map((m) => m.transfer)).toEqual(base.plan.months.map((m) => m.transfer));
    expect(r.sum).toEqual(base.sum);
  });
});

describe('Punkt 2: Vorziehen „Rücklage +€ X“ (Golden: Überschuss 4.248,51, Topf 1.001,81, nötig bis Februar 2.257,00)', () => {
  const pull = (s: KontoSettings, amount: number): KontoSettings => ({ ...s, reservePulls: [{ id: 'v1', period: Q_ACTIVE, amount, at: '2026-12-04T09:00:00.000Z' }] });

  it('„Im Monat zahlen“: vorbelegt 1.255,19 → Topf 2.257,00, Übrig Dezember 2.993,32, ① beider Gehälter 0,00, Jänner Übrig −1.136,67', () => {
    const s = quelleSettings('due');
    const ds = quelleDataset('due');
    const before = look(ds, s);
    expect([before.topf, before.left, before.sum.needed, before.sum.horizon]).toEqual([100181, 424851, 225700, FEB]);
    // vorbelegt: min(Überschuss, fehlt bis H)
    const missing = before.sum.needed - before.sum.available;
    expect(Math.min(before.left, missing)).toBe(125519);
    const after = look(ds, pull(s, 125519));
    expect([after.topf, after.left]).toEqual([225700, 299332]);
    expect(after.reserve - before.reserve).toBe(125519);
    expect([cents(after.jan.reserve.total), cents(after.feb.reserve.total)]).toEqual([0, 0]);
    expect(cents(after.jan.left)).toBe(-113667);
    expect(after.sum.covered).toBe(true);
  });

  it('„Gleichmäßig“: bis Februar gedeckt, die Raten tragen nur noch spätere Zahlungen', () => {
    const s = quelleSettings('even');
    const ds = quelleDataset('even');
    const before = look(ds, s);
    expect([cents(before.jan.reserve.total), cents(before.feb.reserve.total)]).toEqual([62760, 62760]);
    const after = look(ds, pull(s, 125519));
    expect([after.topf, after.left]).toEqual([225700, 299332]);
    expect(after.sum.covered).toBe(true);
    expect(cents(after.jan.reserve.total)).toBeLessThan(62760);
  });

  it('Rückgängig → Ausgangswerte', () => {
    const s = quelleSettings('due');
    const ds = quelleDataset('due');
    const before = look(ds, s);
    const undone = look(ds, { ...pull(s, 125519), reservePulls: [] });
    expect([undone.topf, undone.left, undone.reserve]).toEqual([before.topf, before.left, before.reserve]);
    expect(undone.plan.months.map((m) => m.transfer)).toEqual(before.plan.months.map((m) => m.transfer));
  });

  it('Vorziehen 0: nichts ändert sich', () => {
    const s = quelleSettings('due');
    const ds = quelleDataset('due');
    expect(look(ds, { ...s, reservePulls: [] }).left).toBe(look(ds, s).left);
  });
});
