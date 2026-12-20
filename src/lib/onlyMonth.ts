import { localToday } from './activeMonth';
import { changesSomething, fullMonthName, planChangeLabel, planDescription } from '../components/Chips';
import { planForPeriod, planHistory } from './calc';
import { formatEUR } from './format';
import { t } from './kontoTexts';
import { addPeriods } from './period';
import type { Period, Position } from './types';

/**
 * fix-nur-monat-anzeige: an amount for one month only („Nur {Monat}“ in „Betrag für {Monat}“). setMonthAmount with
 * scope 'only' stores no marker – just two plain history entries (M with X, M+1 back to the amount before). So the
 * pair is recognised by its shape:
 *   – an entry from M with amount X,
 *   – the next entry is from M+1 with amount A,
 *   – the entry before M has amount A as well, with the same rhythm (months and day) as the one from M+1,
 *   – the entry from M has that rhythm too, and X ≠ A.
 * Display only: the data and every calculation stay as they are.
 */
export interface OnlyMonth {
  period: Period;
  /** X: the amount of that one month */
  amount: number;
  /** A: the amount before and after */
  usual: number;
}

const cents = (n: number) => Math.round(n * 100);

export function onlyMonthAt(position: Position, period: Period): OnlyMonth | null {
  const history = planHistory(position);
  const i = history.findIndex((e) => e.validFrom === period);
  if (i <= 0) return null;
  const before = history[i - 1]!;
  const at = history[i]!;
  const back = history[i + 1];
  if (!back || back.validFrom !== addPeriods(period, 1)) return null;
  if (at.frequency === 'once' || before.frequency === 'once' || back.frequency === 'once') return null;
  // before and after: same amount, same rhythm; the month itself: same rhythm, another amount
  if (changesSomething(before, back)) return null;
  if (planDescription(at) !== planDescription(before)) return null;
  if (cents(at.amount) === cents(before.amount)) return null;
  return { period, amount: at.amount, usual: before.amount };
}

/** „Dezember“, „Februar 2028“: the year only outside this and next year (as planChangeLabel). */
function monthWhen(period: Period, today: Date): string {
  const year = Number(period.slice(0, 4));
  const month = fullMonthName(Number(period.slice(5, 7)));
  const thisYear = today.getFullYear();
  return year === thisYear || year === thisYear + 1 ? month : `${month} ${year}`;
}

/**
 * The change part of the line under a position (Monat-Tab, Positionen-Tab, Details):
 *   a) `period` is a „Nur“ month:          „nur im {M}, sonst € {A}“
 *   b) the next deviation is a „Nur“ month: „im {M} € {X}“ (its way back is not shown)
 *   c) a real change:                        „ab {M} € {X}“ as before (R5: changes that change nothing stay hidden)
 *   d) only the next one.
 */
export function changeNote(position: Position, period: Period, today: Date = localToday()): string | null {
  const current = planForPeriod(position, period);
  if (!current || current.frequency === 'once') return null;
  const now = onlyMonthAt(position, period);
  if (now) return t('row.onlyNow', { monat: monthWhen(period, today), betrag: formatEUR(now.usual) });
  let prev = current;
  for (const e of planHistory(position)) {
    if (e.validFrom <= period) continue;
    const only = onlyMonthAt(position, e.validFrom);
    if (only) return t('row.onlyLater', { monat: monthWhen(only.period, today), betrag: formatEUR(only.amount) });
    if (changesSomething(prev, e)) return planChangeLabel(e, today);
    prev = e;
  }
  return null;
}
