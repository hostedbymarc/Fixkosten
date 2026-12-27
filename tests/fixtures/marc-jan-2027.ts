// haken-gruen-plan-klar: „marc-jan-2027“ – der Monat nach marc-dez-2026, nachgebaut mit erfundenen Positionen. Kein
// Export. Heute 27.12.2026, „Neuer Monat beginnt am“ 25., Jänner aktiv, Plan „Gleichmäßig“, Spielgeld € 1.200.
//   Gehälter: Dezember € 5.386 (trägt den Jänner), Jänner € 7.000 (trägt den Februar), danach „Gehalt zum Planen“ € 4.000.
//   Direkt bezahlt: Jänner € 3.157, ab Februar € 3.210,67. Vermögensaufbau € 800.
//   Rücklage: Anker € 142 am 24.11., Dezember zur Seite gelegt € 946,81, bezahlt daraus Parqet € 87 und Baurechtszins
//   1220 € 262 → vorhanden € 739,81. Für den Jänner ist noch nichts bestätigt.
//   Unregelmäßig 2027: Jän 49, Feb 716, Apr 49, Jun 262, Jul 49, Okt 781,80, Dez 349; Jänner 2028: 49.
//   Dezember 2026 ist abgeschlossen: alles bezahlt, Rücklage bestätigt. rueckgaengig-vormonat: seine Beträge wie in
//   marc-dez-2026 (Haushalt 2.402, ETF 415, Chelsea Boots 158, Weihnachten 1.135) → Überschuss € 3.492,19.
import { toKontoSettings, type KontoSettings } from '../../src/db/settings';
import type { Account, Dataset, Payment, PlanEntry, Position } from '../../src/lib/types';

export const J_TODAY = '2026-12-27T10:00:00+01:00';
export const J_ACTIVE = '2027-01';
export const J_PAST = '2026-12';
export const J_START = 25;
export const J_POT = 739.81;
export const J_SALARY_DEC = 5386;
export const J_SALARY_JAN = 7000;
export const J_PLAN_SALARY = 4000;
export const J_SPIELGELD = 1200;

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const at = '2026-01-01T08:00:00.000Z';
let order = 0;

function pos(id: string, name: string, categoryId: string, account: Account, history: PlanEntry[]): Position {
  return { id, name, categoryId, history, createdAt: at, sortOrder: order++, account };
}
const monthly = (amount: number, dueDay: number, validFrom = '2026-01'): PlanEntry => ({ validFrom, amount, frequency: 'monthly', dueMonths: ALL, dueDay });
const every = (amount: number, frequency: PlanEntry['frequency'], dueMonths: number[], dueDay: number, validFrom = '2026-01'): PlanEntry => ({ validFrom, amount, frequency, dueMonths, dueDay });
const once = (amount: number, dueDate: string): PlanEntry => ({ validFrom: J_PAST, amount, frequency: 'once', dueMonths: [12], dueDate });
const paid = (positionId: string, amount: number): Payment => ({ id: `${positionId}-pay`, positionId, period: J_PAST, status: 'paid', plannedAmount: amount, actualAmount: amount, paidAt: '2026-12-01T10:00:00.000Z' });

export function janDataset(): Dataset {
  order = 0;
  return {
    categories: [
      { id: 'j-wohnen', name: 'Wohnen', kind: 'expense', color: '#5B5BD6', sortOrder: 0 },
      { id: 'j-immo', name: 'Immobilie', kind: 'expense', color: '#2E2E8A', sortOrder: 1 },
      { id: 'j-ruecklage', name: 'Versicherung & Steuer', kind: 'expense', color: '#52525B', sortOrder: 2 },
      { id: 'j-sparen', name: 'Sparen', kind: 'savings', color: '#27272A', sortOrder: 3 },
      { id: 'j-abos', name: 'Abos', kind: 'expense', color: '#71717A', sortOrder: 4 },
      { id: 'j-freizeit', name: 'Freizeit', kind: 'expense', color: '#A1A1AA', sortOrder: 5 },
    ],
    positions: [
      pos('j-haushalt', 'Haushalt', 'j-wohnen', 'girokonto', [monthly(2402, 1), monthly(2422, 1, J_ACTIVE), monthly(2475.67, 1, '2027-02')]),
      pos('j-kredit', 'Kredit 1220', 'j-immo', 'girokonto', [monthly(735, 1)]),
      pos('j-etf', 'ETF Sparplan', 'j-sparen', 'girokonto', [monthly(400, 3), monthly(415, 3, J_PAST), monthly(400, 3, J_ACTIVE)]),
      pos('j-cash', 'Cash', 'j-sparen', 'girokonto', [monthly(400, 15)]),
      pos('j-boots', 'Chelsea Boots', 'j-freizeit', 'girokonto', [once(158, '2026-12-01')]),
      pos('j-weihnacht', 'Weihnachten', 'j-freizeit', 'girokonto', [once(1135, '2026-12-15')]),
      pos('j-depot', 'Entgelt Depot', 'j-ruecklage', 'fixkostenkonto', [every(35, 'quarterly', [1, 4, 7, 10], 15)]),
      pos('j-konto', 'Entgelt Konto', 'j-ruecklage', 'fixkostenkonto', [every(14, 'quarterly', [1, 4, 7, 10], 20)]),
      pos('j-oeffis', 'Öffis', 'j-ruecklage', 'fixkostenkonto', [every(686, 'annual', [2], 1)]),
      pos('j-domain', 'Domain', 'j-abos', 'fixkostenkonto', [every(30, 'annual', [2], 10)]),
      pos('j-parqet', 'Parqet', 'j-ruecklage', 'fixkostenkonto', [every(87, 'annual', [12], 1)]),
      pos('j-baurecht', 'Baurechtszins 1220', 'j-ruecklage', 'fixkostenkonto', [every(262, 'semiannual', [6, 12], 1)]),
      pos('j-amex', 'Amex', 'j-abos', 'fixkostenkonto', [every(717.8, 'annual', [10], 6)]),
      pos('j-turbo', 'Amex Turbopunkte', 'j-abos', 'fixkostenkonto', [every(15, 'annual', [10], 6)]),
    ],
    payments: [paid('j-haushalt', 2402), paid('j-kredit', 735), paid('j-etf', 415), paid('j-boots', 158), paid('j-weihnacht', 1135), paid('j-cash', 400), paid('j-parqet', 87), paid('j-baurecht', 262)],
    oneOffs: [],
    monthClose: [
      { period: J_PAST, netSalary: 10884, updatedAt: '2026-11-25T08:00:00.000Z' },
      { period: J_ACTIVE, netSalary: J_SALARY_DEC, updatedAt: '2026-12-25T08:00:00.000Z' },
      { period: '2027-02', netSalary: J_SALARY_JAN, updatedAt: '2026-12-25T08:00:00.000Z' },
    ],
    reminders: [],
    changeLog: [],
  };
}

export function janSettings(extra: Partial<KontoSettings> = {}): KontoSettings {
  return toKontoSettings({
    enabled: true,
    setupDone: true,
    hasAccount: false,
    balance: 142,
    anchor: { amount: 142, at: '2026-11-24T08:00:00.000Z' },
    checks: [{ period: J_PAST, deposited: true, amount: 946.81, answeredAt: '2026-11-26T09:00:00.000Z' }],
    roundingOn: false,
    buffer: 0,
    planMode: 'even',
    spielgeld: J_SPIELGELD,
    planSalary: J_PLAN_SALARY,
    cushionGoal: 2000000,
    cushionBalance: 1942300,
    cushionBalanceDate: '2026-11-30',
    cushionMoves: [{ id: 'start', date: '2026-10-01', amount: 1942300, source: 'start' }],
    ...extra,
  });
}
