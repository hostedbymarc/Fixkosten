// plan-drei-antworten: reserveSummary() on the golden data (decision 1A/2A: „angespart“ is monthPlan's pot in date
// order, monthPlan and monthCard unchanged). Pot € 500, Kfz € 360 due in December, the Steuerberater gets € 140.
// Invented figures only.
import { describe, expect, it } from 'vitest';
import { goldenDataset, goldenSettings, P2, P3 } from '../../tests/fixtures/golden-month';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { extraHint, leftMonths, reserveSummary } from './reserveSummary';
import { salaryName } from './salaryMonth';
import type { PlanMode } from '../db/settings';
import type { Dataset, Position } from './types';

const POT = { balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' } };
const settingsOf = (mode: PlanMode) => goldenSettings({ planMode: mode, ...POT });
const tick = (ds: Dataset, id: string, period: string, planned: number, actual: number): Dataset => ({
  ...ds,
  payments: [...ds.payments, { id: `${id}@${period}`, positionId: id, period, status: 'paid', plannedAmount: planned, actualAmount: actual, paidAt: '2026-12-02T09:00:00.000Z' }],
});
const untick = (ds: Dataset, id: string, period: string): Dataset => ({ ...ds, payments: ds.payments.filter((p) => !(p.positionId === id && p.period === period)) });
const run = (ds: Dataset, mode: PlanMode = 'due', salaryPeriod?: string) => {
  const s = settingsOf(mode);
  const plan = monthPlan(ds, P2, s, 1);
  return { plan, sum: reserveSummary({ ds, plan, settings: s, start: 1, salaryPeriod }) };
};
const savedOf = (r: ReturnType<typeof run>['sum'], name: string) => r.next.find((p) => p.name === name)?.saved;

describe('Pflicht-Beispiel (Golden): Topf € 500, Kfz € 360 im Dezember, Steuerberater € 140', () => {
  const ds0 = goldenDataset();
  const before = run(ds0).sum;
  it('vorher: vorhanden 500,00 · Kfz offen 360,00 · Steuerberater angespart 140,00 · nötig 360,00 · ① 0,00', () => {
    expect(before.available).toBe(50000);
    expect(before.next.find((p) => p.name === 'Kfz-Versicherung' && p.period === P2)).toMatchObject({ amount: 36000, saved: 36000 });
    expect(savedOf(before, 'Steuerberater')).toBe(14000);
    expect([before.horizon, before.needed, before.toSet, before.covered]).toEqual([P2, 36000, 0, true]);
    expect(before.paid).toEqual([]);
  });
  const ticked = tick(ds0, 'g-kfz', P2, 360, 380);
  const after = run(ticked).sum;
  it('Kfz abgehakt mit Ist 380,00: vorhanden 120,00 · Kfz mit ✓ · Steuerberater 120,00 · Mehrkosten 20,00 · nötig 0,00 · ① 0,00', () => {
    expect(after.available).toBe(12000);
    expect(after.next.some((p) => p.name === 'Kfz-Versicherung' && p.period === P2)).toBe(false);
    expect(after.paid).toEqual([{ key: `g-kfz@${P2}`, name: 'Kfz-Versicherung', period: P2, actual: 38000, planned: 36000, extra: 2000, where: { kind: 'salary', period: P3, cents: 2000 } }]);
    expect(savedOf(after, 'Steuerberater')).toBe(12000);
    expect([after.needed, after.toSet, after.covered]).toEqual([0, 0, true]);
  });
  it('Hakerl weg: exakt die Vorher-Werte', () => {
    expect(run(untick(ticked, 'g-kfz', P2)).sum).toEqual(before);
  });
});

describe('Mehrkosten einer Rücklage-Zahlung (Entscheidung 2A: Monatskarte unverändert)', () => {
  const ds0 = goldenDataset();
  const ticked = tick(ds0, 'g-kfz', P2, 360, 380);
  const total = (ds: Dataset, mode: PlanMode) => run(ds, mode).plan.months.reduce((a, m) => a + Math.round(m.transfer * 100), 0);
  it('„Bei Fälligkeit“: Summe ① über alle Folge-Gehälter + 20,00; ③ des Zahlungsmonats gleich', () => {
    expect(total(ticked, 'due') - total(ds0, 'due')).toBe(2000);
    const left = (ds: Dataset) => monthCard(ds, P2, run(ds).plan, 1).left;
    expect(left(ticked)).toBe(left(ds0));
  });
  it('die betroffene Zahlung im nächsten Gehalt: „€ 20,00 mehr, wegen Kfz“', () => {
    const jan = run(ticked, 'due', P3).sum;
    const steuer = jan.rows.find((r) => r.name === 'Steuerberater')!;
    expect(steuer.extra).toEqual({ cents: 2000, because: ['Kfz-Versicherung'] });
    expect(run(ds0, 'due', P3).sum.rows.find((r) => r.name === 'Steuerberater')!.extra).toBeNull();
  });
  it('„Gleichmäßig“: ① + 10,00 → Übrig − 10,00, über die Monatskarte', () => {
    const [a, b] = [run(ds0, 'even'), run(ticked, 'even')];
    const card = (ds: Dataset, plan: typeof a.plan) => monthCard(ds, P2, plan, 1);
    expect(Math.round((card(ticked, b.plan).reserve.total - card(ds0, a.plan).reserve.total) * 100)).toBe(1000);
    expect(Math.round((card(ticked, b.plan).left! - card(ds0, a.plan).left!) * 100)).toBe(-1000);
    expect(b.sum.extra).toEqual({ cents: 1000, because: ['Kfz-Versicherung'] });
  });
  it('Girokonto-Rechnung teurer: ② + 20, Übrig − 20, im Plan kein Hinweis', () => {
    const strom = tick(ds0, 'g-strom', P2, 95, 115);
    const [a, b] = [run(ds0), run(strom)];
    expect(Math.round((monthCard(strom, P2, b.plan, 1).left! - monthCard(ds0, P2, a.plan, 1).left!) * 100)).toBe(-2000);
    expect(b.sum.paid).toEqual([]);
    expect(b.sum.extra).toBeNull();
  });
});

describe('zur Seite = ① der Monatskarte', () => {
  for (const mode of ['due', 'even'] as const)
    for (const period of [P2, P3, addPeriods(P3, 1)])
      it(`${mode} · ${period}`, () => {
        const { plan, sum } = run(goldenDataset(), mode, period);
        expect(sum.toSet).toBe(Math.round(monthCard(goldenDataset(), period, plan, 1).reserve.total * 100));
      });
});

describe('Modus „Bei Fälligkeit“ vs. „Gleichmäßig“', () => {
  it('Bei Fälligkeit: Zeilen mit Beträgen (Jänner: Steuerberater 460,00, letzte Rate); Summe der Zeilen = ①', () => {
    const jan = run(goldenDataset(), 'due', P3).sum;
    expect(jan.rows.map((r) => [r.name, r.amount, r.last])).toEqual([['Steuerberater', 46000, true]]);
    expect(jan.rows.reduce((a, r) => a + r.amount!, 0)).toBe(jan.toSet);
    expect([jan.horizon, jan.needed]).toEqual([P3, 60000 + 36000]);
  });
  it('Gleichmäßig: gleicher Betrag jeden Monat, keine Beträge je Zahlung; H = wie weit Topf und dieses Gehalt reichen', () => {
    const dec = run(goldenDataset(), 'even').sum;
    expect(dec.toSet).toBe(23000);
    expect(dec.rows.every((r) => r.amount === null)).toBe(true);
    // € 500 + € 230: Kfz Dezember (360) ja, Steuerberater Jänner (600) nicht mehr ganz → bis Dezember gedeckt
    expect([dec.horizon, dec.needed, dec.covered]).toEqual([P2, 36000, true]);
  });
});

describe('Randfälle', () => {
  it('Cent-Fall: zwei Raten 0,01 + 0,02 → 0,03, keine Rundungsdifferenz', () => {
    const ds = goldenDataset();
    const tiny = (id: string, amount: number): Position => ({
      id,
      name: id,
      categoryId: 'g-ruecklage',
      history: [{ validFrom: '2026-01', amount, frequency: 'annual', dueMonths: [2], dueDay: 10 }],
      createdAt: '2026-01-01T08:00:00.000Z',
      sortOrder: 90,
      account: 'fixkostenkonto',
      saving: { mode: 'spread', startMonth: P2 },
    });
    ds.positions = ds.positions.filter((p) => !['g-kfz', 'g-steuer'].includes(p.id)).concat(tiny('cent-a', 0.03), tiny('cent-b', 0.06));
    const s = goldenSettings({ planMode: 'custom' });
    const plan = monthPlan(ds, P2, s, 1);
    const sum = reserveSummary({ ds, plan, settings: s, start: 1 });
    expect(sum.rows.map((r) => [r.name, r.amount, r.rate]).sort()).toEqual([
      ['cent-a', 1, { k: 1, m: 3 }],
      ['cent-b', 2, { k: 1, m: 3 }],
    ]);
    expect(sum.toSet).toBe(3);
    expect(sum.rows.reduce((a, r) => a + r.amount!, 0)).toBe(3);
  });
  it('keine unregelmäßigen Zahlungen: nichts nötig, nichts zur Seite, gedeckt', () => {
    const ds = goldenDataset();
    ds.positions = ds.positions.filter((p) => !['g-kfz', 'g-steuer'].includes(p.id));
    const { sum } = run(ds);
    expect([sum.next, sum.rows, sum.needed, sum.toSet, sum.covered, sum.missing]).toEqual([[], [], 0, 0, true, 0]);
  });
  it('alles bezahlt: keine offene Zahlung mehr, nichts nötig', () => {
    let ds = tick(goldenDataset(), 'g-kfz', P2, 360, 360);
    ds = tick(ds, 'g-steuer', P3, 600, 600);
    ds = tick(ds, 'g-kfz', '2027-06', 360, 360);
    const { sum } = run(ds);
    expect([sum.next, sum.needed, sum.covered]).toEqual([[], 0, true]);
  });
});

describe('③ Übrig nach allem: aus der Monatskarte', () => {
  it('aktueller Monat + 2: Überschuss je Monatskarte, eingetragen oder geplant', () => {
    const ds = goldenDataset();
    const { plan } = run(ds);
    const rows = leftMonths(ds, plan, 1);
    expect(rows.map((r) => r.period)).toEqual([P2, P3, addPeriods(P3, 1)]);
    for (const r of rows) expect(r.left).toBe(Math.round(monthCard(ds, r.period, plan, 1).left! * 100));
    expect(rows.map((r) => r.estimated)).toEqual([false, true, true]);
  });
});

// plan-mehrkosten-hinweis: the line under a ticked payment that cost more follows what ① actually does (monthPlan and
// monthCard unchanged). Kfz € 360 in December ticked with € 380, golden data, pot € 0 / € 500 / € 3.000.
describe('Hinweis in ②: woher die Mehrkosten kommen (Kfz Ist 380, Plan 360)', () => {
  const at = (mode: PlanMode, pot: number) => {
    const s = goldenSettings({ planMode: mode, balance: pot, anchor: { amount: pot, at: '2026-11-20T08:00:00.000Z' } });
    const ds0 = goldenDataset();
    const ds = tick(ds0, 'g-kfz', P2, 360, 380);
    const [p0, p1] = [monthPlan(ds0, P2, s, 1), monthPlan(ds, P2, s, 1)];
    const paid = reserveSummary({ ds, plan: p1, settings: s, start: 1 }).paid[0]!;
    // ① and ③ of every month card, before → after
    const periods = [P2, ...p1.months.map((m) => m.period)].filter((x, i, l) => l.indexOf(x) === i);
    const delta = periods.map((period) => {
      const [a, b] = [monthCard(ds0, period, p0, 1), monthCard(ds, period, p1, 1)];
      return { period, set: Math.round((b.reserve.total - a.reserve.total) * 100), left: Math.round(((b.left ?? 0) - (a.left ?? 0)) * 100) };
    });
    return { paid, delta };
  };
  const sumSet = (d: { set: number }[]) => d.reduce((a, x) => a + x.set, 0);
  const hint = (p: Parameters<typeof extraHint>[0]) => extraHint(p, 1).replace(/\u00a0/g, ' ');

  it('ganz im aktuellen Gehalt („Bei Fälligkeit“, Topf € 0): ① Dezember + 20,00, ③ Dezember − 20,00', () => {
    const { paid, delta } = at('due', 0);
    expect(paid.where).toEqual({ kind: 'salary', period: P2, cents: 2000 });
    expect(hint(paid)).toBe(`+ € 20,00 teurer · aus dem ${salaryName(P2, 1)}`);
    expect(delta.filter((d) => d.set || d.left)).toEqual([{ period: P2, set: 2000, left: -2000 }]);
  });
  it('ganz in einem späteren Gehalt („Bei Fälligkeit“, Topf € 500): ① Jänner + 20,00, ③ Jänner − 20,00', () => {
    const { paid, delta } = at('due', 500);
    expect(paid.where).toEqual({ kind: 'salary', period: P3, cents: 2000 });
    expect(hint(paid)).toBe(`+ € 20,00 teurer · aus dem ${salaryName(P3, 1)}`);
    expect(delta.filter((d) => d.set || d.left)).toEqual([{ period: P3, set: 2000, left: -2000 }]);
  });
  it('verteilt („Gleichmäßig“, Topf € 500): ① Dezember und Jänner je + 10,00, ③ je − 10,00', () => {
    const { paid, delta } = at('even', 500);
    expect(paid.where).toEqual({ kind: 'spread', periods: [P2, P3], cents: 2000 });
    expect(hint(paid)).toBe('+ € 20,00 teurer · verteilt auf 2 Gehälter');
    expect(delta.filter((d) => d.set || d.left)).toEqual([
      { period: P2, set: 1000, left: -1000 },
      { period: P3, set: 1000, left: -1000 },
    ]);
  });
  it('vom Topf getragen (Topf € 3.000): kein ① steigt, kein ③ sinkt', () => {
    for (const mode of ['due', 'even'] as const) {
      const { paid, delta } = at(mode, 3000);
      expect(paid.where).toEqual({ kind: 'pot' });
      expect(hint(paid)).toBe('+ € 20,00 teurer · aus der Rücklage bezahlt');
      expect(delta.filter((d) => d.set || d.left)).toEqual([]);
    }
  });
  it('Regel: Σ Δ① = Mehrkosten (oder 0 beim Topf), ③ jedes Monats = − Δ① dieses Monats', () => {
    for (const mode of ['due', 'even'] as const)
      for (const pot of [0, 500, 3000]) {
        const { paid, delta } = at(mode, pot);
        expect(sumSet(delta), `${mode} ${pot}`).toBe(paid.where?.kind === 'pot' ? 0 : 2000);
        for (const d of delta) expect(d.left + d.set, `${mode} ${pot} ${d.period}`).toBe(0);
      }
  });
  it('ohne Mehrkosten (Ist = Plan): kein Hinweis', () => {
    const s = goldenSettings({ planMode: 'due', ...POT });
    const ds = tick(goldenDataset(), 'g-kfz', P2, 360, 360);
    expect(reserveSummary({ ds, plan: monthPlan(ds, P2, s, 1), settings: s, start: 1 }).paid[0]!.where).toBeNull();
  });
});
