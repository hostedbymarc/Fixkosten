import { localToday } from '../lib/activeMonth';
import { dueDayInPeriod, effectiveDate, planForPeriod, planHistory } from '../lib/calc';
import { ClockIcon } from './Icons';
import { formatDayMonth, formatDelta, formatEUR } from '../lib/format';
import { monthName } from '../lib/period';
import type { Frequency, Period, PlanEntry, Position } from '../lib/types';

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  monthly: 'Monatlich',
  quarterly: 'Quartal',
  semiannual: 'Halbjährlich',
  annual: 'Jährlich',
  once: 'Einmalig',
};

/** '2026-11-15' → '15.11.2026' */
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

// aufraeumen-3 R2: no „A · B“ chains. Every schedule is one short phrase with comma or word,
// lower case, full month names: „halbjährlich, Juni und Dezember“, „jährlich im Dezember“.

/** 1 → 'Jänner' (full German month name, de-AT) */
export function fullMonthName(month: number): string {
  return monthName(`2000-${String(month).padStart(2, '0')}`);
}

/** [6, 12] → 'Juni und Dezember'; [1, 4, 7, 10] → 'Jänner, April, Juli, Oktober' */
function monthList(months: number[]): string {
  const names = [...months].sort((a, b) => a - b).map(fullMonthName);
  return names.length === 2 ? `${names[0]} und ${names[1]}` : names.join(', ');
}

const dayText = (dueDay: number) => (dueDay === 31 ? 'am Monatsletzten' : `am ${dueDay}.`);

/** '2026-12-02' → '2.12.' */
function dayMonthOf(iso: string): string {
  return formatDayMonth(Number(iso.slice(8, 10)), Number(iso.slice(5, 7)));
}

/**
 * The rhythm of a payment that is not monthly: „einmalig am 2.12.“, „jährlich am 1.12.“, „jährlich im Dezember“,
 * „halbjährlich, Juni und Dezember“, „vierteljährlich, Jänner, April, Juli, Oktober“; null for monthly.
 * `period` resolves day 31 to the real last day of that month.
 */
export function scheduleLabel(plan: PlanEntry, period?: Period): string | null {
  if (plan.frequency === 'monthly') return null;
  if (plan.frequency === 'once') return plan.dueDate ? `einmalig am ${dayMonthOf(plan.dueDate)}` : 'einmalig';
  const months = [...plan.dueMonths].sort((a, b) => a - b);
  if (plan.frequency === 'annual' && months.length === 1) {
    const month = months[0]!;
    if (!plan.dueDay) return `jährlich im ${fullMonthName(month)}`;
    const year = period ? period.slice(0, 4) : '2025'; // non-leap year: Feb 28
    const day = dueDayInPeriod(plan.dueDay, `${year}-${String(month).padStart(2, '0')}`)!;
    return `jährlich am ${formatDayMonth(day, month)}`;
  }
  return `${RHYTHM[plan.frequency]}, ${monthList(months)}`;
}

const RHYTHM: Record<Frequency, string> = {
  monthly: 'monatlich',
  quarterly: 'vierteljährlich',
  semiannual: 'halbjährlich',
  annual: 'jährlich',
  once: 'einmalig',
};

/** Full schedule for lists: „monatlich“, „monatlich am 1.“, „vierteljährlich, Jänner, April, Juli, Oktober, am 15.“ */
export function planDescription(plan: PlanEntry): string {
  if (plan.frequency === 'once') {
    if (!plan.dueDate) return 'einmalig';
    const [y, m, d] = plan.dueDate.split('-').map(Number);
    return `einmalig am ${d}.${m}.${y}`;
  }
  if (plan.frequency === 'monthly') return plan.dueDay ? `monatlich ${dayText(plan.dueDay)}` : 'monatlich';
  const months = [...plan.dueMonths].sort((a, b) => a - b);
  if (plan.frequency === 'annual' && months.length === 1) {
    const month = months[0]!;
    return plan.dueDay && plan.dueDay !== 31 ? `jährlich am ${formatDayMonth(plan.dueDay, month)}` : `jährlich im ${fullMonthName(month)}`;
  }
  return `${RHYTHM[plan.frequency]}, ${monthList(months)}${plan.dueDay ? `, ${dayText(plan.dueDay)}` : ''}`;
}

/**
 * Planned change, the same everywhere: „ab Jänner € 400“; a month outside this and next year with its year:
 * „ab Jänner 2028 € 400“. `today` gives the year (default: now).
 */
export function planChangeLabel(next: PlanEntry, today: Date = localToday()): string {
  const iso = effectiveDate(next);
  const year = Number(iso.slice(0, 4));
  const month = fullMonthName(Number(iso.slice(5, 7)));
  const thisYear = today.getFullYear();
  const when = year === thisYear || year === thisYear + 1 ? month : `${month} ${year}`;
  return `ab ${when} ${formatEUR(next.amount)}`;
}

/**
 * R5: a planned change that changes nothing – same amount AND same rhythm, months and day – is not shown.
 * The data stays as it is; only the display filters.
 */
export function changesSomething(from: PlanEntry | null, to: PlanEntry): boolean {
  if (!from) return true;
  if (Math.round(from.amount * 100) !== Math.round(to.amount * 100)) return true;
  return planDescription(from) !== planDescription(to);
}

/** The next planned change of a position that really changes something (R5), else null. */
export function visibleNextChange(position: Position, period: Period): PlanEntry | null {
  let prev = planForPeriod(position, period);
  if (!prev || prev.frequency === 'once') return null;
  for (const e of planHistory(position)) {
    if (e.validFrom <= period) continue;
    if (changesSomething(prev, e)) return e;
    prev = e;
  }
  return null;
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'warn';
}) {
  const tones = {
    neutral: 'bg-zinc-100 text-ink-soft',
    accent: 'bg-accent-soft text-accent-strong',
    warn: 'bg-warn-soft text-warn',
  };
  return (
    <span
      className={`inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-[12px] font-medium ${tones[tone]}`}
    >
      {/* "kommt bald" is never colour alone: amber plus the clock */}
      {tone === 'warn' && <ClockIcon size={12} className="text-warn-icon" strokeWidth={2.2} />}
      {children}
    </span>
  );
}

/** +€ 12 red (more expensive) / −€ 5 green (cheaper) */
/**
 * Difference between what was debited and the plan (Ist − Plan): „−€ 30“ brand green when
 * less was debited, „+€ 12“ red when more. Always signed (U+2212), never colour only.
 */
export function DeltaChip({ delta }: { delta: number }) {
  if (Math.round(delta * 100) === 0) return null;
  const more = delta > 0;
  return (
    <span
      className={`num inline-flex h-[20px] items-center rounded-md px-1.5 text-[12px] font-semibold ${
        more ? 'bg-over-soft text-over' : 'bg-paid-soft text-paid-ink'
      }`}
      aria-label={`${more ? 'Mehr' : 'Weniger'} als geplant: ${formatDelta(delta)}`}
      data-testid="delta-chip"
      data-tone={more ? 'over' : 'paid'}
    >
      {formatDelta(delta)}
    </span>
  );
}
