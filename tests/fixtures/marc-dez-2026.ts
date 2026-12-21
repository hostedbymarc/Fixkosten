// pruef-aufraeumen-3: „marc-dez-2026“ – Marcs Dezember 2026, nachgebaut mit erfundenen Positionen. Kein Export.
//   „Neuer Monat beginnt am“ 25. November-Gehalt € 10.884, ausgezahlt 25.11. Plan „Bei Fälligkeit“. Spielgeld € 1.200.
//   Polster € 19.423, Ziel € 20.000. Rücklage: Anker € 142 am 24.11., Dezember-Überweisung € 946,81, bezahlt aus der
//   Rücklage im Dezember: Parqet € 87 und Baurechtszins 1220 € 262 → vorhanden € 739,81.
//   Unregelmäßig: Steuerberater € 840 (Jänner), Entgelt Depot € 35 und Entgelt Konto € 14 (Jän, Apr, Jul, Okt),
//   Öffis € 686 (Februar), Amex € 690 → € 717,80 ab 06.10.2027 und Amex Turbopunkte € 15 (Oktober). Gehälter: Dezember € 5.300 (eingetragen), Jänner € 6.500 (geplant).
//
// ETF Sparplan: „Betrag für Dezember“ → „Nur Dezember“ € 415 (setMonthAmount, scope 'only'). Das ergibt drei
// Historien-Einträge: € 400 ab 2026-01, € 415 ab 2026-12 (changedOn 2026-12-01), € 400 ab 2027-01 (changedOn
// 2027-01-01). Vor #82 zeigte das: Positionen „€ 415“ mit Chip „ab 01.01.2027 · € 400“ (Plan des laufenden Monats,
// nächster Eintrag); Monat „in diesem Monat € 415 statt € 400“ (usualAmount: Nov und Jän gleich € 400); Analyse
// kein Eintrag (planChanges zählt nur Ausgaben, ETF liegt in „Sparen“, Vermögensaufbau).
import { toKontoSettings, type KontoSettings } from '../../src/db/settings';
import type { Account, Dataset, PlanEntry, Position } from '../../src/lib/types';

export const M_ACTIVE = '2026-12';
export const M_START = 25;
export const M_POT = 739.81;
export const M_BALANCE = 1942300;
export const M_GOAL = 2000000;
export const M_SALARY_NOV = 10884;
export const M_SALARY_DEC = 5300;
export const M_SALARY_JAN = 6500;
export const M_SPIELGELD = 1200;

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const at = '2026-01-01T08:00:00.000Z';
let order = 0;

function pos(id: string, name: string, categoryId: string, account: Account, history: PlanEntry[], extra: Partial<Position> = {}): Position {
  return { id, name, categoryId, history, createdAt: at, sortOrder: order++, account, ...extra };
}
const monthly = (amount: number, dueDay: number, validFrom = '2026-01', extra: Partial<PlanEntry> = {}): PlanEntry => ({ validFrom, amount, frequency: 'monthly', dueMonths: ALL, dueDay, ...extra });
const every = (amount: number, frequency: PlanEntry['frequency'], dueMonths: number[], dueDay: number): PlanEntry => ({ validFrom: '2026-01', amount, frequency, dueMonths, dueDay });

export function marcDataset(): Dataset {
  order = 0;
  // Haushalt: „Nur Februar“ € 2.401,67 (sonst € 2.402) – damit der Februar auf den Cent wie am Gerät ist.
  // redesign-2-grafiken: € 76 weniger als vorher (2.478), weil „Cash“ € 400 statt „Bausparen“ € 324 – die Überschüsse
  // bleiben gleich
  const haushalt: PlanEntry[] = [
    monthly(2402, 1),
    monthly(2401.67, 1, '2027-02', { changedOn: '2027-02-01', recordedAt: '2026-12-10T08:00:00.000Z' }),
    monthly(2402, 1, '2027-03', { changedOn: '2027-03-01', recordedAt: '2026-12-10T08:00:00.000Z' }),
  ];
  return {
    categories: [
      { id: 'm-wohnen', name: 'Wohnen', kind: 'expense', color: '#5B5BD6', sortOrder: 0 },
      { id: 'm-immo', name: 'Immobilie', kind: 'expense', color: '#2E2E8A', sortOrder: 1 },
      { id: 'm-ruecklage', name: 'Versicherung & Steuer', kind: 'expense', color: '#52525B', sortOrder: 2 },
      { id: 'm-sparen', name: 'Sparen', kind: 'savings', color: '#27272A', sortOrder: 3 },
      { id: 'm-freizeit', name: 'Freizeit', kind: 'expense', color: '#A1A1AA', sortOrder: 4 },
      { id: 'm-investieren', name: 'Investieren', kind: 'savings', color: '#3F3F46', sortOrder: 5 },
      { id: 'm-abos', name: 'Abos', kind: 'expense', color: '#71717A', sortOrder: 6 },
    ],
    positions: [
      pos('m-haushalt', 'Haushalt', 'm-wohnen', 'girokonto', haushalt),
      pos('m-kredit', 'Kredit 1220', 'm-immo', 'girokonto', [monthly(735, 1)]),
      pos('m-etf', 'ETF Sparplan', 'm-sparen', 'girokonto', [
        monthly(400, 3),
        monthly(415, 3, '2026-12', { changedOn: '2026-12-01', recordedAt: '2026-12-10T08:00:00.000Z' }),
        monthly(400, 3, '2027-01', { changedOn: '2027-01-01', recordedAt: '2026-12-10T08:00:00.000Z' }),
      ]),
      pos('m-cash', 'Cash', 'm-investieren', 'girokonto', [monthly(400, 15)]),
      pos('m-miete', 'Miete 1220 & 1160', 'm-sparen', 'girokonto', [{ validFrom: '2026-12', amount: 1660, frequency: 'once', dueMonths: [12], dueDate: '2026-12-02' }], { fromNet: false }),
      pos('m-boots', 'Chelsea Boots', 'm-freizeit', 'girokonto', [{ validFrom: '2026-12', amount: 600, frequency: 'once', dueMonths: [12], dueDate: '2026-12-01' }]),
      pos('m-weihnacht', 'Weihnachten', 'm-freizeit', 'girokonto', [{ validFrom: '2026-12', amount: 1135, frequency: 'once', dueMonths: [12], dueDate: '2026-12-15' }]),
      pos('m-steuer', 'Steuerberater', 'm-ruecklage', 'fixkostenkonto', [every(840, 'annual', [1], 15)]),
      pos('m-depot', 'Entgelt Depot', 'm-ruecklage', 'fixkostenkonto', [every(35, 'quarterly', [1, 4, 7, 10], 15)]),
      pos('m-konto', 'Entgelt Konto', 'm-ruecklage', 'fixkostenkonto', [every(14, 'quarterly', [1, 4, 7, 10], 20)]),
      pos('m-oeffis', 'Öffis', 'm-ruecklage', 'fixkostenkonto', [every(686, 'annual', [2], 1)]),
      pos('m-parqet', 'Parqet', 'm-ruecklage', 'fixkostenkonto', [every(87, 'annual', [12], 1)]),
      pos('m-baurecht', 'Baurechtszins 1220', 'm-ruecklage', 'fixkostenkonto', [every(262, 'semiannual', [6, 12], 1)]),
      // redesign-2-grafiken: Oktober wie am Gerät – „Amex € 690 → € 717,80, ab 06.10.2027“ und die Turbopunkte
      pos('m-amex', 'Amex', 'm-abos', 'fixkostenkonto', [
        every(690, 'annual', [10], 6),
        { validFrom: '2027-10', amount: 717.8, frequency: 'annual', dueMonths: [10], dueDay: 6, changedOn: '2027-10-06', recordedAt: '2026-12-10T08:00:00.000Z' },
      ]),
      pos('m-turbo', 'Amex Turbopunkte', 'm-abos', 'fixkostenkonto', [every(15, 'annual', [10], 6)]),
    ],
    payments: [
      { id: 'm-boots-pay', positionId: 'm-boots', period: M_ACTIVE, status: 'paid', plannedAmount: 600, actualAmount: 158, paidAt: '2026-12-01T10:00:00.000Z' },
      { id: 'm-parqet-pay', positionId: 'm-parqet', period: M_ACTIVE, status: 'paid', plannedAmount: 87, actualAmount: 87, paidAt: '2026-12-01T10:00:00.000Z' },
      { id: 'm-baurecht-pay', positionId: 'm-baurecht', period: M_ACTIVE, status: 'paid', plannedAmount: 262, actualAmount: 262, paidAt: '2026-12-01T10:00:00.000Z' },
    ],
    oneOffs: [],
    monthClose: [
      { period: '2026-11', netSalary: 6500, updatedAt: '2026-10-25T08:00:00.000Z' },
      { period: M_ACTIVE, netSalary: M_SALARY_NOV, updatedAt: '2026-11-25T08:00:00.000Z' },
      { period: '2027-01', netSalary: M_SALARY_DEC, updatedAt: '2026-12-10T08:00:00.000Z' },
    ],
    reminders: [],
    changeLog: [],
  };
}

export function marcSettings(extra: Partial<KontoSettings> = {}): KontoSettings {
  return toKontoSettings({
    enabled: true,
    setupDone: true,
    hasAccount: true,
    balance: 142,
    anchor: { amount: 142, at: '2026-11-24T08:00:00.000Z' },
    checks: [{ period: M_ACTIVE, deposited: true, amount: 946.81, answeredAt: '2026-11-26T09:00:00.000Z' }],
    roundingOn: false,
    buffer: 0,
    planMode: 'due',
    spielgeld: M_SPIELGELD,
    planSalary: M_SALARY_JAN,
    cushionGoal: M_GOAL,
    cushionBalance: M_BALANCE,
    cushionBalanceDate: '2026-11-30',
    cushionMoves: [
      { id: 'start', date: '2026-10-01', amount: 1900000, source: 'start' },
      { id: 'm-2026-11-split', date: '2026-11-30', amount: 42300, source: 'split' },
    ],
    ...extra,
  });
}
