// The status line of the month card once everything is paid: „Alle {n} bezahlt, Rücklage zur Seite gelegt“.
import type { KontoCheck } from '../db/settings';
import { t } from './kontoTexts';
import type { Period } from './types';

/**
 * haken-gruen-plan-klar: is the Rücklage of the month shown confirmed? The active month and every past one – the
 * confirmation stays stored (checks), so the line keeps it after the month change. A later month: never.
 */
export function reserveConfirmed(checks: KontoCheck[], period: Period, active: Period): boolean {
  return period <= active && checks.some((c) => c.period === period && c.deposited);
}

/** `reserve`: confirmed – overwiesen (own account) or zur Seite gelegt; null: not confirmed */
export function doneLine(count: number, reserve: 'account' | 'aside' | null): string {
  const tail = reserve === null ? '' : `, ${t(reserve === 'account' ? 'status.reserve.account' : 'status.reserve.aside')}`;
  return (count === 1 ? t('status.done.one') : t('status.done', { n: count })) + tail;
}
