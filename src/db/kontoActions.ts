// Every write of the Fixkostenkonto: setup, plan, monthly check, new anchor, milestones. All through
// the one meta entry (src/db/settings.ts); the schema does not change.

import { localToday } from '../lib/activeMonth';
import { celebratedUpTo } from '../lib/celebration';
import { dayKey } from '../lib/kontoBalance';
import { setupAccount } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { newStages } from '../lib/polster';
import type { Period, SavingSetting } from '../lib/types';
import type { FixkostenDB } from './db';
import { CUSHION_NOTE_MAX, cushionBroken, readKonto, writeKonto, type CushionMilestone, type CushionMove, type CushionRule, type CushionTick, type KontoSettings, type GapMode, type KontoCheck, type Milestone, type PlanMode } from './settings';

/** Set once the setup was finished in this session: a balance reminder comes on the next start only. */
export const session = { setUp: false };

const upsertCheck = (checks: KontoCheck[], check: KontoCheck) => [...checks.filter((c) => c.period !== check.period), check];

/** The answers of the setup. */
export interface SetupAnswers {
  /** „Hast du ein eigenes Konto für Fixkosten?“ – false: „Nein, ich plane nur“ */
  hasAccount: boolean;
  /** „Wie viel hast du heute schon für Fixkosten zur Seite gelegt?“; 0 with „Noch nichts“ */
  balance: number;
  /** „Läuft dein Dauerauftrag schon?“ – only asked with an own account (null otherwise) */
  orderRuns: boolean | null;
}

/**
 * The setup questions answered: saved at once; the plan (amount, gap, how it is closed) then reads
 * everything from the stored state (kontoState) – the same numbers as tile, sheet and settings.
 * Erbse takes this month's deposit as already in the amount set aside (it comes when the month begins).
 */
export async function finishSetup(db: FixkostenDB, a: SetupAnswers, ctx: { active: Period; now: Date }): Promise<void> {
  const at = ctx.now.toISOString();
  const amount = Math.round(a.balance * 100) / 100;
  await writeKonto(db, {
    enabled: true,
    hasAccount: a.hasAccount,
    orderRuns: a.hasAccount ? a.orderRuns : null,
    balance: amount,
    anchor: { amount, at },
    balanceUnknown: false,
    balanceCheckedOn: dayKey(ctx.now),
    receivedFor: ctx.active,
    orderStartsAfter: null,
    plan: { accountDone: false, orderDone: false, gapDone: false },
    setupSteps: a.hasAccount ? 3 : 2,
    setupDone: true,
  });
  await assignAccounts(db, a.hasAccount);
  session.setUp = true;
}

/**
 * „Hast du ein eigenes Konto für Fixkosten?“ (monat-verdichtet): positions without a stored account get the
 * default – yes: everything „Rücklage“; no: monthly ones „Direkt“, all others „Rücklage“. Stored ones stay.
 */
export async function assignAccounts(db: FixkostenDB, hasAccount: boolean): Promise<void> {
  await db.transaction('rw', db.positions, db.categories, async () => {
    const kinds = new Map((await db.categories.toArray()).map((c) => [c.id, c.kind]));
    for (const p of await db.positions.toArray()) {
      const account = setupAccount(p, kinds.get(p.categoryId), hasAccount);
      if (account) await db.positions.update(p.id, { account });
    }
  });
}

/** „Eigenes Konto für Fixkosten“ in the settings: only the texts change („Aufs Fixkostenkonto“ / „Zur Seite legen“). */
export async function setHasAccount(db: FixkostenDB, hasAccount: boolean): Promise<void> {
  await writeKonto(db, { hasAccount });
}

/** „Bei Fälligkeit“ / „Gleichmäßig“ (and „Eigener Plan“ once a payment is changed on its own). */
export async function setPlanMode(db: FixkostenDB, mode: PlanMode): Promise<void> {
  await writeKonto(db, { planMode: mode });
}

/**
 * One big payment changed on its own: „im {Monat} zahlen“ or „vorher ansparen ab …“. The plan becomes
 * „Eigener Plan“. Coming from „Gleichmäßig“, every other big payment keeps saving up from the next salary
 * (`others`), so nothing else jumps.
 */
export async function setSaving(db: FixkostenDB, changes: Record<string, SavingSetting>, others: Record<string, SavingSetting> = {}): Promise<void> {
  await db.transaction('rw', db.positions, db.meta, async () => {
    for (const [id, saving] of Object.entries({ ...others, ...changes })) await db.positions.update(id, { saving });
    await writeKonto(db, { planMode: 'custom' });
  });
}

/** „Spielgeld auf € M setzen“: the Spielgeld and the plan that keeps it. */
export async function applyMax(db: FixkostenDB, amount: number, mode: PlanMode, savings: Record<string, SavingSetting>): Promise<void> {
  await db.transaction('rw', db.positions, db.meta, async () => {
    if (mode === 'custom') for (const [id, saving] of Object.entries(savings)) await db.positions.update(id, { saving });
    await writeKonto(db, { planMode: mode, spielgeld: amount > 0 ? Math.round(amount * 100) / 100 : null });
  });
}

/** „Auf {n} Monate verteilen“ / „Auf einmal zur Seite legen“ (setup, tile, sheet, settings). */
export async function setGapMode(db: FixkostenDB, mode: GapMode): Promise<void> {
  await writeKonto(db, { gapMode: mode });
}

/**
 * Monthly check: „Ja“ (with the amount of the month: base plus extra) / „Noch nicht“. „Ja“ is the
 * deposit of the month: the expected balance grows by exactly that amount.
 */
export async function answerMonthCheck(db: FixkostenDB, active: Period, deposited: boolean, now: Date, amount?: number): Promise<void> {
  const current = await readKonto(db);
  const check: KontoCheck = { period: active, deposited, answeredAt: now.toISOString(), ...(deposited && amount !== undefined ? { amount: Math.round(amount * 100) / 100 } : {}) };
  await writeKonto(db, {
    checks: upsertCheck(current.checks, check),
    ...(deposited ? { receivedFor: active } : { snoozedOn: dayKey(now) }),
  });
}

/**
 * polster-haken-rueckgaengig: „Rückgängig“ next to „In der Rücklage“ – takes back only this month's confirmed deposit.
 * The pot loses exactly what the check added; an amount entered by hand after it (a newer anchor) stays, because the
 * check no longer counts there. „Rücklage +€ X“ from the Überschuss sheet (reservePulls) is not touched.
 */
export async function undoMonthCheck(db: FixkostenDB, active: Period): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (!s.checks.some((c) => c.period === active && c.deposited)) return;
    await writeKonto(db, {
      checks: s.checks.filter((c) => c.period !== active),
      ...(s.receivedFor === active ? { receivedFor: null } : {}),
    });
  });
}

/** „Zur Seite gelegt“ under the one-time amount: the amount set aside grows by it (a new anchor). */
export async function confirmLump(db: FixkostenDB, balance: number, lump: number, now: Date): Promise<void> {
  await setAnchor(db, balance + lump, now);
}

/** A balance the user states („Anderer Betrag“, the reminder, the field in the sheet): a new anchor. */
export async function setAnchor(db: FixkostenDB, amount: number, now: Date): Promise<void> {
  const value = Math.round(amount * 100) / 100;
  await writeKonto(db, { balance: value, anchor: { amount: value, at: now.toISOString() }, balanceUnknown: false, balanceCheckedOn: dayKey(now) });
}

/** „Stimmt“ on „Stimmt dein Kontostand noch?“ */
export async function confirmBalance(db: FixkostenDB, now: Date): Promise<void> {
  await writeKonto(db, { balanceCheckedOn: dayKey(now) });
}

/** „Erledigt“ on a point of „Dein Plan“ (the one-time transfer is a new anchor instead, see setAnchor). */
export async function setPlan(db: FixkostenDB, patch: Partial<{ accountDone: boolean; orderDone: boolean; gapDone: boolean }>): Promise<void> {
  const current = await readKonto(db);
  await writeKonto(db, { plan: { ...current.plan, ...patch } });
}

export async function markMilestones(db: FixkostenDB, milestones: Milestone[]): Promise<void> {
  const current = await readKonto(db);
  const shown = [...new Set([...current.milestonesShown, ...milestones])];
  if (shown.length !== current.milestonesShown.length) await writeKonto(db, { milestonesShown: shown });
}

/**
 * Data from PR #39: a balance without an anchor. On the first start after the update it becomes the
 * anchor of that moment, so later ticks and confirmations move the expected balance.
 */
export async function adoptLegacyBalance(db: FixkostenDB, now: Date): Promise<void> {
  const current = await readKonto(db);
  if (!current.enabled || !current.setupDone || current.anchor) return;
  await writeKonto(db, { anchor: { amount: current.balance, at: now.toISOString() } });
}

/** „So funktioniert Erbse“ was shown (any way it opened): it never opens by itself again. */
export async function markWalkthroughSeen(db: FixkostenDB): Promise<void> {
  const current = await readKonto(db);
  if (!current.walkthroughSeen) await writeKonto(db, { walkthroughSeen: true });
}

/** „{Monat} erledigt“ was celebrated: the confetti does not play again for this month by itself. */
export async function markCelebrated(db: FixkostenDB, period: Period): Promise<void> {
  const current = await readKonto(db);
  if (!current.celebratedMonths.includes(period)) await writeKonto(db, { celebratedMonths: [...current.celebratedMonths, period].slice(-36) });
}

/**
 * alle-monate-gleich, once at the start: months after the active one leave celebratedMonths (ticking a
 * future month no longer celebrates; an old entry would keep its celebration from ever falling).
 */
export async function cleanCelebrated(db: FixkostenDB, active: Period): Promise<void> {
  const current = await readKonto(db);
  const kept = celebratedUpTo(current.celebratedMonths, active);
  if (kept.length !== current.celebratedMonths.length) await writeKonto(db, { celebratedMonths: kept });
}

/** „Spielgeld pro Monat“: an amount (cents allowed) or null = off. */
/** „Gehalt zum Planen“ (gehalt-zum-planen): empty or € 0 → not set (the last salary entered counts). */
export async function setPlanSalary(db: FixkostenDB, amount: number | null): Promise<void> {
  await writeKonto(db, { planSalary: amount !== null && amount > 0 ? Math.round(amount * 100) / 100 : null });
}

/** „Leg dein Gehalt zum Planen fest ›“ was tapped: the hint does not come back. */
export async function markPlanSalaryHintSeen(db: FixkostenDB): Promise<void> {
  await writeKonto(db, { planSalaryHintSeen: true });
}

export async function setSpielgeld(db: FixkostenDB, amount: number | null): Promise<void> {
  await writeKonto(db, { spielgeld: amount !== null && amount > 0 ? Math.round(amount * 100) / 100 : null });
}

// ---- polster-ziel (cents) ----

/** „Polster-Ziel“: an empty field removes it. */
export async function setCushionGoal(db: FixkostenDB, cents: number | null): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const goal = cents !== null && cents > 0 ? Math.round(cents) : null;
    // only a real change is written
    if (s.cushionGoal === goal) return;
    await writeCushion(db, s, { cushionGoal: goal });
  });
}

/**
 * „Aktueller Stand“ (polster-stand-feld): the field shows the Stand (the sum of the moves). A new value adds a move
 * „Korrektur“ of the difference (source fix) – the history is never rewritten. No Polster yet: the start move. An
 * empty field (and „Speichern“, then „Löschen“) removes the Polster, its moves and the months confirmed. Nothing changes when the value is the same.
 */
export async function setCushionBalance(db: FixkostenDB, cents: number | null, today: Date = localToday()): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (cents === null) {
      if (s.cushionBalance === null) return;
      // „Polster und Verlauf löschen?“ → „Löschen“: the months confirmed go with the history, else a new Stand
      // could never be saved (each confirmed month needs its own move)
      await writeCushion(db, s, { cushionBalance: null, cushionBalanceDate: null, cushionMoves: [], cushionConfirmed: {}, cushionSurplus: {} });
      return;
    }
    const target = Math.max(0, Math.round(cents));
    if (s.cushionBalance === target) return;
    const first = s.cushionBalance === null;
    const moves = first ? [] : s.cushionMoves;
    const diff = target - (s.cushionBalance ?? 0);
    const move: CushionMove = first
      ? { id: moveId(moves, 'start'), date: dayKey(today), amount: diff, source: 'start' }
      : { id: moveId(moves, `fix-${dayKey(today)}`), date: dayKey(today), amount: diff, source: 'fix' };
    await writeCushion(db, s, { cushionBalance: target, cushionBalanceDate: dayKey(today), cushionMoves: move.amount ? [...moves, move] : moves });
  });
}

/** „Speichern fehlgeschlagen. Bitte erneut.“: a write of the Polster that would break its invariant is not made. */
export class CushionWriteError extends Error {}

/**
 * Every write of the Polster: only when the result keeps the invariant (the Stand is the sum of the moves, every month
 * confirmed has exactly one move of its own, see cushionBroken) – else nothing is written.
 */
async function writeCushion(db: FixkostenDB, current: KontoSettings, patch: Partial<KontoSettings>): Promise<void> {
  const next = { ...current, ...patch };
  const broken = cushionBroken(next);
  if (broken) throw new CushionWriteError(broken);
  await writeKonto(db, patch);
}

/** „Überschuss bis zum Ziel“: all into the Polster, or a fixed share. */
export async function setCushionRule(db: FixkostenDB, rule: CushionRule, share?: number): Promise<void> {
  await writeKonto(db, share === undefined ? { cushionRule: rule } : { cushionRule: rule, cushionShare: Math.min(99, Math.max(1, Math.round(share))) });
}

/** a new id: `base`, or `base-2`, `base-3` … when taken */
function moveId(moves: CushionMove[], base: string): string {
  if (!moves.some((m) => m.id === base)) return base;
  for (let n = 2; ; n++) if (!moves.some((m) => m.id === `${base}-${n}`)) return `${base}-${n}`;
}

/** The moves of a month's confirmation and its differences („m-YYYY-MM…“). */
const monthMoves = (period: Period) => (m: CushionMove) => m.id === `m-${period}` || m.id.startsWith(`m-${period}-`);

/** One move: changes the Polster by `cents` (out: at most what is in it) and the stages crossed. */
function withMove(s: KontoSettings, move: Omit<CushionMove, 'amount'> & { amount: number }) {
  const before = s.cushionBalance ?? 0;
  const amount = Math.max(-before, Math.round(move.amount));
  const after = before + amount;
  const stages = newStages(before, after, s.cushionGoal, s.cushionMilestones);
  return {
    amount,
    stages,
    patch: {
      cushionBalance: after,
      cushionMoves: [...s.cushionMoves, { ...move, amount }],
      cushionMilestones: [...s.cushionMilestones, ...stages].sort((a, b) => a - b),
    } satisfies Partial<KontoSettings>,
  };
}

/**
 * „Polster aufgefüllt“ (+) / „Aus Polster genommen“ (−) for a month: a move (split / gap), remembered for the month
 * (once: a second confirmation of the same month does nothing) with its Überschuss (`surplus`, cents) – a later
 * change of it shows the difference. Returns the stages newly reached, or null when the month was confirmed already.
 */
export async function confirmCushion(
  db: FixkostenDB,
  period: Period,
  cents: number,
  today: Date = localToday(),
  surplus?: number,
): Promise<CushionMilestone[] | null> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (s.cushionConfirmed[period] !== undefined || cents === 0) return null;
    const { amount, stages, patch } = withMove(s, { id: `m-${period}`, date: dayKey(today), amount: cents, source: cents > 0 ? 'split' : 'gap' });
    if (amount === 0) return null;
    await writeCushion(db, s, {
      ...patch,
      cushionBalanceDate: dayKey(today),
      cushionConfirmed: { ...s.cushionConfirmed, [period]: amount },
      ...(surplus === undefined ? {} : { cushionSurplus: { ...s.cushionSurplus, [period]: Math.round(surplus) } }),
    });
    return stages;
  });
}

/** „Rückgängig“: takes the month's confirmation back, with its differences (the stages stay celebrated). */
export async function undoCushion(db: FixkostenDB, period: Period, today: Date = localToday()): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (s.cushionConfirmed[period] === undefined) return;
    const rest = { ...s.cushionConfirmed };
    delete rest[period];
    const surplus = { ...s.cushionSurplus };
    delete surplus[period];
    const moves = s.cushionMoves.filter((m) => !monthMoves(period)(m));
    await writeCushion(db, s, {
      cushionBalance: Math.max(0, moves.reduce((a, m) => a + m.amount, 0)),
      cushionBalanceDate: dayKey(today),
      cushionMoves: moves,
      cushionConfirmed: rest,
      cushionSurplus: surplus,
    });
  });
}

/**
 * „+ Einzahlen“ / „− Entnehmen“: any time, as often as wanted, independent of the month's confirmation. Out: at
 * most what is in the Polster. Returns the move's id and the stages newly reached; null when nothing moves.
 */
export async function addCushionMove(
  db: FixkostenDB,
  cents: number,
  note?: string,
  today: Date = localToday(),
  fromSalary?: boolean,
): Promise<{ id: string; amount: number; stages: CushionMilestone[] } | null> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const text = note?.trim().slice(0, CUSHION_NOTE_MAX);
    const id = moveId(s.cushionMoves, `x-${dayKey(today)}`);
    const { amount, stages, patch } = withMove(s, {
      id,
      date: dayKey(today),
      amount: cents,
      source: 'manual',
      ...(text ? { note: text } : {}),
      ...(fromSalary === undefined ? {} : { fromSalary }),
    });
    if (amount === 0) return null;
    await writeCushion(db, s, { ...patch, cushionBalanceDate: dayKey(today) });
    return { id, amount, stages };
  });
}

/**
 * sparquote: „Vom Gehalt“ of a move in „Verlauf“ – only this flag changes (amount, date and the Stand stay; the
 * invariant of polster-stand-feld holds as before).
 */
export async function setMoveFromSalary(db: FixkostenDB, id: string, fromSalary: boolean): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    // a move of a tick is never from the salary (it already counts as Vermögensaufbau)
    if (!s.cushionMoves.some((m) => m.id === id && !m.tick)) return;
    await writeCushion(db, s, { cushionMoves: s.cushionMoves.map((m) => (m.id === id ? { ...m, fromSalary } : m)) });
  });
}

/** sparquote: „€ X investiert“ of a month's Überschuss (cents > 0), or null to take it back („Rückgängig“). */
export async function setInvested(db: FixkostenDB, period: Period, cents: number | null): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const rest = { ...s.investedConfirmed };
    delete rest[period];
    const value = cents === null ? 0 : Math.round(cents);
    await writeKonto(db, { investedConfirmed: value > 0 ? { ...rest, [period]: value } : rest });
  });
}

/** „Rückgängig“ of a single move („+ Einzahlen“, „− Entnehmen“, a difference). */
export async function removeCushionMove(db: FixkostenDB, id: string, today: Date = localToday()): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const move = s.cushionMoves.find((m) => m.id === id);
    if (!move) return;
    const moves = s.cushionMoves.filter((m) => m.id !== id);
    const period = /^m-(\d{4}-\d{2})-/.exec(id)?.[1];
    const patch: Partial<KontoSettings> = {
      cushionBalance: Math.max(0, moves.reduce((a, m) => a + m.amount, 0)),
      cushionBalanceDate: dayKey(today),
      cushionMoves: moves,
    };
    // a difference of a confirmed month: the month's amount and its Überschuss go back as well
    if (period && s.cushionConfirmed[period] !== undefined) {
      patch.cushionConfirmed = { ...s.cushionConfirmed, [period]: s.cushionConfirmed[period]! - move.amount };
      const surplus = s.cushionSurplus[period];
      if (surplus !== undefined) patch.cushionSurplus = { ...s.cushionSurplus, [period]: surplus - move.amount };
    }
    await writeCushion(db, s, patch);
  });
}

/**
 * The Überschuss of a confirmed month changed: „Differenz in den Polster“ / „Differenz entnehmen“ (a move of the
 * difference, `diff` cents) or „Passt so“ (`move` false). Either way the month remembers the new Überschuss.
 */
export async function settleCushionDiff(
  db: FixkostenDB,
  period: Period,
  surplus: number,
  move: boolean,
  today: Date = localToday(),
): Promise<{ id: string; amount: number; stages: CushionMilestone[] } | null> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const was = s.cushionSurplus[period];
    if (s.cushionConfirmed[period] === undefined || was === undefined) return null;
    const diff = Math.round(surplus) - was;
    if (!move || diff === 0) {
      await writeCushion(db, s, { cushionSurplus: { ...s.cushionSurplus, [period]: Math.round(surplus) } });
      return null;
    }
    const id = moveId(s.cushionMoves, `m-${period}-diff`);
    const { amount, stages, patch } = withMove(s, { id, date: dayKey(today), amount: diff, source: diff > 0 ? 'split' : 'gap' });
    await writeCushion(db, s, {
      ...patch,
      cushionBalanceDate: dayKey(today),
      cushionConfirmed: { ...s.cushionConfirmed, [period]: s.cushionConfirmed[period]! + amount },
      // what could not be taken (the Polster was empty) is accepted as it is
      cushionSurplus: { ...s.cushionSurplus, [period]: Math.round(surplus) },
    });
    return { id, amount, stages };
  });
}

// ---- polster-feinschliff: „Spielgeld für {Monat}“ ----

/**
 * „Nur {Monat}“: the Spielgeld of one month (cents; null = back to the usual one). „Ab {Monat}“: the Spielgeld in
 * the settings (euros) – the month's own amount goes.
 */
export async function setSpielgeldFor(db: FixkostenDB, period: Period, cents: number | null, scope: 'only' | 'from', active: Period = period): Promise<void> {
  const s = await readKonto(db);
  const rest = { ...s.spielgeldOverrides };
  delete rest[period];
  if (scope === 'from') {
    // the months from the active one up to it keep the Spielgeld they had
    if (s.spielgeld !== null) for (let p = active; p < period; p = addPeriods(p, 1)) if (rest[p] === undefined) rest[p] = Math.round(s.spielgeld * 100);
    await writeKonto(db, { spielgeldOverrides: rest, spielgeld: cents !== null && cents > 0 ? cents / 100 : null });
    return;
  }
  await writeKonto(db, { spielgeldOverrides: cents === null ? rest : { ...rest, [period]: Math.max(0, Math.round(cents)) } });
}

/**
 * rücklage-quelle-und-ring, Punkt 2: „Rücklage +€ X“ – an extra confirmed transfer to the Rücklage in `period` (① +X,
 * Überschuss −X, pot +X). 0 books nothing. Returns the id for „Rückgängig“.
 */
export async function addReservePull(db: FixkostenDB, period: Period, cents: number, now: Date = localToday()): Promise<string | null> {
  const amount = Math.round(cents);
  if (!(amount > 0)) return null;
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    const id = `r-${period}-${now.getTime()}`;
    await writeKonto(db, { reservePulls: [...s.reservePulls, { id, period, amount, at: now.toISOString() }] });
    return id;
  });
}

/**
 * verteilen-sheet, R: „{n} buchen“ – only the rows ticked, in one transaction. Rücklage: a reservePull; Polster: the
 * month's confirmation (its Überschuss after this Rücklage, as with the former buttons); Investiert: investedConfirmed.
 * `left` is the month card's Überschuss now (cents). 0 or missing is not booked.
 */
export async function bookSurplus(
  db: FixkostenDB,
  period: Period,
  rows: { reserve?: number; cushion?: number; invested?: number },
  left: number,
  today: Date = localToday(),
): Promise<{ pullId: string | null; stages: CushionMilestone[] }> {
  return db.transaction('rw', db.meta, async () => {
    const reserve = Math.max(0, Math.round(rows.reserve ?? 0));
    const pullId = reserve > 0 ? await addReservePull(db, period, reserve, today) : null;
    const cushion = Math.round(rows.cushion ?? 0);
    const stages = cushion > 0 ? ((await confirmCushion(db, period, cushion, today, left - reserve)) ?? []) : [];
    const invested = Math.round(rows.invested ?? 0);
    if (invested > 0) await setInvested(db, period, invested);
    return { pullId, stages };
  });
}

/** verteilen-sheet, S: „Rückgängig“ of the row Rücklage – every reservePull of the month, nothing else. */
export async function undoReserve(db: FixkostenDB, period: Period): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (s.reservePulls.some((r) => r.period === period)) await writeKonto(db, { reservePulls: s.reservePulls.filter((r) => r.period !== period) });
  });
}

/**
 * verteilen-sheet, X: only „+ Einzahlen“ / „− Entnehmen“ and a difference can be deleted (start, fix and a month's own
 * move not). A move of a tick goes with its tick; once there is no tick any more (position deleted) it is an ordinary one.
 */
export const moveDeletable = (m: Pick<CushionMove, 'id' | 'source' | 'tick'>, ticked = false): boolean =>
  !(m.tick && ticked) && (m.source === 'manual' || /^m-\d{4}-\d{2}-diff/.test(m.id));

// ---- polster-haken-rueckgaengig: „Geht in den Polster“ – the move of a tick ----
// Called by the tick itself (src/db/repo.ts) inside ITS transaction: tick and move are written together or not at all.

/** The Stand would go below 0 (money of this tick was already taken out): nothing is written, the tick stays. */
export class CushionNegativeError extends CushionWriteError {}

const ofTick = (tick: Pick<CushionTick, 'positionId' | 'period'>) => (m: CushionMove) =>
  m.tick?.positionId === tick.positionId && m.tick.period === tick.period;

/** The Polster with the moves `moves`; below 0: CushionNegativeError. */
async function writeMoves(db: FixkostenDB, s: KontoSettings, moves: CushionMove[]): Promise<void> {
  const balance = moves.reduce((a, m) => a + m.amount, 0);
  if (balance < 0) throw new CushionNegativeError('negative');
  await writeCushion(db, s, { cushionBalance: balance, cushionBalanceDate: dayKey(localToday()), cushionMoves: moves });
}

/**
 * A tick set: its move over the amount paid, dated today, not from the salary. No Polster, no amount or a move already
 * there: nothing. Stages are not marked as celebrated here – the tick does not celebrate them.
 */
export async function bookTick(db: FixkostenDB, tick: CushionTick, euros: number): Promise<CushionMove | null> {
  const s = await readKonto(db);
  const amount = Math.round(euros * 100);
  if (s.cushionBalance === null || amount <= 0 || s.cushionMoves.some(ofTick(tick))) return null;
  const move: CushionMove = { id: moveId(s.cushionMoves, `t-${tick.period}-${tick.positionId}`), date: dayKey(localToday()), amount, source: 'manual', fromSalary: false, tick };
  await writeMoves(db, s, [...s.cushionMoves, move]);
  return move;
}

/** A tick removed: exactly its move goes. Returned, so „Rückgängig“ brings back the same one. */
export async function unbookTick(db: FixkostenDB, tick: Pick<CushionTick, 'positionId' | 'period'>): Promise<CushionMove | null> {
  const s = await readKonto(db);
  const move = s.cushionMoves.find(ofTick(tick));
  if (!move) return null;
  await writeMoves(db, s, s.cushionMoves.filter((m) => m !== move));
  return move;
}

/** The amount of a tick changed: its move follows (0: no move). False: the tick has no move. */
export async function rebookTick(db: FixkostenDB, tick: Pick<CushionTick, 'positionId' | 'period'>, euros: number): Promise<boolean> {
  const s = await readKonto(db);
  const move = s.cushionMoves.find(ofTick(tick));
  if (!move) return false;
  const amount = Math.max(0, Math.round(euros * 100));
  if (amount === move.amount) return true;
  await writeMoves(db, s, amount === 0 ? s.cushionMoves.filter((m) => m !== move) : s.cushionMoves.map((m) => (m === move ? { ...m, amount } : m)));
  return true;
}

/** „Rückgängig“ after removing a tick: its move comes back as it was. */
export async function restoreTick(db: FixkostenDB, move: CushionMove): Promise<void> {
  const s = await readKonto(db);
  if (s.cushionBalance === null || s.cushionMoves.some((m) => m.id === move.id || (move.tick && ofTick(move.tick)(m)))) return;
  await writeMoves(db, s, [...s.cushionMoves, move]);
}

/** The Polster without the move `id` (cents); null: the move is not there. */
export function balanceWithout(moves: CushionMove[], id: string): number | null {
  if (!moves.some((m) => m.id === id)) return null;
  return moves.reduce((a, m) => a + (m.id === id ? 0 : m.amount), 0);
}

/**
 * verteilen-sheet, X: „Eintrag löschen“. 'negative': the Stand would go below 0, nothing is written. 'locked': not a
 * move that can be deleted. Else the move deleted (for „Rückgängig“).
 */
export async function deleteCushionMove(db: FixkostenDB, id: string, today: Date = localToday()): Promise<CushionMove | 'negative' | 'locked' | null> {
  return db.transaction('rw', db.meta, db.payments, async () => {
    const s = await readKonto(db);
    const move = s.cushionMoves.find((m) => m.id === id);
    if (!move) return null;
    const ticked = !!move.tick && (await db.payments.where({ positionId: move.tick.positionId, period: move.tick.period }).first())?.status === 'paid';
    if (!moveDeletable(move, ticked)) return 'locked';
    if (balanceWithout(s.cushionMoves, id)! < 0) return 'negative';
    await removeCushionMove(db, id, today);
    return move;
  });
}

/** „Rückgängig“ of „Eintrag löschen“: the move comes back as it was (with its month's amount for a difference). */
export async function restoreCushionMove(db: FixkostenDB, move: CushionMove, today: Date = localToday()): Promise<void> {
  return db.transaction('rw', db.meta, async () => {
    const s = await readKonto(db);
    if (s.cushionMoves.some((m) => m.id === move.id) || s.cushionBalance === null) return;
    const moves = [...s.cushionMoves, move];
    const patch: Partial<KontoSettings> = { cushionBalance: moves.reduce((a, m) => a + m.amount, 0), cushionBalanceDate: dayKey(today), cushionMoves: moves };
    const period = /^m-(\d{4}-\d{2})-/.exec(move.id)?.[1];
    if (period && s.cushionConfirmed[period] !== undefined) {
      patch.cushionConfirmed = { ...s.cushionConfirmed, [period]: s.cushionConfirmed[period]! + move.amount };
      const surplus = s.cushionSurplus[period];
      if (surplus !== undefined) patch.cushionSurplus = { ...s.cushionSurplus, [period]: surplus + move.amount };
    }
    await writeCushion(db, s, patch);
  });
}
