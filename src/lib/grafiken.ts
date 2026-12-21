// redesign-2-grafiken: what the new graphics draw – only views of values the app already has (monthCard, monthPlan,
// reserveSummary, the Polster moves, the plan changes, the Überschuss sheet's draft). Nothing is computed anew.
import type { CushionMove } from '../db/settings';
import type { OptimizationEntry } from './analytics';
import type { MonthCard } from './monthCard';
import type { MonthPlan } from './monthPlan';
import { onlyMonthAt } from './onlyMonth';
import { addPeriods } from './period';
import type { Period } from './types';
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
  /** cents: every bill of the account in that month (monthPlan) */
  cents: number;
  /** the month right after the active one */
  next: boolean;
}

/** „Unregelmäßig, nächste 12 Monate“: one bar per month from the month after the active one (monthPlan.months). */
export function irregularYear(plan: Pick<MonthPlan, 'months'>, active: Period): { bars: YearBar[]; total: number } {
  const first = addPeriods(active, 1);
  const bars = plan.months
    .filter((m) => m.period >= first)
    .slice(0, 12)
    .map((m) => ({ period: m.period, letter: LETTERS[Number(m.period.slice(5, 7)) - 1]!, cents: cents(m.bills), next: m.period === first }));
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
  /** cents: the balance after this move */
  value: number;
  /** cents: the move */
  amount: number;
}

export interface PolsterLine {
  /** the first day drawn: the first move within the window (else the window's start) */
  from: string;
  /** cents: the balance before `from` */
  start: number;
  steps: PolsterStep[];
  /** cents: today's balance (the line's last point) */
  end: number;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The balance as steps over the last 6 months: start = the balance before the first move in the window, end = today. */
export function polsterLine(moves: Pick<CushionMove, 'date' | 'amount'>[], balance: number, today: Date): PolsterLine {
  const windowStart = iso(new Date(today.getFullYear(), today.getMonth() - 6, today.getDate()));
  const sorted = [...moves].sort((a, b) => a.date.localeCompare(b.date));
  const inside = sorted.filter((m) => m.date >= windowStart && m.date <= iso(today));
  const after = inside.reduce((a, m) => a + m.amount, 0) + sorted.filter((m) => m.date > iso(today)).reduce((a, m) => a + m.amount, 0);
  // the balance before the window: today's balance minus what happened since (the moves sum to the balance)
  const start = balance - after;
  let value = start;
  const steps = inside.map((m) => ({ date: m.date, amount: m.amount, value: (value += m.amount) }));
  return { from: inside[0]?.date ?? windowStart, start, steps, end: balance };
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
