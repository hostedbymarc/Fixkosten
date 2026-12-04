// Single source of truth for every number shown in the UI.
// All functions are pure: (dataset, period) -> value. UI never sums by itself.
//
// Plans are versioned: every month reads the position's history entry valid in
// that month, never a top-level amount or frequency.
//
// Money handling: amounts are summed as integer cents. Monthly equivalents are
// carried as integer "cents × due months per year" numerators and divided by 12
// only once at the end, so category sums and totals stay exactly consistent.

import { defaultAccount } from '../db/migrations';
import { activeMonth, type MonthStart } from './activeMonth';
import { addPeriods, monthOf } from './period';
import type {
  Account,
  Category,
  Dataset,
  Frequency,
  Kind,
  MonthClose,
  OneOff,
  PaidFrom,
  Payment,
  Period,
  PlanEntry,
  Position,
  Reminder,
} from './types';

export const PERIODS_PER_YEAR: Record<Frequency, number> = {
  monthly: 12,
  quarterly: 4,
  semiannual: 2,
  annual: 1,
  once: 1,
};

export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const toCents = (euros: number): number => Math.round(euros * 100);
const fromCents = (cents: number): number => cents / 100;
/** cents × due-months numerator → euros per month */
const fromEquivalentNumerator = (n: number): number => n / 1200;

export function sumMoney(values: number[]): number {
  return fromCents(values.reduce((acc, v) => acc + toCents(v), 0));
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

// ---------------------------------------------------------------------------
// Position level: every month reads the plan entry valid in that month
// ---------------------------------------------------------------------------

/**
 * Order of the history: by month, then by change date. A change dated in the
 * first month (01.10.2026) therefore wins over the entry the position started with.
 */
export function compareEntries(a: PlanEntry, b: PlanEntry): number {
  return a.validFrom.localeCompare(b.validFrom) || (a.changedOn ?? '').localeCompare(b.changedOn ?? '');
}

/** The history in chronological order (first entry = start of the position). */
export function planHistory(position: Position): PlanEntry[] {
  return [...position.history].sort(compareEntries);
}

/** Stable identity of a history entry (validFrom alone is not unique). */
export function entryKey(entry: Pick<PlanEntry, 'validFrom' | 'changedOn'>): string {
  return `${entry.validFrom}|${entry.changedOn ?? ''}`;
}

/** Plan entry valid in `period` (latest entry with validFrom ≤ period), or null if not yet valid. */
export function planForPeriod(position: Position, period: Period): PlanEntry | null {
  let match: PlanEntry | null = null;
  for (const entry of position.history) {
    if (entry.validFrom <= period && (!match || compareEntries(entry, match) > 0)) match = entry;
  }
  return match;
}

/** Plan that applies in `period`, or the first future one for positions that start later. */
export function currentPlan(position: Position, period: Period): PlanEntry | null {
  return planForPeriod(position, period) ?? planHistory(position)[0] ?? null;
}

/** First change that takes effect after `period` (for the badge „Ab 01.04.2027: € 1.050“). */
export function nextPlannedChange(position: Position, period: Period): PlanEntry | null {
  const current = planForPeriod(position, period);
  if (!current || current.frequency === 'once') return null;
  return planHistory(position).find((e) => e.validFrom > period) ?? null;
}

/** Date a change applies from: its change date, else the first of its month. */
export function effectiveDate(entry: PlanEntry): string {
  return entry.changedOn ?? `${entry.validFrom}-01`;
}

/**
 * 'once' entries: the period of the due date (alle-monate-gleich): with „Neuer Monat beginnt am“ 25 a
 * purchase on 27.11. belongs to December (25.11.–24.12.). Start 1: the calendar month of the date.
 */
export function oncePeriod(plan: PlanEntry, start: MonthStart = 1): Period | null {
  if (plan.frequency !== 'once' || !plan.dueDate) return null;
  if (start === 1) return plan.dueDate.slice(0, 7);
  const [y, m, d] = plan.dueDate.split('-').map(Number);
  return activeMonth(new Date(y!, m! - 1, d!), start);
}

/** The one 'once' entry of a position (one-time payments have exactly one), else null. */
function onceEntry(position: Position): PlanEntry | null {
  return position.history.length > 0 && position.history.every((e) => e.frequency === 'once') ? position.history[position.history.length - 1]! : null;
}

export function amountForPeriod(position: Position, period: Period): number | null {
  return planForPeriod(position, period)?.amount ?? null;
}

export function archivedPeriod(position: Position): Period | undefined {
  return position.archivedAt ? position.archivedAt.slice(0, 7) : undefined;
}

function isPaused(position: Position, period: Period): boolean {
  return (position.pauses ?? []).some((p) => p.from <= period && period <= p.to);
}

/**
 * A position exists in a period once its first plan is valid, outside of
 * archive pauses, and until the month it was archived (exclusive).
 */
export function isActiveInPeriod(position: Position, period: Period): boolean {
  if (planForPeriod(position, period) === null || isPaused(position, period)) return false;
  const archived = archivedPeriod(position);
  return archived === undefined || period < archived;
}

export function dueMonthsOfPlan(plan: PlanEntry): number[] {
  return plan.frequency === 'monthly' ? ALL_MONTHS : plan.dueMonths;
}

/** Is the position debited in this month? 'once' only in the period of its due date (see oncePeriod). */
export function dueInPeriod(position: Position, period: Period, start: MonthStart = 1): boolean {
  const plan = planForPeriod(position, period);
  if (plan === null || !isActiveInPeriod(position, period)) return false;
  if (plan.frequency === 'once') return oncePeriod(plan, start) === period;
  return dueMonthsOfPlan(plan).includes(monthOf(period));
}

/**
 * cents × number of due months per year; ÷1200 gives the monthly equivalent.
 * One-time payments are no fixed costs: they are never spread.
 */
function planNumerator(plan: PlanEntry): number {
  if (plan.frequency === 'once') return 0;
  return toCents(plan.amount) * dueMonthsOfPlan(plan).length;
}

function equivalentNumerator(position: Position, period: Period): number {
  const plan = planForPeriod(position, period);
  return plan && isActiveInPeriod(position, period) ? planNumerator(plan) : 0;
}

/** Amount spread over 12 months (e.g. quarterly ÷3, annual ÷12). */
export function monthlyEquivalent(position: Position, period: Period): number {
  return fromEquivalentNumerator(equivalentNumerator(position, period));
}

export function monthlyEquivalentOfPlan(plan: PlanEntry): number {
  return fromEquivalentNumerator(planNumerator(plan));
}

export function annualCostOfPlan(plan: PlanEntry): number {
  return fromCents(planNumerator(plan));
}

/** Same amount and schedule? (name/category/note are not part of the plan) */
export function samePlan(a: Omit<PlanEntry, 'validFrom'>, b: Omit<PlanEntry, 'validFrom'>): boolean {
  const months = (p: Omit<PlanEntry, 'validFrom'>) =>
    (p.frequency === 'monthly' ? ALL_MONTHS : [...p.dueMonths].sort((x, y) => x - y)).join(',');
  return (
    toCents(a.amount) === toCents(b.amount) &&
    a.frequency === b.frequency &&
    months(a) === months(b) &&
    (a.dueDay ?? null) === (b.dueDay ?? null) &&
    (a.dueDate ?? null) === (b.dueDate ?? null)
  );
}

/** Default due months for a frequency, anchored at `startMonth`. */
export function defaultDueMonths(frequency: Frequency, startMonth: number): number[] {
  const step = 12 / PERIODS_PER_YEAR[frequency];
  const months: number[] = [];
  for (let i = 0; i < PERIODS_PER_YEAR[frequency]; i++) {
    months.push(((startMonth - 1 + i * step) % 12) + 1);
  }
  return months.sort((a, b) => a - b);
}

/** Calendar day of the due date in `period`; 31 means the last day of the month. */
export function dueDayInPeriod(dueDay: number | undefined, period: Period): number | undefined {
  if (dueDay === undefined) return undefined;
  const year = Number(period.slice(0, 4));
  const daysInMonth = new Date(year, monthOf(period), 0).getDate();
  return Math.min(dueDay, daysInMonth);
}

// ---------------------------------------------------------------------------
// Dataset helpers
// ---------------------------------------------------------------------------

function categoryMap(ds: Dataset): Map<string, Category> {
  return new Map(ds.categories.map((c) => [c.id, c]));
}

export function kindOf(ds: Dataset, position: Position): Kind {
  return categoryMap(ds).get(position.categoryId)?.kind ?? 'expense';
}

export function sortedCategories(ds: Dataset): Category[] {
  return [...ds.categories].sort((a, b) => a.sortOrder - b.sortOrder);
}

function sortedPositions(positions: Position[]): Position[] {
  return [...positions].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function paymentFor(ds: Dataset, positionId: string, period: Period): Payment | undefined {
  return ds.payments.find((p) => p.positionId === positionId && p.period === period);
}

// ---------------------------------------------------------------------------
// rücklage-quelle-und-ring: „Bezahlt aus“ of one month
// ---------------------------------------------------------------------------

/** „Bezahlt aus“ stored on payments, per `positionId@period` – built once per payments array (hot path). */
const paidFromCache = new WeakMap<Payment[], Map<string, PaidFrom>>();
function paymentPaidFrom(ds: Dataset): Map<string, PaidFrom> {
  let map = paidFromCache.get(ds.payments);
  if (!map) {
    map = new Map();
    for (const p of ds.payments) if (p.paidFrom) map.set(`${p.positionId}@${p.period}`, p.paidFrom);
    paidFromCache.set(ds.payments, map);
  }
  return map;
}

/**
 * „Bezahlt aus“ chosen for one month of a position (or for a one-off): the payment's, else the month's on the
 * position; a one-off its own, else its position's month. undefined: nothing chosen – the position's setting.
 */
export function paidFromOf(ds: Dataset, position: Position, period: Period, oneOff?: OneOff): PaidFrom | undefined {
  if (oneOff?.paidFrom) return oneOff.paidFrom;
  return paymentPaidFrom(ds).get(`${position.id}@${period}`) ?? position.paidFromIn?.[period];
}

/** The position's own setting as „Bezahlt aus“: the Fixkostenkonto is „Rücklage“, everything else „Direkt“. */
export function standardPaidFrom(account: Account): PaidFrom {
  return account === 'fixkostenkonto' ? 'reserve' : 'direct';
}

/**
 * The account a month is paid from: the position's account, changed by „Bezahlt aus“. Vermögensaufbau never
 * changes. „Direkt“ of a Rücklage position is the Girokonto; of a position „nicht eingeplant“ it stays that.
 */
export function accountWith(base: Account, kind: Kind, paidFrom: PaidFrom | undefined): Account {
  if (!paidFrom || kind === 'savings') return base;
  if (paidFrom === 'reserve') return 'fixkostenkonto';
  return base === 'fixkostenkonto' ? 'girokonto' : base;
}

/** The account of one month of a position (or of a one-off of it). */
export function accountIn(ds: Dataset, position: Position, kind: Kind, period: Period, oneOff?: OneOff): Account {
  return accountWith(position.account ?? defaultAccount(kind), kind, paidFromOf(ds, position, period, oneOff));
}

/**
 * Does this position's money come out of the net salary? Always, except a one-time
 * payment in a Vermögensaufbau category whose switch „Von ‚Frei verfügbar‘ abziehen“ is off.
 */
export function countsFromNet(kind: Kind, position: Position, plan: PlanEntry | null): boolean {
  return !(kind === 'savings' && plan?.frequency === 'once' && position.fromNet === false);
}

function kindOfPositionId(ds: Dataset, id: string | undefined): Kind {
  const position = id ? ds.positions.find((p) => p.id === id) : undefined;
  return position ? kindOf(ds, position) : 'expense';
}

/**
 * „Nicht einplanen“ (spielgeld-planer): a position stored with `account: 'spielgeld'` is not planned.
 * It stays visible and can be ticked, but counts in no sum: Fixkosten, hero, Abzüge, sources,
 * progress, Ø pro Monat, Rücklage, Gehalts-Aufteilung, Jahresvorschau, Analyse. Its one-offs neither.
 */
export function isPlanned(position: Position | undefined): boolean {
  return position?.account !== 'spielgeld';
}

/** A one-off whose position is not planned does not count either (a one-off without position does). */
function oneOffPlanned(ds: Dataset, positionId: string | undefined): boolean {
  return !positionId || isPlanned(ds.positions.find((p) => p.id === positionId));
}

// ---------------------------------------------------------------------------
// Month view: what is due in a period
// ---------------------------------------------------------------------------

export type ItemStatus = 'open' | 'paid' | 'skipped';

export interface DueItem {
  position: Position;
  category: Category;
  kind: Kind;
  period: Period;
  /** plan valid in the period (null only for carriers of one-offs outside the plan) */
  plan: PlanEntry | null;
  /** false = only shown because it carries one-offs this month; never counted */
  due: boolean;
  status: ItemStatus;
  /** planned amount; ticked months use the payment snapshot */
  planned: number;
  payment?: Payment;
  /** actual − planned when paid, otherwise null */
  delta: number | null;
  /** one-offs of this position in the period (Nachzahlung / Gutschrift) */
  oneOffs: OneOff[];
  /** paid from the net salary (see countsFromNet); false only for a switched-off one-time VA payment */
  fromNet: boolean;
  /** „nicht eingeplant“ (isPlanned false): shown and tickable, never counted */
  unplanned: boolean;
  /** rücklage-quelle-und-ring: „Bezahlt aus“ when it differs from the position's own setting, else undefined */
  paidFromOff?: PaidFrom;
}

/**
 * Everything due in `period`, ordered by category and position sortOrder.
 * A position archived later in the month still shows up if it was paid.
 * Positions with one-offs but no due payment are included with `due: false`.
 */
export function dueItems(ds: Dataset, period: Period, start: MonthStart = 1): DueItem[] {
  const cats = categoryMap(ds);
  const items: DueItem[] = [];
  for (const position of sortedPositions(ds.positions)) {
    const category = cats.get(position.categoryId);
    if (!category) continue;
    // a one-time payment lives in exactly one period (its date, by „Neuer Monat beginnt am“); a tick
    // stored under another month (ticked before the start day moved it) belongs to it there
    const once = start === 1 ? null : onceEntry(position);
    const oncePer = once ? oncePeriod(once, start) : null;
    if (once && oncePer !== period) continue;
    const payment = once ? ds.payments.find((p) => p.positionId === position.id) : paymentFor(ds, position.id, period);
    const oneOffs = ds.oneOffs.filter((o) => o.positionId === position.id && o.period === period);
    const due = dueInPeriod(position, period, start) || payment !== undefined;
    if (!due && oneOffs.length === 0) continue;
    const plan = planForPeriod(position, period);
    const planned = due ? plannedAmount(plan, payment) : 0;
    const status: ItemStatus = payment ? payment.status : 'open';
    items.push({
      position,
      category,
      kind: category.kind,
      period,
      plan,
      due,
      status,
      planned,
      payment,
      delta: payment && status === 'paid' ? fromCents(toCents(payment.actualAmount) - toCents(planned)) : null,
      oneOffs,
      fromNet: countsFromNet(category.kind, position, plan),
      unplanned: !isPlanned(position),
      ...offStandard(ds, position, category.kind, period),
    });
  }
  const order = new Map(sortedCategories(ds).map((c, i) => [c.id, i]));
  return items.sort((a, b) => (order.get(a.category.id) ?? 0) - (order.get(b.category.id) ?? 0));
}

/** „Bezahlt aus“ of a month only when it differs from the position's setting (Vermögensaufbau never). */
function offStandard(ds: Dataset, position: Position, kind: Kind, period: Period): { paidFromOff?: PaidFrom } {
  const chosen = paidFromOf(ds, position, period);
  if (!chosen || kind === 'savings') return {};
  return chosen === standardPaidFrom(position.account ?? defaultAccount(kind)) ? {} : { paidFromOff: chosen };
}

/**
 * Planned amount of a month. A tick keeps its snapshot – unless it was set
 * before a dated change for that month was entered: then the month was
 * ticked against an outdated plan and shows the new one (e.g. Miete ab
 * 01.10. € 1.050, October already ticked with € 1.008 → plan € 1.050, Ist € 1.008).
 */
function plannedAmount(plan: PlanEntry | null, payment: Payment | undefined): number {
  if (!payment) return plan?.amount ?? 0;
  if (plan?.recordedAt && payment.paidAt < plan.recordedAt) return plan.amount;
  return payment.plannedAmount;
}

/** Items that count towards the plan: due, not skipped and planned (not „nicht eingeplant“). */
function counted(items: DueItem[]): DueItem[] {
  return items.filter((i) => i.due && i.status !== 'skipped' && !i.unplanned);
}

export interface CategoryGroup {
  category: Category;
  items: DueItem[];
  planned: number;
  actual: number;
  openCount: number;
}

export function groupByCategory(items: DueItem[]): CategoryGroup[] {
  const groups: CategoryGroup[] = [];
  for (const item of items) {
    let group = groups.find((g) => g.category.id === item.category.id);
    if (!group) {
      group = { category: item.category, items: [], planned: 0, actual: 0, openCount: 0 };
      groups.push(group);
    }
    group.items.push(item);
  }
  for (const group of groups) {
    const c = counted(group.items);
    group.planned = sumMoney(c.map((i) => i.planned));
    group.actual = sumMoney(c.filter((i) => i.status === 'paid').map((i) => i.payment!.actualAmount));
    group.openCount = c.filter((i) => i.status === 'open').length;
  }
  return groups;
}

/** Plan: sum of everything due in `period` (no one-offs, no skipped). Expenses by default. */
export function plannedForPeriod(ds: Dataset, period: Period, kind: Kind = 'expense'): number {
  return sumMoney(counted(dueItems(ds, period)).filter((i) => i.kind === kind).map((i) => i.planned));
}

/** Actually debited: ticked payments plus ticked one-offs (credits negative). */
export function actualForPeriod(ds: Dataset, period: Period, kind: Kind = 'expense'): number {
  const payments = ds.payments
    .filter((p) => p.period === period && p.status === 'paid' && kindOfPositionId(ds, p.positionId) === kind && oneOffPlanned(ds, p.positionId))
    .map((p) => p.actualAmount);
  const oneOffs = ds.oneOffs
    .filter((o) => o.period === period && o.paidAt && kindOfPositionId(ds, o.positionId) === kind && oneOffPlanned(ds, o.positionId))
    .map((o) => o.amount);
  return sumMoney([...payments, ...oneOffs]);
}

// ---------------------------------------------------------------------------
// Month figures: the ONE place every amount of a month is summed
// ---------------------------------------------------------------------------

/**
 * One counted amount of a month, in integer cents. A ticked position counts with
 * what was actually debited, an open one with its plan, a skipped one not at all.
 * One-offs (Nachzahlung / Gutschrift, credits negative) count like positions.
 * Notes never count: they are text only.
 */
interface MonthEntry {
  kind: Kind;
  /** null: one-off without (existing) position or category – counted, but in no category */
  categoryId: string | null;
  cents: number;
  paid: boolean;
  /** comes out of the net salary (countsFromNet); one-offs of the old table always do */
  fromNet: boolean;
  /** what it is paid from (Position.account, else the default by kind); a one-off without position: from the salary */
  account: Account;
  /** position name (a one-off without position: its label) */
  name: string;
  /** stable key: position id (one-off: its id) and the period */
  key: string;
  /** due date in the period (YYYY-MM-DD): the due day, a one-time payment's date; null when unknown (one-offs) */
  date: string | null;
}

/** The due date of an item in its period: a one-time payment's date, else the due day of the plan; null without one. */
export function dueDateIn(plan: PlanEntry | null, period: Period): string | null {
  if (!plan) return null;
  if (plan.frequency === 'once') return plan.dueDate ?? null;
  const day = dueDayInPeriod(plan.dueDay, period);
  return day === undefined ? null : `${period}-${String(day).padStart(2, '0')}`;
}

function monthEntries(ds: Dataset, period: Period, start: MonthStart = 1): MonthEntry[] {
  const entries: MonthEntry[] = counted(dueItems(ds, period, start)).map((i) => ({
    kind: i.kind,
    categoryId: i.category.id,
    cents: toCents(i.status === 'paid' ? i.payment!.actualAmount : i.planned),
    paid: i.status === 'paid',
    fromNet: i.fromNet,
    account: accountIn(ds, i.position, i.kind, period),
    name: i.position.name,
    key: `${i.position.id}@${period}`,
    date: dueDateIn(i.plan, period),
  }));
  const cats = categoryMap(ds);
  for (const o of ds.oneOffs) {
    if (o.period !== period) continue;
    const position = o.positionId ? ds.positions.find((p) => p.id === o.positionId) : undefined;
    if (position && !isPlanned(position)) continue;
    const category = position ? cats.get(position.categoryId) : undefined;
    const kind = category?.kind ?? 'expense';
    entries.push({
      kind,
      categoryId: category?.id ?? null,
      cents: toCents(o.amount),
      paid: !!o.paidAt,
      fromNet: true,
      account: position ? accountIn(ds, position, kind, period, o) : 'girokonto',
      name: position ? `${position.name}: ${o.label}` : o.label,
      key: `${o.id}@${period}`,
      date: null,
    });
  }
  return entries;
}

export interface Tally {
  /** everything due: ticked with the actual amount, open with the plan, one-offs included */
  total: number;
  /** ticked part of `total` */
  paid: number;
  /** total − paid */
  open: number;
  /** counted positions and one-offs */
  count: number;
  paidCount: number;
  openCount: number;
}

function tally(entries: MonthEntry[]): Tally {
  const total = entries.reduce((acc, e) => acc + e.cents, 0);
  const paid = entries.reduce((acc, e) => acc + (e.paid ? e.cents : 0), 0);
  const paidCount = entries.filter((e) => e.paid).length;
  return { total: fromCents(total), paid: fromCents(paid), open: fromCents(total - paid), count: entries.length, paidCount, openCount: entries.length - paidCount };
}

export interface CategoryTally extends Tally {
  category: Category;
}

export interface MonthFigures extends Tally {
  /** paid / total, 0–1 (0 when nothing is due) */
  ratio: number;
  /** Vermögensaufbau gesamt: everything due in savings categories (ticked + open) */
  wealth: number;
  /** part of `wealth` paid from the net salary */
  wealthFromNet: number;
  /** part of `wealth` from other sources (one-time payments with the switch off); wealth = fromNet + notFromNet */
  wealthNotFromNet: number;
  /** Abzüge vom Netto = Gesamt (Fixkosten) + Vermögensaufbau vom Netto; shown with or without salary */
  deductions: number;
  netSalary: number | null;
  /** Netto − Abzüge; null without salary */
  free: number | null;
  /** Vermögensaufbau vom Netto ÷ Netto; null without salary */
  savingsRate: number | null;
  /** every category with something due this month, in category order (savings included) */
  categories: CategoryTally[];
  /** one-offs without a position (old data): part of total, in no category */
  unassigned: number;
}

/**
 * Hero, tiles and category headers of a month. Definitions:
 * Gesamt = everything due outside Vermögensaufbau · Abgebucht = its ticked part ·
 * Offen = Gesamt − Abgebucht · Vermögensaufbau = vom Netto + nicht vom Netto ·
 * Abzüge vom Netto = Gesamt + Vermögensaufbau vom Netto · Frei verfügbar = Netto − Abzüge ·
 * Sparquote = Vermögensaufbau vom Netto ÷ Netto.
 */
export function monthFigures(ds: Dataset, period: Period, start: MonthStart = 1): MonthFigures {
  const entries = monthEntries(ds, period, start);
  const expense = tally(entries.filter((e) => e.kind === 'expense'));
  const savings = entries.filter((e) => e.kind === 'savings');
  const wealthCents = savings.reduce((acc, e) => acc + e.cents, 0);
  const fromNetCents = savings.filter((e) => e.fromNet).reduce((acc, e) => acc + e.cents, 0);
  const netSalary = netSalaryForPeriod(ds, period);
  const categories = sortedCategories(ds)
    .map((category) => ({ category, ...tally(entries.filter((e) => e.categoryId === category.id)) }))
    .filter((c) => c.count > 0);
  const unassigned = entries.filter((e) => e.categoryId === null).reduce((acc, e) => acc + e.cents, 0);
  const deductionsCents = toCents(expense.total) + fromNetCents;
  return {
    ...expense,
    ratio: expense.total > 0 ? Math.min(Math.max(expense.paid / expense.total, 0), 1) : expense.count > 0 && expense.openCount === 0 ? 1 : 0,
    wealth: fromCents(wealthCents),
    wealthFromNet: fromCents(fromNetCents),
    wealthNotFromNet: fromCents(wealthCents - fromNetCents),
    deductions: fromCents(deductionsCents),
    netSalary,
    free: netSalary === null ? null : fromCents(toCents(netSalary) - deductionsCents),
    savingsRate: netSalary === null || netSalary <= 0 ? null : fromCents(fromNetCents) / netSalary,
    categories,
    unassigned: fromCents(unassigned),
  };
}

/**
 * What pays the month's Fixkosten (Gesamt): the Rücklage or directly („Direkt bezahlt“).
 * reserve + salary = Gesamt (positions „nicht eingeplant“ are in neither, see isPlanned).
 */
export interface CostSources {
  reserve: number;
  salary: number;
}

export function costSources(ds: Dataset, period: Period): CostSources {
  const sum = (a: Account) =>
    fromCents(monthEntries(ds, period).filter((e) => e.kind === 'expense' && e.account === a).reduce((acc, e) => acc + e.cents, 0));
  return { reserve: sum('fixkostenkonto'), salary: sum('girokonto') };
}

/** One thing due in a month with what pays it (Gehalts-Aufteilung). */
export interface SourceItem {
  name: string;
  amount: number;
  kind: Kind;
  account: Account;
  fromNet: boolean;
  paid: boolean;
  /** monat-ist-monat: stable key and the due date in the period (null: unknown, e.g. a one-off) */
  key: string;
  date: string | null;
}

/** Everything due in `period` (positions and one-offs, as in monthFigures) with its source. */
export function monthItems(ds: Dataset, period: Period, start: MonthStart = 1): SourceItem[] {
  return monthEntries(ds, period, start).map((e) => ({ name: e.name, amount: fromCents(e.cents), kind: e.kind, account: e.account, fromNet: e.fromNet, paid: e.paid, key: e.key, date: e.date }));
}

/** The figures of one category in a month (empty tally when nothing is due). */
export function categoryFigures(f: MonthFigures, categoryId: string): Tally {
  return f.categories.find((c) => c.category.id === categoryId) ?? { total: 0, paid: 0, open: 0, count: 0, paidCount: 0, openCount: 0 };
}

/** Ring label: rounded, 0–100, and 100 % only when everything is ticked. */
export function progressPercent(f: Pick<MonthFigures, 'ratio' | 'openCount'>): number {
  const pct = Math.min(Math.max(Math.round(f.ratio * 100), 0), 100);
  return f.openCount > 0 ? Math.min(pct, 99) : pct;
}

/**
 * „Offen“ as shown: never below € 0. An open Gutschrift can push the exact
 * `open` (Gesamt − Abgebucht) below zero; nothing is then left to pay.
 */
export function shownOpen(t: Pick<Tally, 'open'>): number {
  return Math.max(t.open, 0);
}

/** Same amount to the cent (display decisions, e.g. hide an equal Ø). */
export function sameMoney(a: number, b: number): boolean {
  return toCents(a) === toCents(b);
}

export interface PeriodProgress {
  planned: number;
  paidPlanned: number;
  paidActual: number;
  openPlanned: number;
  openCount: number;
  totalCount: number;
  ratio: number;
}

/** @deprecated older name of the hero figures; same values as monthFigures (Gesamt / Abgebucht / Offen). */
export function periodProgress(ds: Dataset, period: Period): PeriodProgress {
  const f = monthFigures(ds, period);
  return { planned: f.total, paidPlanned: f.paid, paidActual: f.paid, openPlanned: f.open, openCount: f.openCount, totalCount: f.count, ratio: f.ratio };
}

/** First month with any tick – "open from previous months" never looks further back. */
export function firstDataPeriod(ds: Dataset): Period | null {
  let first: Period | null = null;
  for (const p of ds.payments) if (!first || p.period < first) first = p.period;
  return first;
}

export interface OpenGroup {
  period: Period;
  /** open Fixkosten items of the month (the rows of the banner) */
  items: DueItem[];
  /** „offen“ as in that month's hero: Fixkosten without Vermögensaufbau, one-offs included */
  count: number;
  planned: number;
  /** open Vermögensaufbau items of the month – shown separately, never in the banner figure */
  savingsItems: DueItem[];
  savingsCount: number;
  savingsPlanned: number;
}

/**
 * „Offen aus <Monat>“: what is still open in months that are over. Only months before both the
 * shown month and today's month (local time) – a running or future month never produces a banner.
 * Count and amount per month are exactly the hero's „offen“ (monthFigures: Fixkosten without
 * Vermögensaufbau); open Vermögensaufbau is kept apart. Since the first month with data, newest first.
 */
export function openFromPrevious(ds: Dataset, period: Period, today: Period): OpenGroup[] {
  const first = firstDataPeriod(ds);
  if (!first) return [];
  const before = period < today ? period : today;
  const groups: OpenGroup[] = [];
  for (let p = addPeriods(before, -1); p >= first; p = addPeriods(p, -1)) {
    const f = monthFigures(ds, p);
    const savings = tally(monthEntries(ds, p).filter((e) => e.kind === 'savings'));
    if (f.openCount === 0 && savings.openCount === 0) continue;
    const open = dueItems(ds, p).filter((i) => i.due && i.status === 'open' && !i.unplanned);
    groups.push({
      period: p,
      items: open.filter((i) => i.kind === 'expense'),
      count: f.openCount,
      planned: shownOpen(f),
      savingsItems: open.filter((i) => i.kind === 'savings'),
      savingsCount: savings.openCount,
      savingsPlanned: shownOpen(savings),
    });
  }
  return groups;
}

export type MonthStatus = { kind: 'paid' } | { kind: 'open'; count: number } | { kind: 'none' };

/**
 * Status of a month in the month grid: „✓“ everything ticked, „n offen“ (the hero's count:
 * Fixkosten without Vermögensaufbau), nothing for a future month without ticks, a month before
 * the first month with data, or a month with nothing due.
 */
export function monthStatus(ds: Dataset, period: Period, active: Period): MonthStatus {
  const first = firstDataPeriod(ds);
  if (!first || period < first) return { kind: 'none' };
  const f = monthFigures(ds, period);
  if (f.count === 0) return { kind: 'none' };
  if (period > active && f.paidCount === 0) return { kind: 'none' };
  return f.openCount === 0 ? { kind: 'paid' } : { kind: 'open', count: f.openCount };
}

/** What a permanent delete would remove besides the position itself. */
export function positionUsage(ds: Dataset, positionId: string): { payments: number; oneOffs: number } {
  return {
    payments: ds.payments.filter((p) => p.positionId === positionId).length,
    oneOffs: ds.oneOffs.filter((o) => o.positionId === positionId).length,
  };
}

/** Positions per category (archived ones included – they move along on delete). */
export function categoryUsage(ds: Dataset, categoryId: string): number {
  return ds.positions.filter((p) => p.categoryId === categoryId).length;
}

/** Positions shown in lists: not archived, ordered by sortOrder. */
export function activePositions(ds: Dataset, categoryId?: string): Position[] {
  return sortedPositions(ds.positions).filter((p) => !p.archivedAt && (!categoryId || p.categoryId === categoryId));
}

export function archivedPositions(ds: Dataset): Position[] {
  return ds.positions.filter((p) => p.archivedAt).sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
}

/** actual − planned of one payment (0 for skipped). */
export function paymentDelta(payment: Payment): number {
  return payment.status === 'paid' ? fromCents(toCents(payment.actualAmount) - toCents(payment.plannedAmount)) : 0;
}

/** Banner amount: Σ „offen“ (hero) of the months in the banner. */
export function sumOpen(groups: OpenGroup[]): number {
  return sumMoney(groups.map((g) => g.planned));
}

/** Banner count: Σ open count (hero) of the months in the banner. */
export function countOpen(groups: OpenGroup[]): number {
  return groups.reduce((n, g) => n + g.count, 0);
}

/** The separate line „+ n Vermögensaufbau · € …“ of the banner detail. */
export function openSavings(groups: OpenGroup[]): { count: number; planned: number } {
  return { count: groups.reduce((n, g) => n + g.savingsCount, 0), planned: sumMoney(groups.map((g) => g.savingsPlanned)) };
}

/** Last `limit` payments of a position, newest first. */
export function paymentsOf(ds: Dataset, positionId: string, limit = 12): Payment[] {
  return ds.payments
    .filter((p) => p.positionId === positionId)
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Spread view: true monthly burden
// ---------------------------------------------------------------------------

export interface EquivalentFilter {
  kind?: Kind;
  /** only positions whose plan in the period is not monthly */
  nonMonthlyOnly?: boolean;
  frequency?: Frequency;
  categoryId?: string;
}

function matchingPositions(ds: Dataset, period: Period, filter: EquivalentFilter): Position[] {
  const cats = categoryMap(ds);
  return ds.positions.filter((p) => {
    const category = cats.get(p.categoryId);
    const plan = planForPeriod(p, period);
    if (!category || !plan || !isActiveInPeriod(p, period) || !isPlanned(p)) return false;
    if (filter.kind && category.kind !== filter.kind) return false;
    if (filter.nonMonthlyOnly && plan.frequency === 'monthly') return false;
    if (filter.frequency && plan.frequency !== filter.frequency) return false;
    if (filter.categoryId && p.categoryId !== filter.categoryId) return false;
    return true;
  });
}

export function sumMonthlyEquivalent(ds: Dataset, period: Period, filter: EquivalentFilter): number {
  const numerator = matchingPositions(ds, period, filter).reduce(
    (acc, p) => acc + equivalentNumerator(p, period),
    0,
  );
  return fromEquivalentNumerator(numerator);
}

/**
 * Fixed costs spread over the year = real monthly burden („Ø pro Monat“).
 * Only expense categories: Vermögensaufbau (kind 'savings') is never a fixed cost.
 */
export function fixedCostsAvg(ds: Dataset, period: Period): number {
  return sumMonthlyEquivalent(ds, period, { kind: 'expense' });
}

/** Quarterly, semiannual and annual fixed costs spread per month („davon € X nicht monatlich“). */
export function reserveNeeded(ds: Dataset, period: Period): number {
  return sumMonthlyEquivalent(ds, period, { kind: 'expense', nonMonthlyOnly: true });
}

/** Vermögensaufbau spread over the year (every category with kind 'savings'). */
export function wealthBuildingAvg(ds: Dataset, period: Period): number {
  return sumMonthlyEquivalent(ds, period, { kind: 'savings' });
}

/** Yearly cost of the matching positions (amount × due months per year). */
export function annualCost(ds: Dataset, period: Period, filter: EquivalentFilter): number {
  const numerator = matchingPositions(ds, period, filter).reduce(
    (acc, p) => acc + equivalentNumerator(p, period),
    0,
  );
  return fromCents(numerator);
}

export interface CategoryEquivalent {
  category: Category;
  monthly: number;
}

/** Monthly equivalent per category (for donut / stacked charts). */
export function equivalentByCategory(ds: Dataset, period: Period, kind: Kind = 'expense'): CategoryEquivalent[] {
  return sortedCategories(ds)
    .filter((c) => c.kind === kind)
    .map((category) => ({
      category,
      monthly: sumMonthlyEquivalent(ds, period, { categoryId: category.id }),
    }));
}

// ---------------------------------------------------------------------------
// Month close: net salary is captured per month
// ---------------------------------------------------------------------------

export function monthCloseFor(ds: Dataset, period: Period): MonthClose | undefined {
  return ds.monthClose.find((m) => m.period === period);
}

/** Net salary entered for exactly this month, or null (never 0 by default). */
export function netSalaryForPeriod(ds: Dataset, period: Period): number | null {
  return monthCloseFor(ds, period)?.netSalary ?? null;
}

/**
 * What leaves the account this month for one kind: actual amount for ticked
 * positions, plan for open ones, nothing for skipped ones, plus all one-offs of
 * the month (credits negative). Every position belongs to exactly one kind.
 */
export function expectedSpend(ds: Dataset, period: Period, kind: Kind = 'expense'): number {
  return fromCents(monthEntries(ds, period).filter((e) => e.kind === kind).reduce((acc, e) => acc + e.cents, 0));
}

/** Fixed costs due this month (expense categories only), incl. one-offs and one-time payments. */
export function fixedCosts(ds: Dataset, period: Period): number {
  return expectedSpend(ds, period, 'expense');
}

/** Vermögensaufbau due this month (every savings category), same rule as fixedCosts. */
export function wealthBuilding(ds: Dataset, period: Period): number {
  return expectedSpend(ds, period, 'savings');
}

/** Vermögensaufbau of the month paid from the net salary (wealthBuilding minus switched-off one-time payments). */
export function wealthFromNet(ds: Dataset, period: Period): number {
  return fromCents(monthEntries(ds, period).filter((e) => e.kind === 'savings' && e.fromNet).reduce((acc, e) => acc + e.cents, 0));
}

/** netSalary − fixed costs − Vermögensaufbau vom Netto for a given salary (live preview in the month close). */
export function freeAfterFixedWith(ds: Dataset, period: Period, netSalary: number): number {
  return fromCents(toCents(netSalary) - toCents(fixedCosts(ds, period)) - toCents(wealthFromNet(ds, period)));
}

/** „Frei verfügbar“: net salary − fixed costs − Vermögensaufbau vom Netto of this month. Null without salary. */
export function freeAfterFixed(ds: Dataset, period: Period): number | null {
  const salary = netSalaryForPeriod(ds, period);
  return salary === null ? null : freeAfterFixedWith(ds, period, salary);
}

/** netSalary − fixedCostsAvg − wealthBuildingAvg for a given salary. */
export function freeAfterFixedAvgWith(ds: Dataset, period: Period, netSalary: number): number {
  return fromCents(toCents(netSalary) - Math.round(fixedCostsAvg(ds, period) * 100) - Math.round(wealthBuildingAvg(ds, period) * 100));
}

/**
 * Free money of an average month („im Ø-Monat“): net salary − fixed costs spread over
 * the year − Vermögensaufbau spread over the year. One-time payments and one-offs do
 * not distort it. Null without salary.
 */
export function freeAfterFixedAvg(ds: Dataset, period: Period): number | null {
  const salary = netSalaryForPeriod(ds, period);
  return salary === null ? null : freeAfterFixedAvgWith(ds, period, salary);
}

/** actual − calculated; negative = less left than calculated. */
export function gap(actual: number | null | undefined, calculated: number | null | undefined): number | null {
  if (actual === null || actual === undefined || calculated === null || calculated === undefined) return null;
  return fromCents(toCents(actual) - toCents(calculated));
}


/**
 * Sparquote: Vermögensaufbau of the month paid from the net salary (every savings position,
 * one-time payments and one-offs included, switched-off one-time payments not) ÷ net salary.
 * Null without salary.
 */
export function savingsRate(ds: Dataset, period: Period): number | null {
  const salary = netSalaryForPeriod(ds, period);
  if (salary === null || salary <= 0) return null;
  return wealthFromNet(ds, period) / salary;
}

// ---------------------------------------------------------------------------
// Upcoming & reminders
// ---------------------------------------------------------------------------

/** Non-monthly expenses and savings due in the next `months` periods after `period`. */
export function upcomingDue(ds: Dataset, period: Period, months = 2): DueItem[] {
  const out: DueItem[] = [];
  for (let i = 1; i <= months; i++) {
    const p = addPeriods(period, i);
    out.push(...dueItems(ds, p).filter((i) => i.due && !i.unplanned && i.plan !== null && i.plan.frequency !== 'monthly'));
  }
  return out;
}

export function remindersForPeriod(ds: Dataset, period: Period): Reminder[] {
  return ds.reminders.filter((r) => r.month === monthOf(period));
}

// ---------------------------------------------------------------------------
// Optimisations
// ---------------------------------------------------------------------------

export interface PlanChange {
  position: Position;
  validFrom: Period;
  /** change date ('YYYY-MM-DD'), first of the month for older entries */
  changedOn: string;
  reason?: string;
  from: PlanEntry;
  to: PlanEntry;
  /** change of the yearly cost: negative = cheaper (optimisation), positive = increase */
  annualDelta: number;
  /** positive = saved per year */
  annualSavings: number;
  /** change of the spread monthly amount */
  monthlyDelta: number;
}

/** Every dated change of every expense position, from consecutive history entries. */
export function planChanges(ds: Dataset): PlanChange[] {
  const changes: PlanChange[] = [];
  for (const position of ds.positions) {
    if (kindOf(ds, position) !== 'expense' || !isPlanned(position)) continue;
    const history = planHistory(position);
    for (let i = 1; i < history.length; i++) {
      const from = history[i - 1]!;
      const to = history[i]!;
      if (from.frequency === 'once' || to.frequency === 'once') continue;
      const annualDelta = fromCents(planNumerator(to) - planNumerator(from));
      changes.push({
        position,
        validFrom: to.validFrom,
        changedOn: effectiveDate(to),
        reason: to.reason,
        from,
        to,
        annualDelta,
        annualSavings: -annualDelta || 0,
        monthlyDelta: fromEquivalentNumerator(planNumerator(to) - planNumerator(from)),
      });
    }
  }
  return changes.sort((a, b) => b.changedOn.localeCompare(a.changedOn) || a.position.sortOrder - b.position.sortOrder);
}

/**
 * Plan changes ("Ab wann gilt das?" / "Betrag ändern") whose validFrom lies in
 * [from, to], taken from the history itself – editing or deleting an entry
 * recalculates them. Typo corrections overwrite an entry and never count.
 * Only expense positions count; one-offs and one-time payments are never optimisations.
 */
export function annualizedSavingsFromChanges(
  ds: Dataset,
  range: { from: Period; to: Period },
): { changes: PlanChange[]; total: number } {
  const changes = planChanges(ds).filter((c) => c.validFrom >= range.from && c.validFrom <= range.to);
  return { changes, total: sumMoney(changes.map((c) => c.annualSavings)) };
}

/** One-time payments whose month has passed or that are ticked (shown under „Einmalige Zahlungen“). */
export function isOnceDone(ds: Dataset, position: Position, today: Period): boolean {
  const plan = planHistory(position)[0];
  const period = plan ? oncePeriod(plan) : null;
  if (!period) return false;
  return period < today || ds.payments.some((p) => p.positionId === position.id && p.period === period);
}

export function isOncePosition(position: Position): boolean {
  return position.history.some((e) => e.frequency === 'once');
}
