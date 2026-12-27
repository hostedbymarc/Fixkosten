// redesign-2-grafiken: what the new graphics draw – only views of values the app already has (monthCard, monthPlan,
// reserveSummary, the Polster moves, the plan changes, the Überschuss sheet's draft). Nothing is computed anew.
import type { CushionMove } from '../db/settings';
import type { OptimizationEntry } from './analytics';
import type { MonthCard } from './monthCard';
import type { MonthStart } from './activeMonth';
import { billsOf } from './monthPlan';
import { onlyMonthAt } from './onlyMonth';
import { addPeriods } from './period';
import type { Dataset, Period } from './types';
import type { SheetDraft, SheetRowKey } from './verteilen';

const cents = (v: number) => Math.round(v * 100);

// ---- 1 · the half circle of the hero ----

export type HalfKey = 'direkt' | 'spielgeld' | 'vermoegen' | 'ruecklage' | 'ueberschuss';
/** the order on the arc, left to right */
export const HALF_ORDER: HalfKey[] = ['direkt', 'spielgeld', 'vermoegen', 'ruecklage', 'ueberschuss'];

export interface HalfArc {
  key: HalfKey;
  cents: number;
  /** share of the half circle, 0 … 1 */
  part: number;
}

export interface Half {
  /** null: no salary – the empty arc */
  salary: number | null;
  /** cents; negative: missing */
  left: number;
  arcs: HalfArc[];
  /** the legend under the arc, always these four */
  legend: { key: Exclude<HalfKey, 'ueberschuss'>; cents: number }[];
}

type CardPart = Pick<MonthCard, 'salary' | 'reserve' | 'direct' | 'wealth' | 'unplanned' | 'left'>;

/**
 * The arc: Direkt bezahlt, Spielgeld, Vermögensaufbau, Rücklage, Überschuss – each its share of the salary (Σ = the
 * salary). A negative Überschuss: no Überschuss part, the four share the arc by their part of the costs.
 */
export function halfCircle(card: CardPart): Half {
  const costs: [Exclude<HalfKey, 'ueberschuss'>, number][] = [
    ['direkt', cents(card.direct.total)],
    ['spielgeld', cents(card.unplanned.total)],
    ['vermoegen', cents(card.wealth.total)],
    ['ruecklage', cents(card.reserve.total)],
  ];
  const legend = costs.map(([key, c]) => ({ key, cents: c }));
  if (card.salary.value === null || card.left === null) return { salary: null, left: 0, arcs: [], legend };
  const left = cents(card.left);
  const parts: [HalfKey, number][] = left >= 0 ? [...costs, ['ueberschuss', left]] : costs;
  const total = parts.reduce((a, [, c]) => a + Math.max(c, 0), 0);
  const arcs = parts.filter(([, c]) => c > 0).map(([key, c]) => ({ key, cents: c, part: total > 0 ? c / total : 0 }));
  return { salary: card.salary.value, left, arcs, legend };
}

// ---- 2 · the year of irregular payments (Plan, „Nächster großer Monat“) ----

const LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export interface YearBar {
  period: Period;
  /** J, F, M … */
  letter: string;
  /** cents: every bill of the account in that month (monthPlan's billsOf) */
  cents: number;
  /** the month right after the active one */
  next: boolean;
}

/**
 * „Unregelmäßig, nächste 12 Monate“: always 12 bars, from the month after `active` on. haken-gruen-plan-klar: read
 * from billsOf(), the bills monthPlan() plans with – the plan's own 12 months start with the active one while its
 * deposit is open, so the 12th bar lies beyond them. The horizon of monthPlan stays.
 */
export function irregularYear(ds: Dataset, active: Period, start: MonthStart): { bars: YearBar[]; total: number } {
  const bars = Array.from({ length: 12 }, (_, i) => {
    const period = addPeriods(active, i + 1);
    const sum = billsOf(ds, period, start).reduce((a, b) => a + b.amount, 0);
    return { period, letter: LETTERS[Number(period.slice(5, 7)) - 1]!, cents: sum, next: i === 0 };
  });
  return { bars, total: bars.reduce((a, b) => a + b.cents, 0) };
}

// ---- 3 · the colour of an Überschuss column: its share of the month's salary ----

/** hue stops: share in % → hue (degrees): 0 red, 2.5 orange, 10 yellow-green, from 25 green */
export const SURPLUS_STOPS: [number, number][] = [
  [0, 9],
  [2.5, 30],
  [10, 73],
  [25, 112],
];

/** the hue of a column, flowing between the stops; below 0 red */
export function surplusHue(left: number, salary: number | null): number {
  if (salary === null || salary <= 0 || left <= 0) return SURPLUS_STOPS[0]![1];
  const share = (left / salary) * 100;
  const last = SURPLUS_STOPS[SURPLUS_STOPS.length - 1]!;
  if (share >= last[0]) return last[1];
  for (let i = 1; i < SURPLUS_STOPS.length; i++) {
    const [s1, h1] = SURPLUS_STOPS[i]!;
    const [s0, h0] = SURPLUS_STOPS[i - 1]!;
    if (share <= s1) return h0 + ((share - s0) / (s1 - s0)) * (h1 - h0);
  }
  return last[1];
}

// ---- 4 · the Polster as steps (last 6 months) ----

export interface PolsterStep {
  date: string;
  /** cents: the balance after this day's moves */
  value: number;
  /** cents: the day's moves together (several entries on one day: one step) */
  amount: number;
}

export interface PolsterLine {
  /** the first day drawn: the Polster's beginning or the first move within the window (else the window's start) */
  from: string;
  /** cents: where the line begins – the beginning's value, else the balance before the first move in the window */
  start: number;
  steps: PolsterStep[];
  /** cents: today's balance (the line's last point) */
  end: number;
}

type LineMove = Pick<CushionMove, 'date' | 'amount'> & Partial<Pick<CushionMove, 'source'>>;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The balance as steps over the last 6 months, one step per day (today too), ending at today's balance.
 * hero-umschalter-polster-fix: when the Polster's beginning (its first move, a „start“ or „fix“ entry) lies in the
 * window, the line begins at that day's value – never a jump up from € 0. Else at the balance before the first move
 * in the window. Only a view of the moves; the balance itself is not computed anew.
 */
export function polsterLine(moves: LineMove[], balance: number, today: Date): PolsterLine {
  const windowStart = iso(new Date(today.getFullYear(), today.getMonth() - 6, today.getDate()));
  const todayIso = iso(today);
  const sorted = [...moves].sort((a, b) => a.date.localeCompare(b.date));
  const inside = sorted.filter((m) => m.date >= windowStart && m.date <= todayIso);
  const later = sorted.filter((m) => m.date > todayIso).reduce((a, m) => a + m.amount, 0);
  // the balance before the window: today's balance minus what happened since (the moves sum to the balance)
  const before = balance - later - inside.reduce((a, m) => a + m.amount, 0);
  // one entry per day
  const days: { date: string; amount: number }[] = [];
  for (const m of inside) {
    const last = days.at(-1);
    if (last && last.date === m.date) last.amount += m.amount;
    else days.push({ date: m.date, amount: m.amount });
  }
  const first = sorted[0];
  const begins = !!first && first.date >= windowStart && first.date <= todayIso && (first.source === 'start' || first.source === 'fix');
  let start = before;
  if (begins) start += days.shift()!.amount;
  let value = start;
  const steps = days.map((d) => ({ date: d.date, amount: d.amount, value: (value += d.amount) }));
  return { from: begins ? first.date : (steps[0]?.date ?? windowStart), start, steps, end: balance };
}

/**
 * The chart's value axis: at the bottom the smallest value minus 10 % of the span, at the top max(largest value,
 * goal) plus 5 % – so the goal line stays in sight and nothing starts at € 0 unless the Polster stood at 0. Cents.
 */
export function polsterAxis(line: PolsterLine, goal: number | null): { lo: number; hi: number } {
  const values = [line.start, ...line.steps.map((s) => s.value), line.end];
  const min = Math.min(...values);
  const max = Math.max(...values, goal ?? -Infinity);
  const span = max - min > 0 ? max - min : Math.max(Math.abs(max), 10000);
  const lo = min - span * 0.1;
  return { lo: min >= 0 ? Math.max(0, lo) : lo, hi: max + span * 0.05 };
}

// ---- 5 · the split bar of the Überschuss sheet ----

export interface SplitPart {
  key: SheetRowKey;
  /** cents: the row's current amount */
  cents: number;
  /** ticked or booked: full colour; else pale */
  strong: boolean;
}

/** Rücklage, Polster, Investiert: as long as each row's amount (Σ = the Überschuss), live. */
export function splitBar(d: SheetDraft, checked: Partial<Record<SheetRowKey, boolean>>): SplitPart[] {
  return [d.reserve, d.cushion, d.invested]
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map((r) => ({ key: r.key, cents: r.amount, strong: r.booked || !!checked[r.key] }));
}

// ---- 7 · „nur im {Monat}“ as one line in „Geplante Änderungen“ ----

export type ChangeLine =
  | { kind: 'change'; entry: OptimizationEntry }
  | {
      kind: 'only';
      /** the change into the month (the way back is folded into it) */
      entry: OptimizationEntry;
      period: Period;
      usual: number;
      amount: number;
      /** euros: X − A, once */
      once: number;
    };

/** Pairs of „nur im {Monat}“ (onlyMonthAt) become one line; the line back is dropped. Order as given. */
export function changeLines(entries: OptimizationEntry[]): ChangeLine[] {
  const back = new Set<string>();
  const lines: ChangeLine[] = [];
  for (const e of entries) {
    const only = onlyMonthAt(e.position, e.validFrom);
    if (only && cents(e.from.amount) === cents(only.usual) && cents(e.to.amount) === cents(only.amount)) {
      back.add(`${e.position.id}@${addPeriods(only.period, 1)}`);
      lines.push({ kind: 'only', entry: e, period: only.period, usual: only.usual, amount: only.amount, once: (cents(only.amount) - cents(only.usual)) / 100 });
    } else lines.push({ kind: 'change', entry: e });
  }
  return lines.filter((l) => l.kind === 'only' || !back.has(`${l.entry.position.id}@${l.entry.validFrom}`));
}
