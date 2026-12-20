import { localToday } from './activeMonth';
import { scheduleLabel } from '../components/Chips';
import type { DueItem } from './calc';
import { formatEUR } from './format';
import { t } from './kontoTexts';
import { monthDeviation } from './monthCard';
import { changeNote, onlyMonthAt } from './onlyMonth';

/**
 * aufraeumen-3, Board 19: the one line under a position row in the month tab (13 px, muted). Its parts, joined
 * with „, “ in this order:
 *   a) „einmalig am {T.M.}“ for a one-time payment
 *   b) the rhythm (R2), only for payments that are not monthly
 *   c) „statt € {geplant} geplant“ when this month's amount differs from the plan
 *   d) „ab {Monat} € {neu}“ when a real change is planned (R5); „nur im {M}, sonst € {A}“ / „im {M} € {X}“ for
 *      an amount of one month only (src/lib/onlyMonth.ts)
 *   e) „nicht vom Gehalt“ when excluded
 *   f) „nicht eingeplant“ when so marked
 * then what the row said before in its own line: „entfallen“, „Bezahlt aus“ when it differs, the note.
 * No chips, no „−€ 442“, no „€ X geplant“, no „in diesem Monat € X statt € Y“.
 */
export function positionNoteParts(item: DueItem, today: Date = localToday()): string[] {
  const parts: string[] = [];
  // a) and b): scheduleLabel says „einmalig am 2.12.“ for a one-time payment and the rhythm for the others
  const schedule = item.plan ? scheduleLabel(item.plan, item.period) : null;
  if (schedule) parts.push(schedule);
  // fix-nur-monat-anzeige: in a „Nur {Monat}“ month the pair says it all („nur im Dezember, sonst € 400“) – c) only when
  // the amount paid differs from that month's amount
  const only = item.plan ? onlyMonthAt(item.position, item.period) : null;
  if (only) {
    if (item.status === 'paid' && Math.round(item.payment!.actualAmount * 100) !== Math.round(only.amount * 100)) {
      parts.push(t('row.instead', { betrag: formatEUR(only.amount) }));
    }
  } else {
    const deviation = monthDeviation(item);
    if (deviation) parts.push(t('row.instead', { betrag: formatEUR(deviation.y) }));
  }
  const change = changeNote(item.position, item.period, today);
  if (change) parts.push(change);
  if (!item.fromNet) parts.push(t('month.list.notFromNet'));
  if (item.unplanned) parts.push(t('unplanned.chip'));
  if (item.status === 'skipped') parts.push(t('row.skipped'));
  if (item.paidFromOff) {
    const key = item.status === 'paid'
      ? item.paidFromOff === 'direct' ? 'paidFrom.off.direct' : 'paidFrom.off.reserve'
      : item.paidFromOff === 'direct' ? 'paidFrom.plan.direct' : 'paidFrom.plan.reserve';
    parts.push(t(key));
  }
  if (item.payment?.note) parts.push(item.payment.note);
  return parts;
}

/** The parts as one line, or null when there is nothing to say (Kredit € 735: no line). */
export function positionNote(item: DueItem, today: Date = localToday()): string | null {
  const parts = positionNoteParts(item, today);
  return parts.length ? parts.join(', ') : null;
}
