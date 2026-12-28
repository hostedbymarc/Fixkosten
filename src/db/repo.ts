import Dexie from 'dexie';
import { format } from 'date-fns';
import { localToday } from '../lib/activeMonth';
import { noteTick } from '../lib/tickSignal';
import { archivedPeriod, compareEntries, currentPlan, entryKey, planForPeriod, planHistory, standardPaidFrom } from '../lib/calc';
import { defaultAccount } from './migrations';
import { addPeriods, periodLabel } from '../lib/period';
import type {
  Account,
  Category,
  ChangeLog,
  Dataset,
  Kind,
  MonthClose,
  OneOff,
  PaidFrom,
  Payment,
  Period,
  PlanEntry,
  Position,
} from '../lib/types';
import type { FixkostenDB } from './db';
import { bookTick, rebookTick, restoreTick, unbookTick } from './kontoActions';
import type { CushionMove } from './settings';

export function newId(): string {
  return crypto.randomUUID();
}

export class RepoError extends Error {}

export async function loadDataset(db: FixkostenDB): Promise<Dataset> {
  const [categories, positions, payments, oneOffs, monthClose, reminders, changeLog] = await Promise.all([
    db.categories.toArray(),
    db.positions.toArray(),
    db.payments.toArray(),
    db.oneOffs.toArray(),
    db.monthClose.toArray(),
    db.reminders.toArray(),
    db.changeLog.toArray(),
  ]);
  return { categories, positions, payments, oneOffs, monthClose, reminders, changeLog };
}

function log(entry: Omit<ChangeLog, 'id' | 'at'>): ChangeLog {
  return { id: newId(), at: new Date().toISOString(), ...entry };
}

const trimmed = (text: string | undefined) => (text?.trim() ? text.trim() : undefined);

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

/**
 * polster-haken-rueckgaengig: a tick and – with „Geht in den Polster“ – its Polster move, always in ONE transaction.
 * `cushionMove`: what this very call booked or took out (never stored on the payment).
 */
export type Tick = Payment & { cushionMove?: CushionMove };
const tickTables = (db: FixkostenDB) => [db.positions, db.payments, db.categories, db.meta];

/** The move of a tick just set, when its position goes into the Polster (Vermögensaufbau only). */
async function bookPaid(db: FixkostenDB, payment: Payment): Promise<Tick> {
  const position = await db.positions.get(payment.positionId);
  if (!position?.toCushion || (await db.categories.get(position.categoryId))?.kind !== 'savings') return payment;
  const move = await bookTick(db, { positionId: position.id, period: payment.period, name: position.name }, payment.actualAmount);
  return move ? { ...payment, cushionMove: move } : payment;
}

/** The amount of a tick changed: its move follows. From 0 the tick had no move yet: it gets one now. */
async function amountChanged(db: FixkostenDB, before: Payment, actualAmount: number): Promise<void> {
  if (before.status !== 'paid') return;
  if (await rebookTick(db, before, actualAmount)) return;
  if (Math.round(before.actualAmount * 100) === 0) await bookPaid(db, { ...before, actualAmount });
}

async function addPayment(db: FixkostenDB, payment: Payment): Promise<Payment> {
  try {
    await db.payments.add(payment);
    return payment;
  } catch (err) {
    // double tap: the unique [positionId+period] index already holds an entry
    if (err instanceof Dexie.ConstraintError) {
      return (await db.payments.where({ positionId: payment.positionId, period: payment.period }).first())!;
    }
    throw err;
  }
}

/**
 * One tap on the circle: paid with the planned amount (`actual`: with this amount and note, „Als bezahlt speichern“).
 * Idempotent; turns a skipped entry into a tick.
 */
export async function markPaid(
  db: FixkostenDB,
  positionId: string,
  period: Period,
  plannedAmount: number,
  actual?: Pick<Payment, 'actualAmount'> & { note?: string },
): Promise<Tick> {
  noteTick();
  return db.transaction('rw', tickTables(db), async () => {
    const note = trimmed(actual?.note);
    const given = actual ? { actualAmount: actual.actualAmount, ...(note ? { note } : {}) } : {};
    const existing = await db.payments.where({ positionId, period }).first();
    if (existing?.status === 'paid') return existing;
    if (existing) {
      const paid: Payment = { ...existing, status: 'paid', actualAmount: existing.plannedAmount, paidAt: new Date().toISOString(), ...given };
      await db.payments.put(paid);
      return bookPaid(db, paid);
    }
    // rücklage-quelle-und-ring: „Bezahlt aus“ chosen before the tick goes onto the payment
    const chosen = (await db.positions.get(positionId))?.paidFromIn?.[period];
    const payment = await addPayment(db, {
      id: newId(),
      positionId,
      period,
      status: 'paid',
      plannedAmount,
      actualAmount: plannedAmount,
      paidAt: new Date().toISOString(),
      ...(chosen ? { paidFrom: chosen } : {}),
      ...given,
    });
    return bookPaid(db, payment);
  });
}

/**
 * rücklage-quelle-und-ring: „Bezahlt aus“ for ONE month of a position. `null` (or the position's own setting)
 * goes back to the standard: the field is removed, so the numbers are exactly the ones before. Stored on the
 * month's payment and – for a month not ticked yet – on the position (the tick copies it).
 */
export async function setPaidFrom(db: FixkostenDB, positionId: string, period: Period, paidFrom: PaidFrom | null): Promise<void> {
  await db.transaction('rw', db.positions, db.payments, db.categories, async () => {
    const position = await db.positions.get(positionId);
    if (!position) throw new RepoError('Diese Position gibt es nicht mehr.');
    const kind = (await db.categories.get(position.categoryId))?.kind ?? 'expense';
    const value = paidFrom && paidFrom !== standardPaidFrom(position.account ?? defaultAccount(kind)) ? paidFrom : null;
    const months = { ...(position.paidFromIn ?? {}) };
    if (value) months[period] = value;
    else delete months[period];
    await db.positions.where('id').equals(positionId).modify((p) => {
      if (Object.keys(months).length > 0) p.paidFromIn = months;
      else delete p.paidFromIn;
    });
    await db.payments.where({ positionId, period }).modify((p) => {
      if (value) p.paidFrom = value;
      else delete p.paidFrom;
    });
  });
}

/**
 * aufraeumen-1, F: „Bezahlt aus“ with „Ab {Monat}“ – the position's standard source from `period` on. Earlier months
 * never change: each of them without its own choice first gets the old standard as its own value (paidFromIn), then the
 * position's account switches (Rücklage → Fixkostenkonto, Direkt → Girokonto). From `period` on there are no own
 * values any more (position and ticks). A Vermögensaufbau position or one „nicht eingeplant“ keeps its account: then
 * the choice holds for this month only, as with „Nur {Monat}“.
 */
export async function setPaidFromFrom(db: FixkostenDB, positionId: string, period: Period, paidFrom: PaidFrom): Promise<void> {
  const position = await db.positions.get(positionId);
  if (!position) throw new RepoError('Diese Position gibt es nicht mehr.');
  const kind = (await db.categories.get(position.categoryId))?.kind ?? 'expense';
  const base = position.account ?? defaultAccount(kind);
  if (kind === 'savings' || base === 'spielgeld') return setPaidFrom(db, positionId, period, paidFrom);
  await db.transaction('rw', db.positions, db.payments, db.changeLog, async () => {
    const before = standardPaidFrom(base);
    const months: Partial<Record<Period, PaidFrom>> = {};
    for (const [p, v] of Object.entries(position.paidFromIn ?? {})) if (p < period && v) months[p] = v;
    const payments = await db.payments.where('positionId').equals(positionId).toArray();
    if (paidFrom !== before) {
      const own = new Set(payments.filter((x) => x.paidFrom).map((x) => x.period));
      const first = [position.history[0]?.validFrom, ...payments.map((x) => x.period), position.createdAt.slice(0, 7)].filter((p): p is Period => !!p).sort()[0] ?? period;
      for (let p = first, n = 0; p < period && n < 600; p = addPeriods(p, 1), n++) if (months[p] === undefined && !own.has(p)) months[p] = before;
    }
    const account: Account = paidFrom === 'reserve' ? 'fixkostenkonto' : 'girokonto';
    await db.positions.where('id').equals(positionId).modify((x) => {
      if (Object.keys(months).length > 0) x.paidFromIn = months;
      else delete x.paidFromIn;
      x.account = account;
    });
    if (account !== base) await db.changeLog.add(log({ positionId, type: 'edited', from: { account: base }, to: { account } }));
    await db.payments
      .where('positionId')
      .equals(positionId)
      .filter((x) => x.period >= period && !!x.paidFrom)
      .modify((x) => {
        delete x.paidFrom;
      });
  });
}

/** rücklage-quelle-und-ring: „Bezahlt aus“ of a one-off; `null` = as the month of its position. */
export async function setOneOffPaidFrom(db: FixkostenDB, id: string, paidFrom: PaidFrom | null): Promise<void> {
  await db.oneOffs.where('id').equals(id).modify((o) => {
    if (paidFrom) o.paidFrom = paidFrom;
    else delete o.paidFrom;
  });
}

/** "Entfallen": the payment did not happen; counts nowhere as spending. */
export async function markSkipped(
  db: FixkostenDB,
  positionId: string,
  period: Period,
  plannedAmount: number,
): Promise<Payment> {
  noteTick();
  const existing = await db.payments.where({ positionId, period }).first();
  if (existing) return existing;
  return addPayment(db, {
    id: newId(),
    positionId,
    period,
    status: 'skipped',
    plannedAmount,
    actualAmount: 0,
    paidAt: new Date().toISOString(),
  });
}

export async function updatePayment(
  db: FixkostenDB,
  id: string,
  changes: Pick<Payment, 'actualAmount'> & { note?: string },
): Promise<void> {
  await db.transaction('rw', tickTables(db), async () => {
    const before = await db.payments.get(id);
    await db.payments.update(id, { actualAmount: changes.actualAmount, note: trimmed(changes.note) });
    if (before) await amountChanged(db, before, changes.actualAmount);
  });
}

/** Removes a tick (and its Polster move) and returns it so the caller can offer undo. */
export async function removePayment(db: FixkostenDB, id: string): Promise<Tick | undefined> {
  return db.transaction('rw', tickTables(db), async () => {
    const payment = await db.payments.get(id);
    if (!payment) return undefined;
    await db.payments.delete(id);
    const move = await unbookTick(db, payment);
    return move ? { ...payment, cushionMove: move } : payment;
  });
}

/** „Rückgängig“: the tick as it was; its Polster move only when removing it took one out. */
export async function restorePayment(db: FixkostenDB, removed: Tick): Promise<void> {
  noteTick();
  const { cushionMove, ...payment } = removed;
  await db.transaction('rw', tickTables(db), async () => {
    await db.payments.put(payment);
    if (cushionMove) await restoreTick(db, cushionMove);
  });
}

// ---------------------------------------------------------------------------
// Month close
// ---------------------------------------------------------------------------

export interface MonthCloseInput {
  netSalary?: number;
}

/** Longest month note (characters). */
export const NOTE_MAX = 2000;

async function putMonthClose(db: FixkostenDB, period: Period, close: Omit<MonthClose, 'period' | 'updatedAt'>) {
  if (close.netSalary === undefined && close.freeActual === undefined && close.note === undefined) {
    await db.monthClose.delete(period);
    return;
  }
  await db.monthClose.put({ period, ...close, updatedAt: new Date().toISOString() });
}

/**
 * Saves the net salary of the month. Note and a legacy `freeActual` (no longer asked for,
 * still kept and exported) stay untouched. An entirely empty close is removed.
 */
export async function saveMonthClose(db: FixkostenDB, period: Period, input: MonthCloseInput): Promise<void> {
  await db.transaction('rw', db.monthClose, async () => {
    const current = await db.monthClose.get(period);
    await putMonthClose(db, period, { netSalary: input.netSalary, freeActual: current?.freeActual, note: current?.note });
  });
}

/**
 * Saves the note of a month (one per month, inside MonthClose). Salary and free money stay
 * untouched – a note alone never creates a salary. Empty text removes the note.
 */
export async function saveMonthNote(db: FixkostenDB, period: Period, text: string): Promise<void> {
  if (text.length > NOTE_MAX) throw new RepoError(`Die Notiz darf höchstens ${NOTE_MAX} Zeichen haben.`);
  await db.transaction('rw', db.monthClose, async () => {
    const current = await db.monthClose.get(period);
    const note = text.trim() === '' ? undefined : text.replace(/\s+$/, '');
    if ((current?.note ?? undefined) === note) return;
    await putMonthClose(db, period, { netSalary: current?.netSalary, freeActual: current?.freeActual, note });
  });
}

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

export type PlanInput = Omit<PlanEntry, 'validFrom'>;

export interface PositionDraft {
  name: string;
  categoryId: string;
  note?: string;
  plan: PlanInput;
  /** switch „Von ‚Frei verfügbar‘ abziehen“ (one-time payments in Vermögensaufbau); missing = on */
  fromNet?: boolean;
  /** paying account (schema v5); missing = default by category kind */
  account?: Account;
  /** „Geht in den Polster“ (Vermögensaufbau only); missing = off */
  toCushion?: boolean;
}

/** Only an explicit „off“ is stored; „on“ is the default and leaves no field behind. */
function storedFromNet(value: boolean | undefined): false | undefined {
  return value === false ? false : undefined;
}

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isIsoDate(value: string | undefined): value is string {
  if (!value || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y!, m! - 1, d!);
  return date.getFullYear() === y && date.getMonth() === m! - 1 && date.getDate() === d;
}

/** Schedule fields only (no history metadata); 'once' derives month and day from the due date. */
function normalizePlan(plan: PlanInput): PlanInput {
  if (plan.frequency === 'once') {
    if (!isIsoDate(plan.dueDate)) throw new RepoError('Bitte ein gültiges Fälligkeitsdatum wählen.');
    return {
      amount: Math.round(plan.amount * 100) / 100,
      frequency: 'once',
      dueMonths: [Number(plan.dueDate.slice(5, 7))],
      dueDay: Number(plan.dueDate.slice(8, 10)),
      dueDate: plan.dueDate,
    };
  }
  const out: PlanInput = {
    amount: Math.round(plan.amount * 100) / 100,
    frequency: plan.frequency,
    dueMonths:
      plan.frequency === 'monthly'
        ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
        : [...new Set(plan.dueMonths)].sort((a, b) => a - b),
  };
  if (plan.dueDay !== undefined) out.dueDay = plan.dueDay;
  return out;
}

/** Schedule part of an entry, without amount and history metadata. */
function scheduleOf(entry: PlanEntry): Omit<PlanInput, 'amount'> {
  const out: Omit<PlanInput, 'amount'> = { frequency: entry.frequency, dueMonths: [...entry.dueMonths] };
  if (entry.dueDay !== undefined) out.dueDay = entry.dueDay;
  return out;
}

/** New position from `validFrom`; a one-time payment starts in the month of its due date. */
export async function createPosition(db: FixkostenDB, draft: PositionDraft, startPeriod: Period): Promise<string> {
  const plan = normalizePlan(draft.plan);
  const validFrom = plan.frequency === 'once' ? plan.dueDate!.slice(0, 7) : startPeriod;
  return db.transaction('rw', db.positions, db.changeLog, async () => {
    const last = await db.positions.orderBy('sortOrder').last();
    const position: Position = {
      id: newId(),
      name: draft.name.trim(),
      categoryId: draft.categoryId,
      note: trimmed(draft.note),
      history: [{ validFrom, ...plan }],
      createdAt: new Date().toISOString(),
      sortOrder: (last?.sortOrder ?? -1) + 1,
      ...(storedFromNet(draft.fromNet) === false ? { fromNet: false } : {}),
      ...(draft.account ? { account: draft.account } : {}),
      ...(draft.toCushion ? { toCushion: true } : {}),
    };
    await db.positions.add(position);
    await db.changeLog.add(log({ positionId: position.id, type: 'created', validFrom, to: position.history[0] }));
    return position.id;
  });
}

/** Name, category and note change without a question. */
export async function updatePositionInfo(
  db: FixkostenDB,
  id: string,
  info: { name: string; categoryId: string; note?: string; fromNet?: boolean; toCushion?: boolean },
): Promise<void> {
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const next = { name: info.name.trim(), categoryId: info.categoryId, note: trimmed(info.note), fromNet: storedFromNet(info.fromNet), toCushion: info.toCushion || undefined };
    const before = { name: position.name, categoryId: position.categoryId, note: position.note, fromNet: storedFromNet(position.fromNet), toCushion: position.toCushion };
    if (before.name === next.name && before.categoryId === next.categoryId && before.note === next.note && before.fromNet === next.fromNet && before.toCushion === next.toCushion) return;
    // undefined removes the field: „on“ is stored as no field at all
    await db.positions.update(id, next);
    await db.changeLog.add(log({ positionId: id, type: 'edited', from: before, to: next }));
  });
}

/** Paying account (Fixkostenkonto / Girokonto); logged as 'edited' when it changes. */
export async function setPositionAccount(db: FixkostenDB, id: string, account: Account): Promise<void> {
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    if (position.account === account) return;
    await db.positions.update(id, { account });
    await db.changeLog.add(log({ positionId: id, type: 'edited', from: { account: position.account }, to: { account } }));
  });
}

export type PlanChangeMode = { type: 'from'; validFrom: Period } | { type: 'correct' } | { type: 'once' };

/**
 * Changes amount or schedule.
 * - 'from': new history entry from `validFrom` (+ ChangeLog 'amount' = optimisation/increase).
 *   Earlier months keep their plan.
 * - 'correct': overwrites the entry valid in `today` (typo). Logged as 'corrected',
 *   which never counts as an optimisation; ChangeLog entries that reference the
 *   corrected entry are fixed so later savings stay right.
 * Ticked months never change: they keep their payment snapshot.
 */
export async function changePlan(
  db: FixkostenDB,
  id: string,
  input: PlanInput,
  mode: PlanChangeMode,
  today: Period,
): Promise<void> {
  const plan = normalizePlan(input);
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');

    if (mode.type === 'once') {
      // a one-time payment has exactly one entry: amount and date are simply overwritten
      const before = planHistory(position)[0]!;
      const entry: PlanEntry = { validFrom: plan.dueDate!.slice(0, 7), ...plan };
      await db.positions.update(id, { history: [entry] });
      await db.changeLog.add(log({ positionId: id, type: 'corrected', validFrom: entry.validFrom, from: before, to: entry }));
      return;
    }

    if (mode.type === 'from') {
      const before = planForPeriod(position, mode.validFrom) ?? currentPlan(position, mode.validFrom)!;
      const entry: PlanEntry = {
        validFrom: mode.validFrom,
        ...plan,
        changedOn: `${mode.validFrom}-01`,
        recordedAt: new Date().toISOString(),
      };
      const history = [...position.history.filter((e) => entryKey(e) !== entryKey(entry)), entry].sort(compareEntries);
      await db.positions.update(id, { history });
      await db.changeLog.add(log({ positionId: id, type: 'amount', validFrom: mode.validFrom, from: before, to: entry }));
      return;
    }

    const target = planForPeriod(position, today) ?? currentPlan(position, today)!;
    // keeps date, reason and recordedAt: a typo is not a new change
    const corrected: PlanEntry = { ...target, ...plan };
    const history = position.history.map((e) => (e === target ? corrected : e));
    await db.positions.update(id, { history });
    await db.changeLog
      .where('positionId')
      .equals(id)
      .modify((entry) => {
        if (entry.type !== 'amount' && entry.type !== 'created') return;
        if ((entry.to as PlanEntry | undefined)?.validFrom === target.validFrom) entry.to = corrected;
        if ((entry.from as PlanEntry | undefined)?.validFrom === target.validFrom) entry.from = corrected;
      });
    await db.changeLog.add(
      log({ positionId: id, type: 'corrected', validFrom: target.validFrom, from: target, to: corrected }),
    );
  });
}

export interface AmountChangeInput {
  amount: number;
  /** 'YYYY-MM-DD'; the new amount applies from the month of this date */
  changedOn: string;
  reason?: string;
}

function validateChange(position: Position, input: AmountChangeInput, ignore?: PlanEntry): PlanEntry[] {
  if (!(input.amount > 0)) throw new RepoError('Der Betrag muss größer als 0 sein.');
  if (!isIsoDate(input.changedOn)) throw new RepoError('Bitte ein gültiges Datum wählen.');
  const history = planHistory(position);
  const first = history[0]!;
  if (first.frequency === 'once') throw new RepoError('Bei einmaligen Zahlungen einfach den Betrag bearbeiten.');
  if (input.changedOn.slice(0, 7) < first.validFrom) {
    throw new RepoError(`Das Datum liegt vor dem Beginn der Position (${periodLabel(first.validFrom)}).`);
  }
  const others = history.filter((e) => e !== ignore);
  if (others.some((e) => e.changedOn === input.changedOn)) {
    throw new RepoError('Für dieses Datum gibt es schon eine Änderung – bitte diese bearbeiten.');
  }
  return others;
}

/**
 * „Betrag ändern“: new amount from the month of `changedOn` (past or future).
 * The schedule stays as it was in that month. Ticks keep their payment; months
 * ticked before this change was entered show the new plan (see calc).
 */
export async function changeAmount(db: FixkostenDB, id: string, input: AmountChangeInput): Promise<PlanEntry> {
  return db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const others = validateChange(position, input);
    const validFrom = input.changedOn.slice(0, 7);
    const before = planForPeriod(position, validFrom) ?? currentPlan(position, validFrom)!;
    const entry: PlanEntry = {
      validFrom,
      amount: Math.round(input.amount * 100) / 100,
      ...scheduleOf(before),
      changedOn: input.changedOn,
      recordedAt: new Date().toISOString(),
    };
    const reason = trimmed(input.reason);
    if (reason) entry.reason = reason;
    await db.positions.update(id, { history: [...others, entry].sort(compareEntries) });
    await db.changeLog.add(log({ positionId: id, type: 'amount', validFrom, from: before, to: entry }));
    return entry;
  });
}

/**
 * polster-feinschliff, „Betrag für {Monat}“: the amount of a recurring position in `period` – „Nur {Monat}“ (`only`:
 * from the next month on the amount it had) or „Ab {Monat}“ (`from`: a new history entry from this month, as „Betrag
 * ändern“). A change already in this month is replaced; the start entry keeps its month. Ticked in this month already: the
 * tick takes the new amount as well (the amount of this month is what was asked for); other months keep their ticks.
 */
export async function setMonthAmount(db: FixkostenDB, id: string, period: Period, amount: number, scope: 'only' | 'from'): Promise<void> {
  if (!(amount > 0)) throw new RepoError('Der Betrag muss größer als 0 sein.');
  await db.transaction('rw', [...tickTables(db), db.changeLog], async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const history = planHistory(position);
    const first = history[0]!;
    if (first.frequency === 'once') throw new RepoError('Bei einmaligen Zahlungen einfach den Betrag bearbeiten.');
    const before = planForPeriod(position, period) ?? currentPlan(position, period)!;
    const next = addPeriods(period, 1);
    const after = planForPeriod(position, next) ?? before;
    const recordedAt = new Date().toISOString();
    const value = Math.round(amount * 100) / 100;
    let list = history;
    if (first.validFrom >= period) {
      // the position starts in this month (or later): its start entry carries the amount
      list = list.map((e) => (e === first ? { ...e, amount: value } : e)).filter((e) => e === first || e.validFrom !== period);
    } else {
      list = [...list.filter((e) => e.validFrom !== period), { validFrom: period, amount: value, ...scheduleOf(before), changedOn: `${period}-01`, recordedAt }];
    }
    if (scope === 'only' && !list.some((e) => e.validFrom === next)) {
      list = [...list, { validFrom: next, amount: after.amount, ...scheduleOf(after), changedOn: `${next}-01`, recordedAt }];
    }
    await db.positions.update(id, { history: list.sort(compareEntries) });
    await db.changeLog.add(log({ positionId: id, type: 'amount', validFrom: period, from: before, to: { ...before, amount: value } }));
    const paid = (await db.payments.where('positionId').equals(id).toArray()).filter((p) => p.period === period && p.status === 'paid');
    for (const p of paid) {
      await db.payments.update(p.id, { actualAmount: value, plannedAmount: value });
      await amountChanged(db, p, value);
    }
  });
}

/**
 * Edits one history entry. The first entry (start of the position) keeps its
 * month; only amount and reason change.
 */
export async function updatePlanEntry(db: FixkostenDB, id: string, key: string, input: AmountChangeInput): Promise<void> {
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const history = planHistory(position);
    const target = history.find((e) => entryKey(e) === key);
    if (!target) throw new RepoError('Eintrag nicht gefunden.');
    const reason = trimmed(input.reason);
    let next: PlanEntry;
    if (target === history[0]) {
      if (!(input.amount > 0)) throw new RepoError('Der Betrag muss größer als 0 sein.');
      next = { ...target, amount: Math.round(input.amount * 100) / 100 };
    } else {
      validateChange(position, input, target);
      next = {
        ...target,
        validFrom: input.changedOn.slice(0, 7),
        amount: Math.round(input.amount * 100) / 100,
        changedOn: input.changedOn,
        recordedAt: new Date().toISOString(),
      };
    }
    if (reason) next.reason = reason;
    else delete next.reason;
    await db.positions.update(id, { history: history.map((e) => (e === target ? next : e)).sort(compareEntries) });
    await db.changeLog.add(log({ positionId: id, type: 'corrected', validFrom: next.validFrom, from: target, to: next }));
  });
}

/** Deletes a change from the history (never the first entry); returns it for undo. */
export async function deletePlanEntry(db: FixkostenDB, id: string, key: string): Promise<PlanEntry> {
  return db.transaction('rw', db.positions, async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const history = planHistory(position);
    const index = history.findIndex((e) => entryKey(e) === key);
    if (index < 0) throw new RepoError('Eintrag nicht gefunden.');
    if (index === 0) throw new RepoError('Der erste Eintrag kann nicht gelöscht werden.');
    const [removed] = history.splice(index, 1);
    await db.positions.update(id, { history });
    return removed!;
  });
}

export async function restorePlanEntry(db: FixkostenDB, id: string, entry: PlanEntry): Promise<void> {
  await db.transaction('rw', db.positions, async () => {
    const position = await db.positions.get(id);
    if (!position) return;
    const history = [...position.history.filter((e) => entryKey(e) !== entryKey(entry)), entry].sort(compareEntries);
    await db.positions.update(id, { history });
  });
}

/** Local calendar date, so the archive month never shifts at midnight UTC. */
function localDate(): string {
  return format(localToday(), 'yyyy-MM-dd');
}

export interface ArchiveUndo {
  positionId: string;
  logId: string;
}

/** Archives from the current month on. A tick in this month keeps it visible there. */
export async function archivePosition(db: FixkostenDB, id: string): Promise<ArchiveUndo> {
  return db.transaction('rw', db.positions, db.changeLog, async () => {
    const entry = log({ positionId: id, type: 'archived' });
    await db.positions.update(id, { archivedAt: localDate() });
    await db.changeLog.add(entry);
    return { positionId: id, logId: entry.id };
  });
}

/** Undo right after archiving: as if it never happened. */
export async function undoArchive(db: FixkostenDB, undo: ArchiveUndo): Promise<void> {
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    await db.positions
      .where('id')
      .equals(undo.positionId)
      .modify((p) => {
        delete p.archivedAt;
      });
    await db.changeLog.delete(undo.logId);
  });
}

/** Restore from the archive, active again from `today`; the months in between stay empty. */
export async function restorePosition(db: FixkostenDB, id: string, today: Period): Promise<void> {
  await db.transaction('rw', db.positions, db.changeLog, async () => {
    const position = await db.positions.get(id);
    const archived = position && archivedPeriod(position);
    if (!position || !archived) return;
    const lastPaused = addPeriods(today, -1);
    const pauses = [...(position.pauses ?? [])];
    if (archived <= lastPaused) pauses.push({ from: archived, to: lastPaused });
    await db.positions
      .where('id')
      .equals(id)
      .modify((p) => {
        delete p.archivedAt;
        p.pauses = pauses;
      });
    await db.changeLog.add(log({ positionId: id, type: 'restored', validFrom: today }));
  });
}

/** Deletes a position for good, including its payments, one-offs and history. */
export async function deletePositionPermanently(db: FixkostenDB, id: string): Promise<void> {
  await db.transaction('rw', [db.positions, db.payments, db.oneOffs, db.changeLog], async () => {
    await db.payments.where('positionId').equals(id).delete();
    await db.oneOffs.where('positionId').equals(id).delete();
    await db.changeLog.where('positionId').equals(id).delete();
    await db.positions.delete(id);
  });
}

export interface DeletedPosition {
  position: Position;
  payments: Payment[];
  oneOffs: OneOff[];
  changeLog: ChangeLog[];
}

/** Deletes a position with everything attached and returns it, so the caller can offer undo. */
export async function deletePositionForUndo(db: FixkostenDB, id: string): Promise<DeletedPosition> {
  return db.transaction('rw', [db.positions, db.payments, db.oneOffs, db.changeLog], async () => {
    const position = await db.positions.get(id);
    if (!position) throw new RepoError('Position nicht gefunden.');
    const deleted: DeletedPosition = {
      position,
      payments: await db.payments.where('positionId').equals(id).toArray(),
      oneOffs: await db.oneOffs.where('positionId').equals(id).toArray(),
      changeLog: await db.changeLog.where('positionId').equals(id).toArray(),
    };
    await db.payments.where('positionId').equals(id).delete();
    await db.oneOffs.where('positionId').equals(id).delete();
    await db.changeLog.where('positionId').equals(id).delete();
    await db.positions.delete(id);
    return deleted;
  });
}

export async function restoreDeletedPosition(db: FixkostenDB, deleted: DeletedPosition): Promise<void> {
  await db.transaction('rw', [db.positions, db.payments, db.oneOffs, db.changeLog], async () => {
    await db.positions.put(deleted.position);
    await db.payments.bulkPut(deleted.payments);
    await db.oneOffs.bulkPut(deleted.oneOffs);
    await db.changeLog.bulkPut(deleted.changeLog);
  });
}

/**
 * New order of the positions of one category. Reuses their existing sortOrder
 * slots so positions of other categories are untouched.
 */
export async function reorderPositions(db: FixkostenDB, orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.positions, async () => {
    const positions = await db.positions.bulkGet(orderedIds);
    const slots = positions.map((p) => p!.sortOrder).sort((a, b) => a - b);
    await Promise.all(orderedIds.map((id, i) => db.positions.update(id, { sortOrder: slots[i]! })));
  });
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export interface CategoryDraft {
  name: string;
  color: string;
  kind: Kind;
}

async function assertExpenseRemains(db: FixkostenDB, changedId: string, nextKind: Kind | null) {
  const categories = await db.categories.toArray();
  const remaining = categories.filter((c) => (c.id === changedId ? nextKind === 'expense' : c.kind === 'expense'));
  if (remaining.length === 0) throw new RepoError('Mindestens eine Ausgaben-Kategorie muss bleiben.');
}

export async function createCategory(db: FixkostenDB, draft: CategoryDraft): Promise<string> {
  return db.transaction('rw', db.categories, async () => {
    const last = await db.categories.orderBy('sortOrder').last();
    const category: Category = {
      id: newId(),
      name: draft.name.trim(),
      color: draft.color,
      kind: draft.kind,
      sortOrder: (last?.sortOrder ?? -1) + 1,
    };
    await db.categories.add(category);
    return category.id;
  });
}

export async function updateCategory(db: FixkostenDB, id: string, draft: CategoryDraft): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    await assertExpenseRemains(db, id, draft.kind);
    await db.categories.update(id, { name: draft.name.trim(), color: draft.color, kind: draft.kind });
  });
}

/** Deletes a category; its positions (archived ones too) move to `moveToId` first. */
export async function deleteCategory(db: FixkostenDB, id: string, moveToId?: string): Promise<void> {
  await db.transaction('rw', db.categories, db.positions, async () => {
    await assertExpenseRemains(db, id, null);
    const count = await db.positions.where('categoryId').equals(id).count();
    if (count > 0) {
      if (!moveToId || moveToId === id || !(await db.categories.get(moveToId))) {
        throw new RepoError('Bitte eine Kategorie wählen, in die die Positionen verschoben werden.');
      }
      await db.positions.where('categoryId').equals(id).modify({ categoryId: moveToId });
    }
    await db.categories.delete(id);
  });
}

export async function reorderCategories(db: FixkostenDB, orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    await Promise.all(orderedIds.map((id, i) => db.categories.update(id, { sortOrder: i })));
  });
}

// ---------------------------------------------------------------------------
// One-offs (Nachzahlung / Gutschrift)
// ---------------------------------------------------------------------------

export interface OneOffDraft {
  positionId: string;
  period: Period;
  /** always positive; `credit` makes it negative */
  amount: number;
  credit: boolean;
  label: string;
}

export async function saveOneOff(db: FixkostenDB, draft: OneOffDraft, id?: string): Promise<string> {
  const existing = id ? await db.oneOffs.get(id) : undefined;
  const oneOff: OneOff = {
    id: existing?.id ?? newId(),
    positionId: draft.positionId,
    period: draft.period,
    amount: (draft.credit ? -1 : 1) * Math.abs(Math.round(draft.amount * 100) / 100),
    label: draft.label.trim(),
  };
  if (existing?.paidAt) oneOff.paidAt = existing.paidAt;
  if (existing?.paidFrom) oneOff.paidFrom = existing.paidFrom;
  await db.oneOffs.put(oneOff);
  return oneOff.id;
}

export async function toggleOneOffPaid(db: FixkostenDB, id: string): Promise<void> {
  noteTick();
  await db.oneOffs
    .where('id')
    .equals(id)
    .modify((o) => {
      if (o.paidAt) delete o.paidAt;
      else o.paidAt = new Date().toISOString();
    });
}

export async function deleteOneOff(db: FixkostenDB, id: string): Promise<OneOff | undefined> {
  const oneOff = await db.oneOffs.get(id);
  if (oneOff) await db.oneOffs.delete(id);
  return oneOff;
}

export async function restoreOneOff(db: FixkostenDB, oneOff: OneOff): Promise<void> {
  await db.oneOffs.put(oneOff);
}
