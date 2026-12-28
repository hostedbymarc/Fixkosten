// Domain model. Amounts are euros as plain numbers (e.g. 262.02);
// calc.ts sums them in integer cents to avoid floating point drift.

export type Period = string; // 'YYYY-MM'

/** 'once': a single payment on `dueDate` – never spread, never part of the fixed costs */
export type Frequency = 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'once';
export type Kind = 'expense' | 'savings';

/**
 * What a position is paid from. 'fixkostenkonto' = the Rücklage that the monthly amount fills
 * (src/lib/fixkostenkonto.ts), 'girokonto' = straight from the salary, 'spielgeld' = from the Spielgeld
 * (ruecklage-spielgeld; additive, no schema change).
 * Missing (data before schema v5): Vermögensaufbau categories → 'girokonto', else 'fixkostenkonto'.
 */
export type Account = 'fixkostenkonto' | 'girokonto' | 'spielgeld';
export const ACCOUNTS: readonly Account[] = ['fixkostenkonto', 'girokonto', 'spielgeld'];

/**
 * rücklage-quelle-und-ring (schema v6, optional): what ONE month of a position was paid from – „Rücklage“
 * (the Fixkostenkonto) or „Direkt“ (the salary). Missing = the position's own setting (Account).
 */
export type PaidFrom = 'reserve' | 'direct';

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  color: string;
  sortOrder: number;
}

/** One version of a position's payment plan, valid from `validFrom` until the next entry. */
export interface PlanEntry {
  validFrom: Period;
  amount: number;
  frequency: Frequency;
  dueMonths: number[]; // 1–12; for monthly all twelve
  dueDay?: number; // 1–31, 31 = last day of the month
  /** 'once' only: 'YYYY-MM-DD'; validFrom, dueMonths and dueDay follow from it */
  dueDate?: string;
  /** dated change ('YYYY-MM-DD'); validFrom is its month. Empty for the first entry. */
  changedOn?: string;
  /** optional reason of a change, e.g. 'Indexanpassung' */
  reason?: string;
  /**
   * When a dated change was entered (ISO). Ticks set before that moment were
   * made against the old plan and show the new plan; later ticks keep their snapshot.
   */
  recordedAt?: string;
}

/** Closed gap between an archive and a restore (inclusive months). */
export interface Pause {
  from: Period;
  to: Period;
}

export interface Position {
  id: string;
  name: string;
  categoryId: string;
  note?: string;
  history: PlanEntry[];
  createdAt: string;
  /** archived from this month on (exclusive of earlier months) */
  archivedAt?: string;
  pauses?: Pause[];
  sortOrder: number;
  /**
   * One-time payment in a Vermögensaufbau category only: false = the money does not come
   * from the net salary (e.g. a rental income). It still counts as Vermögensaufbau, but not
   * against „Frei verfügbar“ or the Sparquote. Missing = true (old data, every other position).
   */
  fromNet?: boolean;
  /** schema v5, optional: paying account (see Account); missing = default by category kind */
  account?: Account;
  /** monat-verdichtet, optional (no index, no schema step): how a big payment is paid in „Eigener Plan“; missing = when due */
  saving?: SavingSetting;
  /**
   * schema v6, optional: „Bezahlt aus“ of single months, also before the month is ticked (the tick copies it onto
   * the Payment). Missing month = the position's own setting.
   */
  paidFromIn?: Partial<Record<Period, PaidFrom>>;
  /**
   * schema v7, optional: „Geht in den Polster“ (Vermögensaufbau only) – a tick adds the amount paid to the Polster.
   * Missing = off.
   */
  toCushion?: boolean;
}

/**
 * „im {Monat} zahlen“ (due), „vorher ansparen“ (spread, in equal rates from startMonth up to the month it is due)
 * or „vom {Monat}-Gehalt“ (once, komplett-ansparen: from the salary of salaryMonth – all of it, or `amount`
 * and the rest when it is due) or „Aufteilen: vom {Monat}- bis {Monat}-Gehalt“ (range, plan-optionen: equal
 * rates from the salary of fromSalaryMonth to the one of toSalaryMonth, the cent rest on the first rate)
 */
export interface SavingSetting {
  mode: 'due' | 'spread' | 'once' | 'range';
  /** spread: first month of the rates; missing = the next salary */
  startMonth?: Period;
  /** once: the period whose salary carries it */
  salaryMonth?: Period;
  /** once: a part only, in integer cents („Teilbetrag“); missing = all of it („Komplett“) */
  amount?: number;
  /** range: the first salary that carries a rate */
  fromSalaryMonth?: Period;
  /** range: the last salary that carries a rate (at the latest the month it is due) */
  toSalaryMonth?: Period;
}

export type PaymentStatus = 'paid' | 'skipped';

export interface Payment {
  id: string;
  positionId: string;
  period: Period;
  status: PaymentStatus;
  /** plan snapshot at the time of ticking; ticked months never change afterwards */
  plannedAmount: number;
  actualAmount: number;
  paidAt: string;
  note?: string;
  /** schema v6, optional: „Bezahlt aus“ of this month; missing = the position's own setting */
  paidFrom?: PaidFrom;
}

export interface OneOff {
  id: string;
  positionId?: string;
  period: Period;
  amount: number; // negative = credit
  label: string;
  /** set when ticked off */
  paidAt?: string;
  /** schema v6, optional: „Bezahlt aus“; missing = as the month of its position */
  paidFrom?: PaidFrom;
}

/** Per-month close: salary varies, so it is captured per period. */
export interface MonthClose {
  period: Period; // primary key
  netSalary?: number;
  /** actually free money at month end (entered by the user) */
  freeActual?: number;
  note?: string;
  updatedAt: string;
}

export type ChangeType = 'created' | 'amount' | 'corrected' | 'archived' | 'restored' | 'edited';

export interface ChangeLog {
  id: string;
  at: string;
  positionId: string;
  type: ChangeType;
  /** 'amount': month the new plan applies from */
  validFrom?: Period;
  from?: unknown;
  to?: unknown;
}

export interface Reminder {
  id: string;
  month: number; // 1–12
  text: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

/** Read-only snapshot of everything calc.ts needs. */
export interface Dataset {
  categories: Category[];
  positions: Position[];
  payments: Payment[];
  oneOffs: OneOff[];
  monthClose: MonthClose[];
  reminders: Reminder[];
  changeLog: ChangeLog[];
}
