// rücklage-quelle-und-ring, Punkt 4: the ring's middle with Vermögensaufbau (invented data, „Neuer Monat beginnt am“ 1).
//   December (active): 16 monthly bills € 3.185,67 + Versicherung € 1.200 + Baurechtszins € 293,33 (December only) and
//   ETF € 500 + Bausparen € 300 (Vermögensaufbau from the net). Paid: 13 bills € 2.899,00, ETF (€ 515 debited) and
//   Bausparen – € 3.714,00 of 20; open: Strom, Fitness, Handy, Versicherung, Baurechtszins – € 1.780,00.
//   January (salary planned, not entered): the 16 bills € 3.185,67 + Vermögensaufbau € 800 – 18, none paid.
import type { Dataset, Position } from '../../src/lib/types';

export const R_ACTIVE = '2026-12';
export const R_NEXT = '2027-01';

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let order = 0;
const pos = (id: string, name: string, categoryId: string, amount: number, account: Position['account'], dueMonths = ALL): Position => ({
  id,
  name,
  categoryId,
  history: [{ validFrom: '2026-01', amount, frequency: dueMonths.length === 12 ? 'monthly' : 'annual', dueMonths, dueDay: 3 }],
  createdAt: '2026-01-01T08:00:00.000Z',
  sortOrder: order++,
  account,
});

const PAID: [string, string, number, Position['account']][] = [
  ['r-miete', 'Miete', 1100, 'girokonto'],
  ['r-kredit', 'Kredit', 650, 'girokonto'],
  ['r-essen', 'Lebensmittel', 400, 'girokonto'],
  ['r-betrieb', 'Betriebskosten', 180, 'fixkostenkonto'],
  ['r-internet', 'Internet', 40, 'girokonto'],
  ['r-haft', 'Haftpflicht', 12, 'fixkostenkonto'],
  ['r-stream', 'Streaming', 13, 'girokonto'],
  ['r-musik', 'Musik', 11, 'girokonto'],
  ['r-cloud', 'Cloud', 3, 'girokonto'],
  ['r-zeitung', 'Zeitung', 15, 'girokonto'],
  ['r-software', 'Software', 9, 'girokonto'],
  ['r-kita', 'Kita', 400, 'girokonto'],
  ['r-parken', 'Parken', 66, 'girokonto'],
];
const OPEN: [string, string, number, Position['account']][] = [
  ['r-strom', 'Strom', 85, 'girokonto'],
  ['r-fitness', 'Fitness', 31.67, 'girokonto'],
  ['r-handy', 'Handy', 170, 'girokonto'],
];

export function ringDataset(): Dataset {
  order = 0;
  const positions = [
    ...PAID.map(([id, n, a, acc]) => pos(id, n, 'r-fix', a, acc)),
    ...OPEN.map(([id, n, a, acc]) => pos(id, n, 'r-fix', a, acc)),
    pos('r-vers', 'Versicherung', 'r-fix', 1200, 'fixkostenkonto', [12]),
    pos('r-baurecht', 'Baurechtszins', 'r-fix', 293.33, 'fixkostenkonto', [12]),
    pos('r-etf', 'ETF-Sparplan', 'r-va', 500, 'girokonto'),
    pos('r-bauspar', 'Bausparen', 'r-va', 300, 'girokonto'),
  ];
  const tick = (positionId: string, planned: number, actual = planned) => ({
    id: `pay-${positionId}`,
    positionId,
    period: R_ACTIVE,
    status: 'paid' as const,
    plannedAmount: planned,
    actualAmount: actual,
    paidAt: '2026-12-03T09:00:00.000Z',
  });
  return {
    categories: [
      { id: 'r-fix', name: 'Fixkosten', kind: 'expense', color: '#5B5BD6', sortOrder: 0 },
      { id: 'r-va', name: 'Sparen', kind: 'savings', color: '#27272A', sortOrder: 1 },
    ],
    positions,
    payments: [...PAID.map(([id, , a]) => tick(id, a)), tick('r-etf', 500, 515), tick('r-bauspar', 300)],
    oneOffs: [],
    monthClose: [{ period: R_ACTIVE, netSalary: 6000, updatedAt: '2026-12-01T08:00:00.000Z' }],
    reminders: [],
    changeLog: [],
  };
}
