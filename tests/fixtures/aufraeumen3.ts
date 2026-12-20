// aufraeumen-3: the December of the device, rebuilt with invented data on top of texte-naechster-monat (the plan:
// € 739,81 there, € 149,19 vom Dezember-Gehalt, € 686 vom Jänner-Gehalt, nötig € 1.575). The rows of Board 19 are on
// the Girokonto, so the plan stays as it is:
//   Chelsea Boots      one-time 1.12., planned € 600, paid € 158   → „einmalig am 1.12., statt € 600 geplant“
//   Miete 1220 & 1160  one-time 2.12., € 1.660, Vermögensaufbau not from the salary → „einmalig am 2.12., nicht vom Gehalt“
//   Baurechtszins 1220 half-yearly June and December, € 262           → „halbjährlich, Juni und Dezember“
//   Kredit 1220        monthly € 735                                   → no line
//   ETF Sparplan       monthly € 400, a change „ab Jänner € 400“ (same amount and rhythm) → hidden (R5), no line
// Polster: Stand € 13.423, Ziel € 14.000 → „€ 577 bis zum Ziel“; two moves (one from the salary).
import type { CushionMove, KontoSettings } from '../../src/db/settings';
import type { Dataset, Position } from '../../src/lib/types';
import { naechsterDataset, naechsterSettings, N_ACTIVE, N_START } from './naechster-monat';

export const A3_ACTIVE = N_ACTIVE;
export const A3_START = N_START;
export const A3_BALANCE = 1342300;
export const A3_GOAL = 1400000;

const at = '2026-01-01T08:00:00.000Z';
const giro = (p: Omit<Position, 'createdAt' | 'account'>): Position => ({ ...p, createdAt: at, account: 'girokonto' });

export function a3Dataset(): Dataset {
  const ds = naechsterDataset();
  ds.positions.push(
    giro({ id: 'a-boots', name: 'Chelsea Boots', categoryId: 'g-freizeit', sortOrder: 90, history: [{ validFrom: '2026-12', amount: 600, frequency: 'once', dueMonths: [12], dueDate: '2026-12-01' }] }),
    giro({ id: 'a-miete', name: 'Miete 1220 & 1160', categoryId: 'g-sparen', sortOrder: 91, fromNet: false, history: [{ validFrom: '2026-12', amount: 1660, frequency: 'once', dueMonths: [12], dueDate: '2026-12-02' }] }),
    giro({ id: 'a-baurecht', name: 'Baurechtszins 1220', categoryId: 'g-immo', sortOrder: 92, history: [{ validFrom: '2026-01', amount: 262, frequency: 'semiannual', dueMonths: [6, 12] }] }),
    giro({ id: 'a-kredit', name: 'Kredit 1220', categoryId: 'g-immo', sortOrder: 93, history: [{ validFrom: '2026-01', amount: 735, frequency: 'monthly', dueMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }] }),
    giro({
      id: 'a-etf',
      name: 'ETF Sparplan',
      categoryId: 'g-sparen',
      sortOrder: 94,
      history: [
        { validFrom: '2026-01', amount: 400, frequency: 'monthly', dueMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
        { validFrom: '2027-01', amount: 400, frequency: 'monthly', dueMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
      ],
    }),
  );
  // the December salary higher by the Girokonto rows above (+ € 2.500): the Überschuss stays positive (Überschuss-Sheet)
  ds.monthClose = ds.monthClose.map((m) => (m.period === A3_ACTIVE ? { ...m, netSalary: (m.netSalary ?? 0) + 2500 } : m));
  ds.payments.push({ id: 'a-boots-pay', positionId: 'a-boots', period: A3_ACTIVE, status: 'paid', plannedAmount: 600, actualAmount: 158, paidAt: '2026-12-01T10:00:00.000Z' });
  return ds;
}

const moves: CushionMove[] = [
  { id: 'start', date: '2026-10-01', amount: 1300000, source: 'start' },
  { id: 'm-2026-11-split', date: '2026-11-30', amount: 42300, source: 'split' },
];

export function a3Settings(extra: Partial<KontoSettings> = {}): KontoSettings {
  return naechsterSettings('due', {
    cushionGoal: A3_GOAL,
    cushionBalance: A3_BALANCE,
    cushionBalanceDate: '2026-11-30',
    cushionMoves: moves,
    ...extra,
  });
}
