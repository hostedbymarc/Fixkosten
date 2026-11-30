// sparquote: the savings rate of a month, under „Summe = dein Gehalt“ in the month card.
//
//   q1  Vermögensaufbau from the net salary (③ of monthCard) ÷ Netto
//   q2  (③ + the Polster moves „Vom Gehalt“ dated in the period of the month (in − out) + „investiert“ of the month) ÷ Netto
//
// One decimal, rounded half up. No net salary (or 0): no line. q2 is shown only when it is above q1.
// A move belongs to the period of its date (activeMonth: start 25 → 25.10.–24.11. is November).
// Pure functions in integer cents; nothing here changes the Überschuss, the Polster or the plan.
import { activeMonth, type MonthStart } from './activeMonth';
import type { MonthCard } from './monthCard';
import type { CushionMove, CushionMoveSource } from '../db/settings';
import type { Period } from './types';

const cents = (v: number) => Math.round(v * 100);

/** „Vom Gehalt“ of a move: as stored, else from its source – a split and an own „+ Einzahlen“ yes, the rest no. */
export function fromSalaryOf(m: Pick<CushionMove, 'source' | 'amount' | 'fromSalary'>): boolean {
  if (typeof m.fromSalary === 'boolean') return m.fromSalary;
  return defaultFromSalary(m.source, m.amount);
}

export function defaultFromSalary(source: CushionMoveSource, amount: number): boolean {
  return source === 'split' || (source === 'manual' && amount > 0);
}

/** The period a move's day (YYYY-MM-DD) belongs to. */
export function periodOfDay(day: string, start: MonthStart): Period {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return activeMonth(new Date(y, m - 1, d), start);
}

/** a/b in tenths of a percent, rounded half up (exact, in integers): 800/10000 → 80 (8,0 %). */
export function permille(part: number, whole: number): number {
  const n = part * 1000;
  return n >= 0 ? Math.floor((2 * n + whole) / (2 * whole)) : -Math.floor((-2 * n + whole) / (2 * whole));
}

export interface Sparquote {
  /** tenths of a percent: Vermögensaufbau ÷ Netto */
  q1: number;
  /** tenths of a percent, with the Polster and „investiert“; null when not above q1 */
  q2: number | null;
  /** cents: Vermögensaufbau, Polster (net of „Vom Gehalt“), investiert, Netto */
  wealth: number;
  cushion: number;
  invested: number;
  net: number;
}

export function sparquote(
  card: Pick<MonthCard, 'period' | 'salary' | 'wealth'>,
  moves: CushionMove[],
  invested: Partial<Record<Period, number>>,
  start: MonthStart,
): Sparquote | null {
  const net = card.salary.value === null ? 0 : cents(card.salary.value);
  if (net <= 0) return null;
  const wealth = cents(card.wealth.total);
  const cushion = moves.filter((m) => fromSalaryOf(m) && periodOfDay(m.date, start) === card.period).reduce((a, m) => a + m.amount, 0);
  const inv = invested[card.period] ?? 0;
  const q1 = permille(wealth, net);
  const q2 = permille(wealth + cushion + inv, net);
  return { q1, q2: q2 > q1 ? q2 : null, wealth, cushion, invested: inv, net };
}

/** 80 → „8,0“ */
export const quoteText = (tenths: number): string => (tenths / 10).toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
