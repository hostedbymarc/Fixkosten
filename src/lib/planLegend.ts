import type { MonthStart } from './activeMonth';
import { t } from './kontoTexts';
import type { OpenPayment, ReserveSummary } from './reserveSummary';
import { salaryName } from './salaryMonth';
import type { Period } from './types';

/** One line of the legend under the bar of „Dein Plan“: its swatch (= the bar part), name and amount in cents. */
export interface LegendLine {
  key: 'have' | 'fresh' | 'open' | 'missing';
  name: string;
  cents: number;
}

/**
 * aufraeumen-3, Board 20: the legend of the bar instead of „47 % da · 9 % Dezember · 44 % Jänner“ – one line per bar
 * part: „Schon da“, „Vom {Monat}-Gehalt“ (this salary), „Vom {Monat}-Gehalt“ (the next one; „Von späteren Gehältern“
 * when the rest needs more than one). What even the later salaries do not bring: „Fehlt noch“ (no bar part).
 * Parts of 0 are left out, „Schon da“ always shown. Σ lines = „nötig“ (sum.needed), cent exact.
 * Only display: every number comes from reserveSummary() as it is.
 */
export function planLegend(sum: ReserveSummary, start: MonthStart): LegendLine[] {
  const { have, fresh } = sum.bar;
  // the later salaries bring their whole rate; the legend shows what of it fills „nötig“ (Σ = nötig, cent exact)
  const open = Math.min(sum.bar.open, Math.max(0, sum.needed - have - fresh));
  const lines: LegendLine[] = [{ key: 'have', name: t('plan4.legend.have'), cents: have }];
  if (fresh > 0) lines.push({ key: 'fresh', name: t('plan4.legend.salary', { gehalt: salaryName(sum.salaryPeriod, start) }), cents: fresh });
  if (open > 0) {
    const name = !sum.later
      ? t('plan4.legend.missing')
      : sum.later.count === 1
        ? t('plan4.legend.salary', { gehalt: salaryName(sum.later.period, start) })
        : t('plan4.legend.later');
    lines.push({ key: sum.later ? 'open' : 'missing', name, cents: open });
  }
  const rest = sum.needed - lines.reduce((a, l) => a + l.cents, 0);
  if (rest > 0) lines.push({ key: 'missing', name: t('plan4.legend.missing'), cents: rest });
  return lines;
}

/** The list „Fällig“: the open payments grouped by their due month, in date order. */
export function dueGroups(next: OpenPayment[]): { period: Period; payments: OpenPayment[] }[] {
  const groups: { period: Period; payments: OpenPayment[] }[] = [];
  for (const p of next) {
    const last = groups[groups.length - 1];
    if (last && last.period === p.period) last.payments.push(p);
    else groups.push({ period: p.period, payments: [p] });
  }
  return groups;
}
