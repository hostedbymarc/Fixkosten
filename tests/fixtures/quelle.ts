// rücklage-quelle-und-ring: the December case of plan-horizont (invented data, „Neuer Monat beginnt am“ 25, today
// in the December period). Pot before the December transfer € 142, transfer € 859,81 → € 1.001,81. Baurechtszins
// € 262 (Rücklage, due 1 December), Depot € 35 and Kontoführung € 14 (January), Steuerberater € 1.260 and Öffis € 686
// (February): needed until February € 2.257,00. Every monthly golden position is „Direkt“.
import { goldenDataset, goldenSettings } from './golden-month';
import type { KontoSettings } from '../../src/db/settings';
import type { PlanMode } from '../../src/db/settings';
import type { Dataset, Position } from '../../src/lib/types';

export const Q_ACTIVE = '2026-12';
export const Q_START = 25;
/** December salaries: „Übrig“ of December € 4.248,51 in „Gleichmäßig“ (even) and in „Im Monat zahlen“ (due) */
export const Q_SALARY = { even: 7711.85, due: 7631.51 } as const;
/** the January salary of the case „Vorziehen“ („Im Monat zahlen“): „Übrig“ of January afterwards € −1.136,67 */
export const Q_SALARY_JAN = 1881.33;

const yearly = (id: string, name: string, amount: number, frequency: 'annual' | 'quarterly', dueMonths: number[], dueDay: number): Position => ({
  id,
  name,
  categoryId: 'g-ruecklage',
  history: [{ validFrom: '2026-01', amount, frequency, dueMonths, dueDay }],
  createdAt: '2026-01-01T08:00:00.000Z',
  sortOrder: 80,
  account: 'fixkostenkonto',
});

export function quelleDataset(mode: 'even' | 'due' = 'even'): Dataset {
  const ds = goldenDataset();
  ds.positions = ds.positions
    .filter((p) => !['g-kfz', 'g-steuer'].includes(p.id))
    .concat(
      yearly('h-baurecht', 'Baurechtszins', 262, 'annual', [12], 1),
      yearly('h-depot', 'Entgelt Depot', 35, 'quarterly', [1, 4, 7, 10], 15),
      yearly('h-konto', 'Kontoführung', 14, 'quarterly', [1, 4, 7, 10], 20),
      yearly('h-steuer', 'Steuerberater', 1260, 'annual', [2], 15),
      yearly('h-oeffis', 'Öffis', 686, 'annual', [2], 1),
      {
        id: 'q-garage',
        name: 'Garage',
        categoryId: 'g-wohnen',
        history: [{ validFrom: '2026-01', amount: 50, frequency: 'monthly', dueMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], dueDay: 3 }],
        createdAt: '2026-01-01T08:00:00.000Z',
        sortOrder: 90,
        account: 'girokonto',
      },
    );
  ds.monthClose = ds.monthClose.map((m) => (m.period === Q_ACTIVE ? { ...m, netSalary: Q_SALARY[mode] } : m));
  if (mode === 'due') ds.monthClose.push({ period: '2027-01', netSalary: Q_SALARY_JAN, updatedAt: '2026-11-25T08:00:00.000Z' });
  return ds;
}

export function quelleSettings(mode: PlanMode = 'even', before = 142, deposit: number | null = 859.81, extra: Partial<KontoSettings> = {}): KontoSettings {
  return goldenSettings({
    planMode: mode,
    balance: before,
    anchor: { amount: before, at: '2026-11-26T08:00:00.000Z' },
    checks: deposit === null ? [] : [{ period: Q_ACTIVE, deposited: true, amount: deposit, answeredAt: '2026-11-26T09:00:00.000Z' }],
    ...extra,
  });
}
