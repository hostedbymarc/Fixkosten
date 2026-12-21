// fix-nur-monat-anzeige: an amount for one month only („Nur {Monat}“) is shown as such, not as a lasting change.
// marc-dez-2026 (PR #83, nachgebaut) plus invented cases.
import { describe, expect, it } from 'vitest';
import { dueItems } from './calc';
import { changeNote, onlyMonthAt } from './onlyMonth';
import { positionNote } from './positionNote';
import type { Dataset, PlanEntry, Position } from './types';
import { marcDataset, M_START } from '../../tests/fixtures/marc-dez-2026';

const TODAY = new Date(2026, 11, 20);
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const plain = (s: string | null) => (s === null ? null : s.replace(/[\s\u00a0\u202f]/g, ' '));
const monthly = (validFrom: string, amount: number, extra: Partial<PlanEntry> = {}): PlanEntry => ({ validFrom, amount, frequency: 'monthly', dueMonths: ALL, dueDay: 5, ...extra });

function note(ds: Dataset, name: string, period: string): string | null {
  const item = dueItems(ds, period, M_START).find((i) => i.position.name === name);
  if (!item) throw new Error(`${name} fehlt in ${period}`);
  return plain(positionNote(item, TODAY));
}
const byName = (ds: Dataset, name: string) => ds.positions.find((p) => p.name === name)!;

function withPosition(history: PlanEntry[], name = 'Strom'): Dataset {
  const ds = marcDataset();
  ds.positions.push({ id: `x-${name}`, name, categoryId: 'm-wohnen', history, createdAt: '2026-01-01T08:00:00.000Z', sortOrder: 99, account: 'girokonto' });
  return ds;
}

describe('„Nur {Monat}“ erkennen', () => {
  const ds = marcDataset();
  it('ETF Sparplan: Dezember € 415, sonst € 400', () => {
    expect(onlyMonthAt(byName(ds, 'ETF Sparplan'), '2026-12')).toEqual({ period: '2026-12', amount: 415, usual: 400 });
    expect(onlyMonthAt(byName(ds, 'ETF Sparplan'), '2027-01')).toBeNull();
  });
  it('Haushalt: Februar € 2.401,67, sonst € 2.402', () => {
    expect(onlyMonthAt(byName(ds, 'Haushalt'), '2027-02')).toEqual({ period: '2027-02', amount: 2401.67, usual: 2402 });
  });
  it('kein Paar: Rückkehr auf einen anderen Betrag, ohne Rückkehr, erster Eintrag', () => {
    const p = (history: PlanEntry[]): Position => ({ id: 'p', name: 'P', categoryId: 'c', history, createdAt: '', sortOrder: 0 });
    expect(onlyMonthAt(p([monthly('2026-01', 64), monthly('2027-03', 90), monthly('2027-04', 70)]), '2027-03')).toBeNull();
    expect(onlyMonthAt(p([monthly('2026-01', 64), monthly('2027-02', 70)]), '2027-02')).toBeNull();
    expect(onlyMonthAt(p([monthly('2026-12', 415), monthly('2027-01', 400)]), '2026-12')).toBeNull();
    // anderer Rhythmus nachher: keine Rückkehr
    expect(onlyMonthAt(p([monthly('2026-01', 64), monthly('2027-03', 90), { validFrom: '2027-04', amount: 64, frequency: 'quarterly', dueMonths: [1, 4, 7, 10] }]), '2027-03')).toBeNull();
  });
});

describe('Nebenzeile mit marc-dez-2026', () => {
  const ds = marcDataset();
  it('ETF Sparplan, Dezember, Monat-Tab: „nur im Dezember, sonst € 400“', () => {
    expect(note(ds, 'ETF Sparplan', '2026-12')).toBe('nur im Dezember, sonst € 400');
  });
  it('ETF Sparplan, Dezember, Positionen-Tab: dasselbe', () => {
    expect(plain(changeNote(byName(ds, 'ETF Sparplan'), '2026-12', TODAY))).toBe('nur im Dezember, sonst € 400');
  });
  it('ETF Sparplan, Jänner: keine Nebenzeile', () => {
    expect(note(ds, 'ETF Sparplan', '2027-01')).toBeNull();
  });
  it('Haushalt, Blick Dezember: „im Februar € 2.401,67“', () => {
    expect(note(ds, 'Haushalt', '2026-12')).toBe('im Februar € 2.401,67');
    expect(plain(changeNote(byName(ds, 'Haushalt'), '2026-12', TODAY))).toBe('im Februar € 2.401,67');
  });
  it('Haushalt, Februar: „nur im Februar, sonst € 2.402“', () => {
    expect(note(ds, 'Haushalt', '2027-02')).toBe('nur im Februar, sonst € 2.402');
  });
  it('Haushalt, März: keine Nebenzeile', () => {
    expect(note(ds, 'Haushalt', '2027-03')).toBeNull();
  });
  it('Chelsea Boots unverändert: „einmalig am 1.12., statt € 600 geplant“', () => {
    expect(note(ds, 'Chelsea Boots', '2026-12')).toBe('einmalig am 1.12., statt € 600 geplant');
  });
});

describe('erfundene Fälle', () => {
  it('echte Änderung: Strom € 64, ab Februar € 70 ohne Rückkehr → „ab Februar € 70“', () => {
    const ds = withPosition([monthly('2026-01', 64), monthly('2027-02', 70, { changedOn: '2027-02-01' })]);
    expect(note(ds, 'Strom', '2026-12')).toBe('ab Februar € 70');
  });
  it('Kombination: nur März € 90, echte Änderung ab Mai € 70 → Blick Dezember „im März € 90“', () => {
    const ds = withPosition([monthly('2026-01', 64), monthly('2027-03', 90, { changedOn: '2027-03-01' }), monthly('2027-04', 64, { changedOn: '2027-04-01' }), monthly('2027-05', 70, { changedOn: '2027-05-01' })]);
    expect(note(ds, 'Strom', '2026-12')).toBe('im März € 90');
    // nach dem März: die echte Änderung
    expect(note(ds, 'Strom', '2027-04')).toBe('ab Mai € 70');
  });
  it('Monat außerhalb dieses und nächsten Jahres mit Jahreszahl: „im Februar 2028 € 90“', () => {
    const ds = withPosition([monthly('2026-01', 64), monthly('2028-02', 90, { changedOn: '2028-02-01' }), monthly('2028-03', 64, { changedOn: '2028-03-01' })]);
    expect(note(ds, 'Strom', '2026-12')).toBe('im Februar 2028 € 90');
  });
  it('„Nur“-Monat, anders bezahlt: „statt € 415 geplant, nur im Dezember, sonst € 400“', () => {
    const ds = marcDataset();
    ds.payments.push({ id: 'etf-pay', positionId: 'm-etf', period: '2026-12', status: 'paid', plannedAmount: 415, actualAmount: 420, paidAt: '2026-12-03T10:00:00.000Z' });
    expect(note(ds, 'ETF Sparplan', '2026-12')).toBe('statt € 415 geplant, nur im Dezember, sonst € 400');
  });
});
