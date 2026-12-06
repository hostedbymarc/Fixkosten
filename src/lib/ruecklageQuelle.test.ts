// rücklage-quelle-und-ring, Punkte 1, 2, 3 und 6: „Bezahlt aus“ je Monat und „Rücklage +€ X“ (Vorziehen), auf den
// nachgebauten Testdaten des Dezember-Falls (tests/fixtures/quelle.ts). Nur erfundene Zahlen.
import { describe, expect, it } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { monthItems, paidFromOf } from './calc';
import { expectedBalance, paidSinceAnchor } from './kontoBalance';
import { monthCard, monthLevel, transferOf } from './monthCard';
import { bigMonthFrom, monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { bigMonthCover, reserveSummary } from './reserveSummary';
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

describe('Punkt 1: „Bezahlt aus“ (Golden: Topf € 1.001,81, Übrig Dezember € 3.589,04, Baurechtszins € 262)', () => {
  const s = quelleSettings('even');
  const ds0 = quelleDataset('even');
  const base = look(ds0, s);

  it('Ausgangslage: Topf 1.001,81 · Übrig Dezember 3.589,04', () => {
    // aufraeumen-1 F: ① Dezember ist die bestätigte Überweisung 859,81 (Ist), nicht mehr der Plan 200,34
    expect(cents(transferOf(ds0, Q_ACTIVE, base.plan, Q_START))).toBe(85981);
    expect([base.topf, base.left]).toEqual([100181, 358904]);
  });

  it('abgehakt, Quelle Rücklage → Topf 739,81, Übrig 3.589,04', () => {
    const r = look(tick(ds0, 'h-baurecht', 262), s);
    expect([r.topf, r.left, r.direct, r.reserve]).toEqual([73981, 358904, base.direct, base.reserve]);
  });

  it('abgehakt, Quelle Direkt → Topf 1.001,81, Übrig 3.327,04, ② Direkt +262,00', () => {
    const r = look(tick(ds0, 'h-baurecht', 262, 'direct'), s);
    expect([r.topf, r.left, r.direct - base.direct, r.reserve]).toEqual([100181, 332704, 26200, base.reserve]);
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
    expect([r.topf, r.left, r.direct]).toEqual([100181, 332704, ticked.direct]);
    expect(cents(r.jan.reserve.total)).toBe(cents(ticked.jan.reserve.total));
  });

  it('Plan ②: mit „Direkt“ zählt Baurechtszins nicht mehr zu „nötig“; vorhanden bleibt der Topf', () => {
    const open = { ...ds0, positions: ds0.positions.map((p) => (p.id === 'h-baurecht' ? { ...p, paidFromIn: { [Q_ACTIVE]: 'direct' as const } } : p)) };
    const r = look(open, s);
    expect([base.sum.needed, r.sum.needed]).toEqual([225700, 225700 - 26200]);
    expect(r.sum.next.some((p) => p.name === 'Baurechtszins' && p.period === Q_ACTIVE)).toBe(false);
    expect(r.sum.next.reduce((a, p) => a + p.saved, 0)).toBe(r.sum.available);
  });

  it('zurück auf Standard → exakt die Ausgangswerte', () => {
    const back = { ...ds0, payments: ds0.payments.map((p) => ({ ...p })) };
    const r = look(back, s);
    expect([r.topf, r.left, r.direct, r.reserve]).toEqual([base.topf, base.left, base.direct, base.reserve]);
    expect(r.plan.months.map((m) => m.transfer)).toEqual(base.plan.months.map((m) => m.transfer));
    expect(r.sum).toEqual(base.sum);
  });
});

describe('Punkt 2: Vorziehen „Rücklage +€ X“ (Golden: Überschuss 3.589,04 bzw. 3.508,70, Topf 1.001,81, nötig bis Februar 2.257,00)', () => {
  const pull = (s: KontoSettings, amount: number): KontoSettings => ({ ...s, reservePulls: [{ id: 'v1', period: Q_ACTIVE, amount, at: '2026-12-04T09:00:00.000Z' }] });

  it('„Im Monat zahlen“: vorbelegt 1.255,19 → Topf 2.257,00, Übrig Dezember 2.253,51, ① beider Gehälter 0,00, Jänner Übrig −1.136,67', () => {
    const s = quelleSettings('due');
    const ds = quelleDataset('due');
    const before = look(ds, s);
    expect([before.topf, before.left, before.sum.needed, before.sum.horizon]).toEqual([100181, 350870, 225700, FEB]);
    // vorbelegt: min(Überschuss, fehlt bis H)
    const missing = before.sum.needed - before.sum.available;
    expect(Math.min(before.left, missing)).toBe(125519);
    const after = look(ds, pull(s, 125519));
    expect([after.topf, after.left]).toEqual([225700, 225351]);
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
    expect([after.topf, after.left]).toEqual([225700, 233385]);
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

describe('Punkt 6: „Nächster großer Monat“ mit der Rechnung von ② (Golden: Februar € 1.946,00)', () => {
  const cover = (ds: Dataset, s: KontoSettings) => {
    const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
    const big = bigMonthFrom(plan, Q_ACTIVE)!;
    return { plan, big, cover: bigMonthCover({ ds, plan, settings: s, start: Q_START }, big.period) };
  };

  it.each(['even', 'due'] as const)('„%s“: Februar 1.946,00 kommt mit dem Februar-Gehalt, nicht rot', (mode) => {
    const ds = quelleDataset(mode);
    const { plan, big, cover: c } = cover(ds, quelleSettings(mode));
    expect([big.period, Math.round(big.total * 100)]).toEqual([FEB, 194600]);
    expect(c).toEqual({ kind: 'comes', period: FEB });
    if (mode === 'due') {
      // vorher: die Monatskarte allein meldete „Geht sich nicht aus“
      const card = monthCard(ds, FEB, plan, Q_START, TODAY);
      expect(monthLevel({ before: card.beforeSpielgeld, left: card.left })?.kind).toBe('short');
    }
  });

  it('Topf reicht schon bis Februar → „Schon gedeckt“', () => {
    const s = quelleSettings('even', 2257, 0);
    expect(cover(quelleDataset('even'), s).cover).toEqual({ kind: 'covered' });
  });

  it('zu kleines Februar-Gehalt → rot, genau mit der Differenz', () => {
    const ds = quelleDataset('due');
    ds.monthClose.push({ period: FEB, netSalary: 600, updatedAt: '2026-11-25T08:00:00.000Z' });
    const s = quelleSettings('due');
    const { plan, cover: c } = cover(ds, s);
    const sum = reserveSummary({ ds, plan, settings: s, start: Q_START, until: FEB });
    // ① Februar 1.255,19 – das Februar-Gehalt trägt davon nur € 600
    expect(cents(transferOf(ds, FEB, plan, Q_START))).toBe(125519);
    expect([sum.needed, sum.available, sum.toSet]).toEqual([225700, 100181, 0]);
    // nötig bis Februar − vorhanden − ① Jänner − Februar-Gehalt = 2.257,00 − 1.001,81 − 0 − 600,00 = 655,19
    expect(c).toEqual({ kind: 'short', cents: 65519 });
  });
});

describe('Punkt 3: „Aktuell · nach {n} bezahlten Rechnungen“', () => {
  const s = quelleSettings('even');
  it('zählt nur Rechnungen aus der Rücklage, bezahlt nach dem Stand', () => {
    const ds0 = quelleDataset('even');
    const n0 = paidSinceAnchor(ds0, s);
    expect(paidSinceAnchor(tick(ds0, 'h-baurecht', 262), s)).toBe(n0 + 1);
    expect(paidSinceAnchor(tick(ds0, 'h-baurecht', 262, 'direct'), s)).toBe(n0);
    expect(paidSinceAnchor(tick(ds0, 'q-garage', 50), s)).toBe(n0);
    expect(paidSinceAnchor(tick(ds0, 'q-garage', 50, 'reserve'), s)).toBe(n0 + 1);
    expect(paidSinceAnchor(ds0, { anchor: null })).toBe(0);
  });
});

describe('Eine Quelle je Position und Monat (paidFrom an drei Orten, keine doppelte Wirkung)', () => {
  const MONTHS = Array.from({ length: 14 }, (_, i) => addPeriods('2026-11', i));
  const base = quelleDataset('even');
  /** alle drei Orte gleichzeitig und widersprüchlich gesetzt */
  const mixed = (): Dataset => {
    const ds = tick(
      { ...base, positions: base.positions.map((p) => (p.id === 'h-baurecht' ? { ...p, paidFromIn: { [Q_ACTIVE]: 'direct' as const } } : p.id === 'q-garage' ? { ...p, paidFromIn: { [Q_ACTIVE]: 'reserve' as const, [JAN]: 'reserve' as const } } : p)) },
      'h-baurecht',
      262,
      'reserve',
    );
    return { ...ds, oneOffs: [{ id: 'o1', positionId: 'h-baurecht', period: Q_ACTIVE, amount: 12, label: 'Nachzahlung', paidFrom: 'direct' }] };
  };
  const withOneOff = (ds: Dataset): Dataset => ({ ...ds, oneOffs: [{ id: 'o1', positionId: 'h-baurecht', period: Q_ACTIVE, amount: 12, label: 'Nachzahlung' }] });

  it('jeder Schlüssel (Position@Monat, Einmalzahlung@Monat) kommt je Monat genau einmal vor', () => {
    const ds = mixed();
    for (const m of MONTHS) {
      const keys = monthItems(ds, m, Q_START).map((i) => i.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('Vorrang: Einmalzahlung > Haken > Monat der Position > Standard – je genau ein Konto', () => {
    const ds = mixed();
    const pos = (id: string) => ds.positions.find((p) => p.id === id)!;
    expect(paidFromOf(ds, pos('h-baurecht'), Q_ACTIVE)).toBe('reserve');
    expect(paidFromOf(ds, pos('h-baurecht'), Q_ACTIVE, ds.oneOffs[0])).toBe('direct');
    expect(paidFromOf(ds, pos('q-garage'), Q_ACTIVE)).toBe('reserve');
    expect(paidFromOf(ds, pos('q-garage'), '2027-03')).toBeUndefined();
    const dec = monthItems(ds, Q_ACTIVE, Q_START);
    expect(dec.find((i) => i.key === `h-baurecht@${Q_ACTIVE}`)!.account).toBe('fixkostenkonto');
    expect(dec.find((i) => i.key === `o1@${Q_ACTIVE}`)!.account).toBe('girokonto');
    expect(dec.find((i) => i.key === `q-garage@${Q_ACTIVE}`)!.account).toBe('fixkostenkonto');
  });

  it('die Quelle verschiebt nur: Summe aller Posten je Monat und ② + Rücklage-Posten gleich wie ohne „Bezahlt aus“', () => {
    const ds = mixed();
    const ref = withOneOff(tick(base, 'h-baurecht', 262));
    const total = (d: Dataset, m: string) => monthItems(d, m, Q_START).reduce((a, i) => a + Math.round(i.amount * 100), 0);
    const s = quelleSettings('even');
    for (const m of MONTHS) {
      expect(total(ds, m)).toBe(total(ref, m));
      const card = (d: Dataset) => monthCard(d, m, monthPlan(d, m, s, Q_START), Q_START, TODAY);
      const sum = (d: Dataset) => {
        const k = card(d);
        return cents(k.direct.total) + monthItems(d, m, Q_START).filter((i) => i.account === 'fixkostenkonto' && i.kind === 'expense').reduce((a, i) => a + Math.round(i.amount * 100), 0);
      };
      expect(sum(ds)).toBe(sum(ref));
    }
  });
});
