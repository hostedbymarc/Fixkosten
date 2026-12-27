import { useMemo, useRef } from 'react';
import type { MonthStart } from '../../lib/activeMonth';
import { formatEUR } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { monthCard, monthLevel } from '../../lib/monthCard';
import { bigMonthFrom, type MonthPlan } from '../../lib/monthPlan';
import { monthName } from '../../lib/period';
import { bigMonthCover } from '../../lib/reserveSummary';
import { salaryName } from '../../lib/salaryMonth';
import type { KontoSettings } from '../../db/settings';
import type { Dataset, Period } from '../../lib/types';
import { openPlan } from '../../lib/planBus';
import { irregularYear, type YearBar } from '../../lib/grafiken';

const money = (v: number) => formatEUR(v, { fixed: true });

/**
 * „Nächster großer Monat“: only when a month of the next 12 is 25 % above their average. A tap opens „Dein Plan“.
 * redesign-2-grafiken: a short card. Month left, its sum right; below one status line and a mini year chart.
 * Status: red only from bigMonthCover() (with exactly what is missing), the warn tone when only its Spielgeld
 * is short; else „Schon angespart“ or „kommt mit dem {Monat}-Gehalt“.
 */
export function BigMonthCard({ ds, plan, settings, period, start, className = '' }: { ds: Dataset; plan: MonthPlan; settings: KontoSettings; period: Period; start: MonthStart; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const big = bigMonthFrom(plan, period);
  const bigPeriod = big?.period ?? null;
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
  const year = irregularYear(ds, period, start);
  const max = Math.max(1, ...year.bars.map((b) => b.cents));
  const status =
    level?.kind === 'short'
      ? t('big.short', { betrag: money(level.amount) })
      : kind === 'spielgeld'
        ? t('big.spielgeld')
        : big.saved || cover?.kind === 'covered'
          ? t('big.saved')
          : cover?.kind === 'comes'
            ? t('big.comes', { gehalt: salaryName(cover.period, start) })
            : null; // redesign-2-grafiken: ready, nothing to add – no subline
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openPlan({ returnFocusTo: button.current })}
      className={`glass glass-tile surface press focus-ring flex w-full min-w-0 flex-col gap-1.5 p-4 text-left md:p-5 ${className}`}
      data-testid="big-month"
      data-ready={ready}
      data-level={kind}
      data-saved={(ready && big.saved) || undefined}
      data-cover={cover?.kind}
      data-period={big.period}
      aria-label={`${t('big.title')}: ${monthName(big.period)}, ${money(big.total)}.${status ? ` ${status}` : ''}`}
    >
      <span className="num flex w-full items-baseline justify-between gap-3 t-head text-ink" data-testid="big-month-head">
        <span>{monthName(big.period)}</span>
        <span>{money(big.total)}</span>
      </span>
      <span className={`flex w-full items-end gap-3 ${status ? 'justify-between' : 'justify-end'}`}>
        {status && (
          <span
            className={`num min-w-0 text-[14px] leading-snug ${ready ? 'text-ink-soft' : kind === 'short' ? 'text-over' : 'text-warn'}`}
            data-testid="big-month-status"
          >
            {status}
          </span>
        )}
        <YearMini bars={year.bars} max={max} />
      </span>
    </button>
  );
}

/** redesign-2-grafiken: the 12 months after the one shown as thin bars, 110 × 40, the next month green (Board 28) */
function YearMini({ bars, max }: { bars: YearBar[]; max: number }) {
  const w = 3.7;
  const step = bars.length > 1 ? (110 - w) / (bars.length - 1) : 0;
  const label = t('big.year.aria', { teile: bars.map((b) => `${monthName(b.period)} ${money(b.cents / 100)}`).join(', ') });
  return (
    <svg width="110" height="40" viewBox="0 0 110 40" role="img" aria-label={label} className="shrink-0" data-testid="big-month-year">
      {bars.map((b, i) => {
        const x = i * step;
        if (b.cents <= 0) return <rect key={b.period} x={x} y={38} width={w} height={2} rx={1} fill="var(--line)" data-cents={0} />;
        const h = Math.max(4, (b.cents / max) * 40);
        return <rect key={b.period} x={x} y={40 - h} width={w} height={h} rx={1.8} fill={b.next ? 'rgb(var(--hero-progress))' : 'var(--year-bar)'} data-cents={b.cents} data-next={b.next || undefined} />;
      })}
    </svg>
  );
}
