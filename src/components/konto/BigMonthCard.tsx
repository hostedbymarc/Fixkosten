import { useMemo, useRef } from 'react';
import type { MonthStart } from '../../lib/activeMonth';
import { formatEUR } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { monthCard, monthLevel } from '../../lib/monthCard';
import { bigMonthFrom, type MonthPlan } from '../../lib/monthPlan';
import { bigMonthRows } from '../../lib/bigMonthRows';
import { monthName } from '../../lib/period';
import { bigMonthCover } from '../../lib/reserveSummary';
import { salaryName } from '../../lib/salaryMonth';
import type { KontoSettings } from '../../db/settings';
import type { Dataset, Period } from '../../lib/types';
import { openPlan } from '../../lib/planBus';
import { AlertIcon, CheckIcon, ChevronRight } from '../Icons';

const money = (v: number) => formatEUR(v, { fixed: true });

/**
 * „Nächster großer Monat“: only when a month of the next 12 is 25 % above their average. The month and its
 * bills, its lines (texte-naechster-monat: up to 4 bills all, else the 3 largest and „+ {n} weitere“ – they add up to
 * the sum) and whether the plan is ready for it (else: what is missing). A tap opens „Dein Plan“.
 * komplett-ansparen: in the active month and every later one, from the month shown (`period`) on. Every big
 * payment of it saved up before: „✓ Schon angespart“.
 * plan-optionen: the two steps of „Dein Plan“ for its month alone (its month card): its fixed costs not covered →
 * red „Geht sich nicht aus. Dir fehlen € X.“; only its Spielgeld → muted in the warn token; else ready or saved.
 * rücklage-quelle-und-ring, Punkt 6: red only from bigMonthCover() (Topf + planned salaries until its due month),
 * with exactly what is missing; else „✓ Schon gedeckt“ or „✓ Kommt mit dem {Monat}-Gehalt“.
 */
export function BigMonthCard({ ds, plan, settings, period, start, className = '' }: { ds: Dataset; plan: MonthPlan; settings: KontoSettings; period: Period; start: MonthStart; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const big = bigMonthFrom(plan, period);
  const bigPeriod = big?.period ?? null;
  const rows = useMemo(() => (bigPeriod ? bigMonthRows(ds, bigPeriod, start) : null), [ds, bigPeriod, start]);
  const card = useMemo(() => (bigPeriod ? monthCard(ds, bigPeriod, plan, start) : null), [ds, bigPeriod, plan, start]);
  // rücklage-quelle-und-ring, Punkt 6: red only when even every planned salary until its due month is not enough
  const cover = useMemo(() => (bigPeriod ? bigMonthCover({ ds, plan, settings, start }, bigPeriod) : null), [ds, bigPeriod, plan, settings, start]);
  const monthKind = card ? monthLevel({ before: card.beforeSpielgeld, left: card.left })?.kind : undefined;
  const level = cover?.kind === 'short' && cover.cents > 0 ? ({ kind: 'short', amount: cover.cents / 100 } as const) : monthKind === 'spielgeld' ? ({ kind: 'spielgeld' } as const) : null;
  // plan-drei-antworten: an irregular payment is never „Polster deckt es“ – the Polster has its own screen
  if (!big) return null;
  // without a salary: as ready (nothing to compare)
  const kind = level?.kind ?? 'ok';
  const ready = kind === 'ok';
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openPlan({ returnFocusTo: button.current })}
      className={`glass glass-tile surface press focus-ring flex w-full min-w-0 flex-col gap-2 p-4 text-left md:p-5 ${className}`}
      data-testid="big-month"
      data-ready={ready}
      data-level={kind}
      data-saved={(ready && big.saved) || undefined}
      data-cover={cover?.kind}
      data-period={big.period}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink-mute">{t('big.title')}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-ink-mute" aria-hidden="true" />
      </span>
      <span className="num flex w-full items-baseline justify-between gap-3 text-[17px] font-semibold text-ink" data-testid="big-month-head">
        <span>{monthName(big.period)}</span>
        <span>{money(big.total)}</span>
      </span>
      {rows && rows.lines.length > 0 && (
        <span className="num flex w-full flex-col gap-0.5 text-[14px] leading-5 text-ink-soft" data-testid="big-month-top">
          {rows.lines.map((p) => (
            <span key={p.key} className="flex justify-between gap-3" data-testid="big-month-line" data-cents={p.amount}>
              <span className="min-w-0 truncate">{p.name}</span>
              <span className="shrink-0">{money(p.amount / 100)}</span>
            </span>
          ))}
          {rows.more && (
            <span className="flex justify-between gap-3" data-testid="big-month-more" data-cents={rows.more.amount}>
              <span className="min-w-0 truncate">{t('big.more', { n: rows.more.n })}</span>
              <span className="shrink-0">{money(rows.more.amount / 100)}</span>
            </span>
          )}
        </span>
      )}
      <span className={`flex items-start gap-1.5 text-[14px] font-medium leading-snug ${ready ? 'text-paid-ink' : kind === 'short' ? 'text-over' : 'text-warn'}`} data-testid="big-month-status">
        {ready ? <CheckIcon size={16} strokeWidth={2.6} className="mt-0.5 shrink-0" aria-hidden="true" /> : <AlertIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
        <span className="num">
          {level?.kind === 'short' ? t('big.short', { betrag: money(level.amount) }) : kind === 'spielgeld' ? t('big.spielgeld') : big.saved ? t('big.saved') : cover?.kind === 'covered' ? t('big.covered') : cover?.kind === 'comes' ? t('big.comes', { gehalt: salaryName(cover.period, start) }) : t('big.ready')}
        </span>
      </span>
    </button>
  );
}
