// plan-drei-antworten: the three answers of „Dein Plan“ – ① how much to set aside from this salary, ② how much of
// the Rücklage is there already and what it must still pay, ③ what is left after everything (from the month card).
// A pure view of monthPlan() and the stored data, in integer cents; monthPlan() and monthCard() stay as they are.
//
// Rücklage = money for known irregular payments (the big payments of monthPlan: not monthly, on the account).
//   angespart(z)  what monthPlan hands out of today's pot to z (BigPayment.saved, in date order) – unchanged
//   vorhanden     today's pot (MonthPlan.balance: the stored Stand + confirmed transfers − bills since), ≥ 0
//   bezahlt(z)    the actual amount when z is ticked in the month tab, else 0
//   Mehrkosten(z) max(0, bezahlt(z) − Plan(z)) of a ticked z – the pot pays it; a later rate grows by it
//   nötig bis H   Σ planned amount of the OPEN (unticked) payments due up to H, H = the last month this salary's
//                 rates still pay for (with „Gleichmäßig“: the last month of the plan)
//   zur Seite     ① of the salary's month card (transferOf), to the cent
import type { MonthStart } from './activeMonth';
import { dueDateIn, dueItems, planForPeriod } from './calc';
import { onKonto } from './fixkostenkonto';
import { monthCard, transferOf, planMonthOf } from './monthCard';
import { monthPlan, type BigPayment, type MonthPlan } from './monthPlan';
import { addPeriods } from './period';
import { formatEUR } from './format';
import { t } from './kontoTexts';
import { plannedSalary, salaryName } from './salaryMonth';
import type { KontoSettings } from '../db/settings';
import type { Dataset, Period } from './types';

const cents = (v: number) => Math.round(v * 100);

/** a line of ① „Wofür?“ */
export interface ReserveRow {
  key: string;
  name: string;
  /** the month it is due */
  period: Period;
  /** YYYY-MM-DD; null when unknown */
  date: string | null;
  /** what this salary carries for it (cents); null with „Gleichmäßig“ (no rates per payment) */
  amount: number | null;
  /** „Rate k von m“; null when it is paid at once */
  rate: { k: number; m: number } | null;
  /** the last rate (or the payment itself this month) */
  last: boolean;
  /** the rate is higher because a ticked payment cost more („€ X mehr, wegen {Name}“) */
  extra: { cents: number; because: string[] } | null;
}

/** an open irregular payment („Als Nächstes fällig“) */
export interface OpenPayment {
  key: string;
  name: string;
  period: Period;
  date: string | null;
  /** planned amount (cents) */
  amount: number;
  /** angespart(z) (cents) */
  saved: number;
}

/** an irregular payment ticked in the active period (✓ with its actual amount) */
export interface PaidPayment {
  key: string;
  name: string;
  period: Period;
  /** cents */
  actual: number;
  planned: number;
  /** max(0, actual − planned) */
  extra: number;
  /** where the extra cost went (null: none), read from ① of every salary with and without it */
  where: ExtraWhere | null;
}

/**
 * Where a ticked payment's extra cost went – the difference in ① of each salary, with and without it (monthPlan
 * and monthCard as they are): one salary carries all of it („aus dem {Monat}-Gehalt“), several share it („verteilt
 * auf n Gehälter“), or no ① rises and today's pot carries it („aus der Rücklage bezahlt“).
 */
export type ExtraWhere = { kind: 'salary'; period: Period; cents: number } | { kind: 'spread'; periods: Period[]; cents: number } | { kind: 'pot' };

export interface ReserveSummary {
  /** the salary being planned (its month) */
  salaryPeriod: Period;
  /** ① zur Seite (cents) = ① of its month card */
  toSet: number;
  /** of ①: what goes to the irregular payments (rates, due rests) – the part that fills „nötig“ */
  forIrregular: number;
  rows: ReserveRow[];
  /** ① is higher because of extra costs of ticked payments (cents; 0: not) – with „Gleichmäßig“ only here */
  extra: { cents: number; because: string[] } | null;
  /** H */
  horizon: Period;
  /** vorhanden (cents) */
  available: number;
  /** nötig bis H (cents) */
  needed: number;
  /** after this salary, everything up to H is paid */
  covered: boolean;
  /** what is still missing up to H after this salary (cents) */
  missing: number;
  /** open payments by date */
  next: OpenPayment[];
  /** ticked in the active period */
  paid: PaidPayment[];
}

/** The day of a payment (its position's plan in its month). */
function dateOf(ds: Dataset, p: Pick<BigPayment, 'positionId' | 'period'>): string | null {
  const position = p.positionId ? ds.positions.find((x) => x.id === p.positionId) : undefined;
  return position ? dueDateIn(planForPeriod(position, p.period), p.period) : null;
}

/** Ticked irregular payments of a period: positions on the account (not monthly) and their one-offs. */
export function paidIrregular(ds: Dataset, period: Period, start: MonthStart): PaidPayment[] {
  const out: PaidPayment[] = [];
  for (const i of dueItems(ds, period, start)) {
    if (!i.due || i.status !== 'paid' || !i.fromNet || i.plan?.frequency === 'monthly' || !onKonto(ds, i.position, period)) continue;
    const actual = cents(i.payment!.actualAmount);
    const planned = cents(i.payment!.plannedAmount ?? i.planned);
    out.push({ key: `${i.position.id}@${period}`, name: i.position.name, period, actual, planned, extra: Math.max(0, actual - planned), where: null });
  }
  for (const o of ds.oneOffs) {
    if (o.period !== period || !o.positionId || !o.paidAt) continue;
    const position = ds.positions.find((p) => p.id === o.positionId);
    if (!position || !onKonto(ds, position, period)) continue;
    out.push({ key: `${o.id}@${period}`, name: `${position.name}: ${o.label}`, period, actual: cents(o.amount), planned: cents(o.amount), extra: 0, where: null });
  }
  return out;
}

/** Is the payment ticked (in the month tab)? */
function ticked(ds: Dataset, p: Pick<BigPayment, 'key' | 'positionId' | 'period'>): boolean {
  if (p.positionId) return ds.payments.some((x) => x.positionId === p.positionId && x.period === p.period && x.status === 'paid');
  const id = p.key.slice(0, p.key.lastIndexOf('@'));
  return ds.oneOffs.some((o) => o.id === id && !!o.paidAt);
}

/** The same data with every ticked extra cost taken back (actual = plan): what ① would be without it. */
function withoutExtras(ds: Dataset, extras: PaidPayment[]): Dataset {
  const keys = new Set(extras.map((e) => e.key));
  return { ...ds, payments: ds.payments.map((p) => (keys.has(`${p.positionId}@${p.period}`) && p.status === 'paid' ? { ...p, actualAmount: p.plannedAmount } : p)) };
}

/** Where the extra cost of `p` went: ① of every salary of the plan with it against ① without it (only its own). */
export function extraWhere(ds: Dataset, plan: MonthPlan, p: PaidPayment, settings: KontoSettings, start: MonthStart): ExtraWhere | null {
  if (p.extra <= 0) return null;
  const without = withoutExtras(ds, [p]);
  const before = monthPlan(without, plan.current.period, settings, start, { mode: plan.mode });
  const periods = [plan.current.period, ...plan.months.map((m) => m.period)].filter((x, i, list) => list.indexOf(x) === i);
  const rises: { period: Period; cents: number }[] = [];
  for (const period of periods) {
    const d = cents(transferOf(ds, period, plan, start)) - cents(transferOf(without, period, before, start));
    if (d > 0) rises.push({ period, cents: d });
  }
  const total = rises.reduce((a, r) => a + r.cents, 0);
  if (!rises.length) return { kind: 'pot' };
  if (rises.length === 1) return { kind: 'salary', period: rises[0]!.period, cents: total };
  return { kind: 'spread', periods: rises.map((r) => r.period), cents: total };
}

/** ② under a ticked payment that cost more: „+ € X teurer · aus dem {Monat}-Gehalt | verteilt auf n Gehälter | aus der Rücklage bezahlt“ */
export function extraHint(p: PaidPayment, start: MonthStart): string {
  const betrag = formatEUR(p.extra / 100, { fixed: true });
  const w = p.where;
  if (w?.kind === 'salary') return t('plan3.have.extra.salary', { betrag, gehalt: salaryName(w.period, start) });
  if (w?.kind === 'spread') return t('plan3.have.extra.spread', { betrag, n: w.periods.length });
  return t('plan3.have.extra.pot', { betrag });
}

export interface SummaryInput {
  ds: Dataset;
  plan: MonthPlan;
  settings: KontoSettings;
  start: MonthStart;
  /** the salary being planned; default: the plan's next salary */
  salaryPeriod?: Period;
}

export function reserveSummary({ ds, plan, settings, start, salaryPeriod }: SummaryInput): ReserveSummary {
  const salary = salaryPeriod ?? plan.first.period;
  const month = planMonthOf(plan, salary);
  const toSet = cents(transferOf(ds, salary, plan, start));
  const last = plan.months[plan.months.length - 1]?.period ?? salary;
  const byKey = new Map([...plan.current.due, ...plan.payments].map((p) => [p.key, p]));
  // the extra costs of payments ticked this period (and in the salary's month, when another one)
  const paid = paidIrregular(ds, plan.current.period, start).map((p) => ({ ...p, where: extraWhere(ds, plan, p, settings, start) }));
  const extras = [...paid, ...(salary !== plan.current.period ? paidIrregular(ds, salary, start) : [])].filter((p) => p.extra > 0);
  let before: MonthPlan | null = null;
  if (extras.length) before = monthPlan(withoutExtras(ds, extras), plan.current.period, settings, start, { mode: plan.mode });
  const because = extras.map((e) => e.name);
  const beforeLines = new Map((before ? planMonthOf(before, salary)?.lines ?? [] : []).map((l) => [l.key, cents(l.amount)]));

  // ① line by line (not with „Gleichmäßig“: its standing order is not made of single payments)
  const rows: ReserveRow[] = [];
  let forIrregular = 0;
  let horizon: Period = salary;
  if (month?.lines) {
    for (const l of month.lines) {
      const amount = cents(l.amount);
      const payKey = l.kind === 'for' ? l.key.slice(0, l.key.lastIndexOf('>')) : l.key;
      const pay = byKey.get(payKey);
      if (amount <= 0) continue;
      if (pay) {
        forIrregular += amount;
        if (l.period > horizon) horizon = l.period;
      }
      let rate: ReserveRow['rate'] = null;
      if (pay && (pay.mode === 'spread' || pay.mode === 'range') && pay.start && pay.rates > 1) {
        const k = monthsBetween(pay.start, salary) + 1;
        if (k >= 1 && k <= pay.rates) rate = { k, m: pay.rates };
      }
      const was = beforeLines.get(l.key);
      const more = before && was !== undefined ? amount - was : before && was === undefined && pay ? amount : 0;
      rows.push({
        key: l.key,
        name: l.name,
        period: l.period,
        date: pay ? dateOf(ds, pay) : null,
        amount,
        rate,
        last: !!pay && (rate ? rate.k === rate.m : pay.mode === 'once' || l.period === salary),
        extra: more > 0 ? { cents: more, because } : null,
      });
    }
  } else {
    // „Gleichmäßig“: the same amount every month for everything due within the plan
    horizon = last;
    const monthly = month ? cents(month.bills) - month.due.reduce((a, p) => a + cents(p.amount), 0) : 0;
    forIrregular = Math.max(0, toSet - Math.max(0, monthly));
    for (const p of plan.payments) {
      if (p.period > horizon || ticked(ds, p)) continue;
      rows.push({ key: p.key, name: p.name, period: p.period, date: dateOf(ds, p), amount: null, rate: null, last: false, extra: null });
    }
  }
  const beforeToSet = before ? cents(transferOf(ds, salary, before, start)) : toSet;
  const extraTotal = toSet - beforeToSet;

  // the payments still open: the plan's, and – when the plan already starts with the next salary – those of this period
  const thisPeriod = plan.current.period !== plan.first.period ? plan.current.due : [];
  const all = [...thisPeriod, ...plan.payments].filter((p, i, list) => list.findIndex((x) => x.key === p.key) === i);
  const open = all.filter((p) => !ticked(ds, p));
  const next: OpenPayment[] = open
    .map((p) => ({ key: p.key, name: p.name, period: p.period, date: dateOf(ds, p), amount: cents(p.amount), saved: cents(p.saved) }))
    .sort((a, b) => (a.date ?? `${a.period}-99`).localeCompare(b.date ?? `${b.period}-99`) || b.amount - a.amount);
  const available = Math.max(0, cents(plan.balance));
  // „nötig“ and H count only the plan's payments (from the salary being planned on): those of the running period
  // were paid for by its transfer already – they are shown, not counted against the pot
  const planKeys = new Set(plan.payments.map((p) => p.key));
  const counted = next.filter((p) => planKeys.has(p.key));
  if (!month?.lines) {
    // „Gleichmäßig“: one rate does not pay a payment of its own – H is how far today's pot and this salary reach
    // (every payment of a month paid in full); not even the first month: that month, with what is missing
    let have = available + forIrregular;
    let reached: Period | null = null;
    for (const period of [...new Set(counted.map((p) => p.period))].sort()) {
      const sum = counted.filter((p) => p.period === period).reduce((a, p) => a + p.amount, 0);
      if (sum > have) {
        if (reached === null) reached = period;
        break;
      }
      have -= sum;
      reached = period;
    }
    horizon = reached ?? salary;
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i]!.period > horizon) rows.splice(i, 1);
  }
  const needed = counted.filter((p) => p.period <= horizon).reduce((a, p) => a + p.amount, 0);
  const missing = Math.max(0, needed - available - forIrregular);
  return {
    salaryPeriod: salary,
    toSet,
    forIrregular,
    rows,
    extra: extraTotal > 0 ? { cents: extraTotal, because } : null,
    horizon,
    available,
    needed,
    covered: missing === 0,
    missing,
    next,
    paid,
  };
}

/** months from a to b (b − a) */
function monthsBetween(a: Period, b: Period): number {
  const [ya, ma] = a.split('-').map(Number) as [number, number];
  const [yb, mb] = b.split('-').map(Number) as [number, number];
  return (yb - ya) * 12 + (mb - ma);
}

/** ③ „Übrig nach allem“: the Überschuss of the active month and the two after it, from their month cards. */
export interface LeftMonth {
  period: Period;
  /** net salary (euros); null without one */
  salary: number | null;
  /** planned, not entered */
  estimated: boolean;
  /** the card's Überschuss (cents); null without a salary */
  left: number | null;
}

export function leftMonths(ds: Dataset, plan: MonthPlan, start: MonthStart, count = 3): LeftMonth[] {
  const out: LeftMonth[] = [];
  for (let i = 0; i < count; i++) {
    const period = addPeriods(plan.current.period, i);
    const card = monthCard(ds, period, plan, start);
    const { source } = plannedSalary(ds, period, plan.planSalary);
    out.push({ period, salary: card.salary.value, estimated: source === 'plan' || source === 'last', left: card.left === null ? null : cents(card.left) });
  }
  return out;
}
