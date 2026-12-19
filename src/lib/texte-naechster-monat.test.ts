// texte-naechster-monat: 1 Zeilen der Karte „Nächster großer Monat“ (a–c), 2 „Wegen {M}. Danach ca. € X.“ (d–f).
// Nur erfundene Testdaten.
import { describe, expect, it } from 'vitest';
import { toKontoSettings, type PlanMode } from '../db/settings';
import { quelleDataset, quelleSettings, Q_ACTIVE } from '../../tests/fixtures/quelle';
import { goldenDataset, goldenSettings, P2 } from '../../tests/fixtures/golden-month';
import { bigMonthRows } from './bigMonthRows';
import { t } from './kontoTexts';
import { transferOf } from './monthCard';
import { bigMonthFrom, monthPlan } from './monthPlan';
import { monthName } from './period';
import { reserveSummary, setReason } from './reserveSummary';
import type { Dataset, Position } from './types';

const START = 25;
let order = 0;
const annual = (name: string, amount: number, month: number, day = 10): Position => ({
  id: `t-${order}`,
  name,
  categoryId: 'c',
  history: [{ validFrom: '2026-01', amount, frequency: 'annual', dueMonths: [month], dueDay: day }],
  createdAt: '2026-01-01T08:00:00.000Z',
  sortOrder: order++,
  account: 'fixkostenkonto',
});
const dataset = (positions: Position[]): Dataset => ({
  categories: [{ id: 'c', name: 'Rücklage', kind: 'expense', color: '#000000', sortOrder: 0 }],
  positions,
  payments: [],
  oneOffs: [],
  monthClose: [{ period: '2026-12', netSalary: 3000, updatedAt: '2026-11-25T08:00:00.000Z' }],
  reminders: [],
  changeLog: [],
});
/** € 500 da, das Dezember-Gehalt ist das nächste (die Überweisung der laufenden Periode ist schon da) */
const settings = (mode: PlanMode) =>
  toKontoSettings({
    enabled: true,
    setupDone: true,
    hasAccount: true,
    balance: 0,
    anchor: { amount: 500, at: '2026-12-01T08:00:00.000Z' },
    roundingOn: false,
    buffer: 0,
    planMode: mode,
    spielgeld: null,
    checks: [{ period: '2026-12', deposited: true, answeredAt: '2026-11-25T08:00:00.000Z', amount: 0 }],
  });

describe('1: Karte „Nächster großer Monat“ – die Zeilen ergeben die Summe', () => {
  const rows = (amounts: number[]) => {
    order = 0;
    return bigMonthRows(dataset(amounts.map((a, i) => annual(`Zahlung ${i + 1}`, a, 1))), '2027-01', START);
  };

  it('a) 3 Zahlungen 700 / 40 / 10 → 3 Zeilen, Summe 750,00', () => {
    const r = rows([40, 700, 10]);
    expect(r.lines.map((l) => l.amount)).toEqual([70000, 4000, 1000]);
    expect(r.more).toBeNull();
    expect(r.total).toBe(75000);
  });

  it('b) 5 Zahlungen 500 / 300 / 100 / 20 / 5 → 3 Zeilen und „+ 2 weitere“ 25,00, Summe 925,00', () => {
    const r = rows([20, 500, 5, 300, 100]);
    expect(r.lines.map((l) => l.amount)).toEqual([50000, 30000, 10000]);
    expect(r.more).toEqual({ n: 2, amount: 2500 });
    expect(t('big.more', { n: r.more!.n })).toBe('+ 2 weitere');
    expect(r.total).toBe(92500);
  });

  it('c) 1 Zahlung → 1 Zeile, Summe gleich Betrag', () => {
    const r = rows([123.45]);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.amount).toBe(12345);
    expect(r.total).toBe(12345);
  });

  it('4 Zahlungen → alle 4 Zeilen, keine „weitere“', () => {
    const r = rows([1, 2, 3, 4]);
    expect(r.lines).toHaveLength(4);
    expect(r.more).toBeNull();
  });

  it('Jänner wie auf dem Gerät (erfunden): 840 / 35 / 14 → 3 Zeilen, Summe 889,00', () => {
    const r = rows([840, 35, 14]);
    expect(r.lines.map((l) => l.amount)).toEqual([84000, 3500, 1400]);
    expect(r.total).toBe(88900);
  });

  it('Summe der Zeilen = Summe oben (monthPlan), in Cent – golden und quelle, beide Modi', () => {
    const cases = [
      { ds: goldenDataset(), s: goldenSettings(), active: P2 },
      { ds: quelleDataset('even'), s: quelleSettings('even'), active: Q_ACTIVE },
      { ds: quelleDataset('due'), s: quelleSettings('due'), active: Q_ACTIVE },
    ];
    let seen = 0;
    for (const { ds, s, active } of cases) {
      const plan = monthPlan(ds, active, s, START);
      for (const m of plan.months) {
        const big = bigMonthFrom(plan, m.period);
        if (!big) continue;
        const r = bigMonthRows(ds, big.period, START);
        const shown = r.lines.reduce((a, l) => a + l.amount, 0) + (r.more?.amount ?? 0);
        expect(shown, `${big.period}`).toBe(Math.round(big.total * 100));
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('2: „Wegen {M}. Danach ca. € X.“', () => {
  const run = (mode: PlanMode, feb: boolean) => {
    order = 0;
    const ds = dataset([annual('Steuer', 800, 1), annual('Gebühr', 50, 1, 12), ...(feb ? [annual('Öffis', 600, 2)] : [])]);
    const s = settings(mode);
    const plan = monthPlan(ds, '2026-12', s, START);
    const sum = reserveSummary({ ds, plan, settings: s, start: START });
    return { ds, plan, sum, reason: setReason(ds, plan, sum, START) };
  };
  const line = (r: { because: string; after: number | null }) =>
    [t('plan3.set.because', { monat: monthName(r.because) }), r.after !== null ? t('plan3.set.after', { betrag: `€ ${r.after / 100}` }) : null].filter(Boolean).join(' ');

  it('d) Bei Fälligkeit: 350,00 vom Dezember-Gehalt → „Wegen Jänner. Danach ca. € 600.“', () => {
    const { sum, reason } = run('due', true);
    expect(sum.salaryPeriod).toBe('2027-01');
    expect(sum.toSet).toBe(35000);
    // vorher: H = laufender Monat + 2 → Februar, „Danach“ = ① des März-Gehalts (€ 0)
    expect(sum.horizon).toBe('2027-02');
    expect(reason).toEqual({ because: '2027-01', after: 60000 });
    expect(line(reason)).toBe('Wegen Jänner. Danach ca. € 600.');
  });

  it('e) ohne Februar und ohne weitere Zahlung → „Wegen Jänner.“ ohne „Danach …“', () => {
    const { sum, reason } = run('due', false);
    expect(sum.toSet).toBe(35000);
    expect(reason).toEqual({ because: '2027-01', after: null });
    expect(line(reason)).toBe('Wegen Jänner.');
  });

  it('f) Gleichmäßig mit den Daten aus d: M = spätester Monat in „Wofür?“, X = nächste Rate aus monthPlan', () => {
    const { ds, plan, sum, reason } = run('even', true);
    expect(sum.toSet).toBe(82916);
    expect(sum.rows.map((r) => r.period)).toEqual(['2027-01', '2027-01', '2027-02']);
    expect(transferOf(ds, '2027-02', plan, START)).toBe(120.84);
    expect(reason).toEqual({ because: '2027-02', after: 12100 });
    expect(line(reason)).toBe('Wegen Februar. Danach ca. € 121.');
  });

  it('X kaufmännisch gerundet: ,50 auf, ,49 ab', () => {
    const { ds, plan, sum } = run('due', true);
    const at = (euros: number) => setReason(ds, { ...plan, months: plan.months.map((m) => (m.period === '2027-02' ? { ...m, transfer: euros } : m)) }, sum, START).after;
    expect(at(600.5)).toBe(60100);
    expect(at(600.49)).toBe(60000);
  });

  it('X = 0, aber danach noch eine Zahlung im Plan → „Danach ca. € 0.“ bleibt', () => {
    order = 0;
    const ds = dataset([annual('Steuer', 800, 1), annual('Gebühr', 50, 1, 12), annual('Versicherung', 300, 4)]);
    const s = settings('due');
    const plan = monthPlan(ds, '2026-12', s, START);
    const sum = reserveSummary({ ds, plan, settings: s, start: START });
    expect(transferOf(ds, '2027-02', plan, START)).toBe(0);
    expect(setReason(ds, plan, sum, START)).toEqual({ because: '2027-01', after: 0 });
  });
});

describe('Der Fall vom Gerät (nachgebaut, erfunden): tests/fixtures/naechster-monat.ts', () => {
  it('Karte Jänner 840 · 35 · 14 = 889; ① 149,19 „Wegen Jänner. Danach ca. € 686.“', async () => {
    const { naechsterDataset, naechsterSettings, N_ACTIVE, N_START } = await import('../../tests/fixtures/naechster-monat');
    const ds = naechsterDataset();
    const s = naechsterSettings('due');
    const plan = monthPlan(ds, N_ACTIVE, s, N_START);
    const big = bigMonthFrom(plan, N_ACTIVE)!;
    expect(big.period).toBe('2027-01');
    // vorher: nur die zwei größten (monthPlan bleibt unverändert)
    expect(big.top.map((p) => p.name)).toEqual(['Steuerberater', 'Entgelt Depot']);
    const r = bigMonthRows(ds, big.period, N_START);
    expect(r.lines.map((l) => [l.name, l.amount])).toEqual([['Steuerberater', 84000], ['Entgelt Depot', 3500], ['Entgelt Konto', 1400]]);
    expect(r.total).toBe(Math.round(big.total * 100));
    expect(r.total).toBe(88900);
    const sum = reserveSummary({ ds, plan, settings: s, start: N_START });
    expect(sum.toSet).toBe(14919);
    // vorher: H = Februar (laufender Monat + 2), „Danach“ = ① des März-Gehalts → „Wegen Februar. Danach ca. € 0.“
    expect(sum.horizon).toBe('2027-02');
    expect(sum.rows.every((x) => x.period === '2027-01')).toBe(true);
    expect(setReason(ds, plan, sum, N_START)).toEqual({ because: '2027-01', after: 68600 });
  });
});
