// texte-naechster-monat, 1: the lines of „Nächster großer Monat“. Every bill of its month (the same list as its
// sum, monthPlan's `bills`), largest first. Up to 4 bills: all of them. From 5 on: the 3 largest and
// „+ {n} weitere“ with the rest. The lines always add up to the sum, in cents. monthPlan itself is untouched.
import type { MonthStart } from './activeMonth';
import { billsOf } from './monthPlan';
import type { Dataset, Period } from './types';

export interface BigMonthLine {
  key: string;
  name: string;
  /** cents */
  amount: number;
}

export interface BigMonthRows {
  lines: BigMonthLine[];
  /** from 5 bills: the bills not listed and their sum (cents) */
  more: { n: number; amount: number } | null;
  /** cents: Σ lines + more */
  total: number;
}

export const BIG_ROWS_ALL = 4;
export const BIG_ROWS_TOP = 3;

export function bigMonthRows(ds: Dataset, period: Period, start: MonthStart): BigMonthRows {
  const bills = billsOf(ds, period, start)
    .map((b) => ({ key: b.key, name: b.name, amount: b.amount, order: b.sortOrder }))
    .sort((a, b) => b.amount - a.amount || a.order - b.order);
  const total = bills.reduce((a, b) => a + b.amount, 0);
  const strip = ({ key, name, amount }: (typeof bills)[number]): BigMonthLine => ({ key, name, amount });
  if (bills.length <= BIG_ROWS_ALL) return { lines: bills.map(strip), more: null, total };
  const rest = bills.slice(BIG_ROWS_TOP);
  return { lines: bills.slice(0, BIG_ROWS_TOP).map(strip), more: { n: rest.length, amount: rest.reduce((a, b) => a + b.amount, 0) }, total };
}
