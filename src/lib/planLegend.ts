import type { MonthStart } from './activeMonth';
import { t } from './kontoTexts';
import type { MonthPlan } from './monthPlan';
import { percents, type OpenPayment, type ReserveSummary } from './reserveSummary';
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
 * haken-gruen-plan-klar: „Gleichmäßig“ (`even`) shows the whole ① as „Vom {Monat}-Gehalt“, see planBar(). Then Σ can
 * be more than „nötig“.
 */
export function planLegend(sum: ReserveSummary, start: MonthStart, even = false): LegendLine[] {
  const { have, fresh } = planBar(sum, even);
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

/**
 * haken-gruen-plan-klar: the parts of the bar. „Bei Fälligkeit“ and „Eigene“: sum.bar, this salary capped at what is
 * still needed. „Gleichmäßig“: this salary's part is the whole ① (the big amount above); only when „Schon da“ and ①
 * together are below „nötig“ the open part follows, as in sum.bar.
 */
export function planBar(sum: ReserveSummary, even: boolean): ReserveSummary['bar'] {
  if (!even || sum.bar.fresh === sum.toSet) return sum.bar;
  const { have, open } = sum.bar;
  return { have, fresh: sum.toSet, open, pct: percents([have, sum.toSet, open]) };
}

/**
 * haken-gruen-plan-klar: the sentence under ① with „Gleichmäßig“. Exactly a twelfth → 'twelfth'. More of its own (the
 * extra, or the one-time amount) → the first month it would run short in (kontoState.gapFrom).
 * rueckgaengig-vormonat: ① raised by „Rücklage +€ X“ only (plan.pulled) is neither → null, no sentence.
 */
export function evenReason(plan: Pick<MonthPlan, 'state' | 'pulled'>, sum: Pick<ReserveSummary, 'toSet' | 'salaryPeriod'>): 'twelfth' | { until: Period } | null {
  const pulled = Math.round(plan.pulled(sum.salaryPeriod) * 100);
  if (sum.toSet - pulled > Math.round(plan.state.order * 100) && plan.state.gapFrom) return { until: plan.state.gapFrom };
  return pulled > 0 ? null : 'twelfth';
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
