// plan-drei-antworten: reserveSummary() on the golden data (decision 1A/2A: „angespart“ is monthPlan's pot in date
// order, monthPlan and monthCard unchanged). Pot € 500, Kfz € 360 due in December, the Steuerberater gets € 140.
// Invented figures only.
import { describe, expect, it } from 'vitest';
import { goldenDataset, goldenSettings, P2, P3 } from '../../tests/fixtures/golden-month';
import { monthCard, transferOf } from './monthCard';
import { monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { extraHint, haveSplit, leftMonths, reserveSummary, roundingOnly } from './reserveSummary';
import { t } from './kontoTexts';
import { salaryName } from './salaryMonth';
import type { PlanMode } from '../db/settings';
import type { Dataset, Position } from './types';
const cents = (v: number) => Math.round(v * 100);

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
  it('vorher: vorhanden 500,00 · Kfz offen 360,00 · Steuerberater angespart 140,00 · bis Februar nötig 960,00 · ① 0,00 · € 460,00 mit dem Jänner-Gehalt', () => {
    expect(before.available).toBe(50000);
    expect(before.next.find((p) => p.name === 'Kfz-Versicherung' && p.period === P2)).toMatchObject({ amount: 36000, saved: 36000 });
    expect(savedOf(before, 'Steuerberater')).toBe(14000);
    // plan-horizont: H = Dezember + 2 Monate = Februar; Kfz 360 + Steuerberater 600
    expect([before.horizon, before.needed, before.toSet, before.covered]).toEqual(['2027-02', 96000, 0, false]);
    expect([before.short, before.later, before.missing]).toEqual([46000, { period: P3, count: 1, cents: 46000 }, 0]);
    expect(before.paid).toEqual([]);
  });
  const ticked = tick(ds0, 'g-kfz', P2, 360, 380);
  const after = run(ticked).sum;
  it('Kfz abgehakt mit Ist 380,00: vorhanden 120,00 · Kfz mit ✓ · Steuerberater 120,00 · Mehrkosten 20,00 · nötig 600,00 · ① 0,00 · € 480,00 mit dem Jänner-Gehalt', () => {
    expect(after.available).toBe(12000);
    expect(after.next.some((p) => p.name === 'Kfz-Versicherung' && p.period === P2)).toBe(false);
    expect(after.paid).toEqual([{ key: `g-kfz@${P2}`, name: 'Kfz-Versicherung', period: P2, actual: 38000, planned: 36000, extra: 2000, where: { kind: 'salary', period: P3, cents: 2000 } }]);
    expect(savedOf(after, 'Steuerberater')).toBe(12000);
    expect([after.needed, after.toSet, after.covered]).toEqual([60000, 0, false]);
    expect(after.later).toEqual({ period: P3, count: 1, cents: 48000 });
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
    expect([jan.horizon, jan.needed]).toEqual(['2027-02', 60000 + 36000]);
  });
  it('Gleichmäßig: gleicher Betrag jeden Monat; H = Februar; der Rest kommt mit dem Jänner-Gehalt', () => {
    const dec = run(goldenDataset(), 'even').sum;
    expect(dec.toSet).toBe(23000);
    // plan-horizont: jede Zahlung mit ihrem Anteil in €, Σ Anteile = ①
    expect(dec.rows.reduce((x, r) => x + r.amount!, 0)).toBe(dec.toSet);
    // € 500 + € 230 von nötig € 960 (Kfz 360 + Steuerberater 600): € 230 kommen mit dem Jänner-Gehalt (① 230)
    expect([dec.horizon, dec.needed, dec.covered, dec.short]).toEqual(['2027-02', 96000, false, 23000]);
    expect(dec.later).toEqual({ period: P3, count: 1, cents: 23000 });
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

// plan-horizont: the December case, rebuilt with invented data („Neuer Monat beginnt am“ 25, „Gleichmäßig“).
// Baurechtszins € 262 due in December (open), Entgelt Depot € 35 and Kontoführung € 14 quarterly from January,
// Steuerberater € 1.260 and Öffis € 686 in February. Before the December deposit € 142 were saved; the deposit
// was € 859,81 – vorhanden € 1.001,81.
describe('plan-horizont: Dezember, „Gleichmäßig“', () => {
  const ACTIVE = '2026-12';
  const yearly = (id: string, name: string, amount: number, frequency: 'annual' | 'quarterly', dueMonths: number[], dueDay: number): Position => ({
    id,
    name,
    categoryId: 'g-ruecklage',
    history: [{ validFrom: '2026-01', amount, frequency, dueMonths, dueDay }],
    createdAt: '2026-01-01T08:00:00.000Z',
    sortOrder: 80,
    account: 'fixkostenkonto',
  });
  const horizontDataset = (): Dataset => {
    const ds = goldenDataset();
    ds.positions = ds.positions
      .filter((p) => !['g-kfz', 'g-steuer'].includes(p.id))
      .concat(
        yearly('h-baurecht', 'Baurechtszins', 262, 'annual', [12], 1),
        yearly('h-depot', 'Entgelt Depot', 35, 'quarterly', [1, 4, 7, 10], 15),
        yearly('h-konto', 'Kontoführung', 14, 'quarterly', [1, 4, 7, 10], 20),
        yearly('h-steuer', 'Steuerberater', 1260, 'annual', [2], 15),
        yearly('h-oeffis', 'Öffis', 686, 'annual', [2], 1),
      );
    return ds;
  };
  const at = (before: number, deposit: number | null = 859.81) => {
    const ds = horizontDataset();
    const s = goldenSettings({
      planMode: 'even',
      balance: before,
      anchor: { amount: before, at: '2026-11-26T08:00:00.000Z' },
      checks: deposit === null ? [] : [{ period: ACTIVE, deposited: true, amount: deposit, answeredAt: '2026-11-26T09:00:00.000Z' }],
    });
    const plan = monthPlan(ds, ACTIVE, s, 25);
    return { plan, sum: reserveSummary({ ds, plan, settings: s, start: 25 }) };
  };

  it('Fall 1: Baurechtszins (Dezember, offen) zählt zu „nötig“ – bis Februar € 2.257,00', () => {
    const { sum } = at(142);
    expect(sum.salaryPeriod).toBe('2027-01');
    expect(salaryName(sum.salaryPeriod, 25)).toBe('Dezember-Gehalt');
    expect(sum.next.find((p) => p.name === 'Baurechtszins' && p.period === ACTIVE)).toBeTruthy();
    expect([sum.horizon, sum.needed]).toEqual(['2027-02', 26200 + 3500 + 1400 + 126000 + 68600]);
  });

  it('Invariante: Σ angespart über alle offenen Zahlungen = vorhanden, auf den Cent', () => {
    const { plan, sum } = at(142);
    expect(sum.available).toBe(100181);
    expect(sum.next.reduce((a, p) => a + p.saved, 0)).toBe(sum.available);
    // the 120,00: monthPlan's card of December counts Baurechtszins before the deposit (€ 142 saved), its plan
    // from the next salary on after it (Baurechtszins paid in full from today's balance) – now one frame: € 262
    expect(cents(plan.current.due.find((p) => p.name === 'Baurechtszins')!.saved)).toBe(14200);
    expect(sum.next.find((p) => p.name === 'Baurechtszins' && p.period === ACTIVE)!.saved).toBe(26200);
    for (const [before, deposit] of [[0, 859.81], [142, 859.81], [500, 859.81], [1200, 859.81], [142, null]] as const) {
      const r = at(before, deposit).sum;
      expect(r.next.reduce((a, p) => a + p.saved, 0), `${before} ${deposit}`).toBe(r.available);
    }
  });

  it('H: nächste Zahlung ≥ ① (Steuerberater, Februar); € 1.629,41 da → „44 % da · 28 % Dezember · 28 % Jänner“', () => {
    const { sum } = at(142);
    expect(sum.toSet).toBe(62760);
    expect(sum.available + sum.toSet).toBe(162941);
    expect([sum.short, sum.missing, sum.covered]).toEqual([62759, 0, false]);
    // aufraeumen-2, Punkt 1: the Jänner salary brings its ① from monthPlan (627,60), not the rest (627,59)
    expect(sum.later).toEqual({ period: '2027-02', count: 1, cents: 62760 });
    expect(haveSplit(sum, 25)).toEqual({
      kind: 'split',
      parts: [
        { key: 'have', pct: 44, label: null },
        { key: 'fresh', pct: 28, label: 'Dezember' },
        { key: 'open', pct: 28, label: 'Jänner' },
      ],
    });
  });

  it('① „Wofür?“: jede Zahlung der Rate mit ihrem Anteil, Σ Anteile = ①', () => {
    const { sum } = at(142);
    expect(sum.rows.length).toBe(9);
    expect(sum.rows.every((r) => r.amount !== null && r.amount > 0)).toBe(true);
    expect(sum.rows.reduce((a, r) => a + r.amount!, 0)).toBe(sum.toSet);
    expect(t('plan3.set.what', { n: sum.rows.length })).toBe('Wofür? 9 Zahlungen');
    // by date
    const dates = sum.rows.map((r) => r.date ?? `${r.period}-99`);
    expect([...dates].sort()).toEqual(dates);
  });

  it('aufraeumen-2, Punkt 1: Σ angezeigte Raten bis H = Σ Raten in monthPlan bis H, auf den Cent (627,60 + 627,60)', () => {
    let checked = 0;
    for (const [before, deposit] of [[142, 859.81], [0, 859.81], [500, 859.81], [142, null], [1200, 859.81]] as const) {
      const { plan, sum } = at(before, deposit);
      if (!sum.later) continue;
      const ds = horizontDataset();
      const periods = [plan.current.period, ...plan.months.map((m) => m.period)].filter((p, i, l) => l.indexOf(p) === i && p >= sum.salaryPeriod && p <= sum.later!.period);
      const fromPlan = periods.reduce((a, p) => a + Math.round(transferOf(ds, p, plan, 25) * 100), 0);
      expect(sum.toSet + sum.later.cents, `${before} ${deposit}`).toBe(fromPlan);
      expect(sum.bar.open, `${before} ${deposit}`).toBe(sum.later.cents);
      expect(sum.later.period <= sum.horizon).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    const { sum } = at(142);
    expect([sum.toSet, sum.later!.cents, sum.toSet + sum.later!.cents]).toEqual([62760, 62760, 125520]);
    // nötig − vorhanden stays the exact rest: 1.255,19; monthPlan's two rates bring 1.255,20
    expect(sum.needed - sum.available).toBe(125519);
  });

  it('aufraeumen-2, Punkt 1: nur Rundungs-Cents – bis 1 Cent je Rate; mehr behält den Rest', () => {
    expect([roundingOnly(62760, 62759, 1), roundingOnly(30668, 30666, 2), roundingOnly(30669, 30666, 2)]).toEqual([true, true, false]);
    expect([roundingOnly(60000, 10000, 1), roundingOnly(62758, 62759, 1)]).toEqual([false, false]);
  });

  it('② Balken: vorhanden · dieses Gehalt (gekappt) · noch offen – Prozente ergeben 100', () => {
    const { sum } = at(142);
    expect(sum.bar).toEqual({ have: 100181, fresh: 62760, open: 62760, pct: [44, 28, 28] });
    for (const [before, deposit] of [[0, 859.81], [142, 859.81], [1200, 859.81], [5000, 859.81], [142, null]] as const) {
      const { bar, needed } = at(before, deposit).sum;
      expect(bar.pct.reduce((a, p) => a + p, 0), `${before}`).toBe(100);
      // the parts: what is there, this salary, the later salaries (monthPlan's rates: at most a cent per rate above the rest)
      const over = bar.have + bar.fresh + bar.open - needed;
      expect(over >= 0 && over <= (at(before, deposit).sum.later?.count ?? 0), `${before}`).toBe(true);
      expect(bar.fresh, `${before}`).toBeLessThanOrEqual(needed - bar.have);
    }
  });

  it('vorhanden ≥ nötig: nur „✓ Bis Februar alles da“', () => {
    const { sum } = at(5000);
    expect(sum.lead).toBe(sum.available - sum.needed);
    expect(sum.bar.pct).toEqual([100, 0, 0]);
    expect(sum.lead).toBe(360281);
    expect(haveSplit(sum, 25)).toEqual({ kind: 'all', horizon: '2027-02' });
    expect(t('plan3.have.allThere', { monat: 'Februar' })).toBe('Bis Februar alles da');
  });
});
