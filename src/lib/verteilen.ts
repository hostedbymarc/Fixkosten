// aufraeumen-2, K / verteilen-sheet: „{Monat}-Überschuss“ – the rows Rücklage, Polster and Investiert.
// Pure: what the rows show before booking. Every amount in cents. Nothing here writes; the booking is
// bookSurplus() (src/db/kontoActions.ts): only the rows ticked, the same bookings as the former single buttons.
import type { KontoSettings } from '../db/settings';
import type { MonthStart } from './activeMonth';
import { monthItems } from './calc';
import type { MonthPlan } from './monthPlan';
import { cushionBefore, distribution, toCents, type Cushion, type CushionRow } from './polster';
import type { ReserveSummary } from './reserveSummary';
import type { Dataset, Period } from './types';

export interface SplitInput {
  /** the month card's Überschuss (cents) */
  surplus: number;
  /** what is missing until H (pullSuggestion().missing); 0: the row „Rücklage“ is hidden */
  missing: number;
  /** the Polster (goal, balance, rule) */
  c: Cushion;
  /** an amount typed into „Rücklage“; undefined: the proposal */
  reserve?: number;
  /** an amount typed into „Polster“; undefined: the proposal (by the rule, from what is left after the Rücklage) */
  cushion?: number;
}

export interface SplitDraft {
  surplus: number;
  /** null: the row is hidden (nothing missing until H) */
  reserve: number | null;
  /** null: the row is hidden (no goal, or the Polster is full) */
  cushion: number | null;
  /** = surplus − Rücklage − Polster, never negative */
  free: number;
  /** what the Polster still needs up to the goal (the cap of „Polster“) */
  room: number;
}

const clamp = (v: number, max: number) => Math.max(0, Math.min(Math.round(v), Math.max(0, max)));

/**
 * The three rows. Rücklage: min(Überschuss, fehlt bis H) or the typed amount, at most the Überschuss. Polster: by
 * the rule from the rest (Alles: min(Rest, fehlt bis Ziel); Fester Anteil: the share of the rest, at most fehlt bis
 * Ziel) or the typed amount, at most the rest and at most what fits. Frei: the rest of it. null: Überschuss ≤ 0.
 */
export function splitDraft({ surplus, missing, c, reserve, cushion }: SplitInput): SplitDraft | null {
  if (surplus <= 0) return null;
  const showReserve = missing > 0;
  const r = showReserve ? clamp(reserve ?? Math.min(surplus, missing), surplus) : 0;
  const rest = surplus - r;
  const balance = c.balance ?? 0;
  const showCushion = c.goal !== null && balance < c.goal;
  const room = showCushion ? c.goal! - balance : 0;
  let p = 0;
  if (showCushion) {
    if (cushion === undefined) {
      const d = distribution(rest, c);
      p = d?.kind === 'fill' ? d.amount : 0;
    } else p = clamp(cushion, Math.min(rest, room));
  }
  return { surplus, reserve: showReserve ? r : null, cushion: showCushion ? p : null, free: rest - p, room };
}

/** The bar: whole shares of the Überschuss for Rücklage, Polster and Frei (for the widths only, not shown as text). */
export function splitShares(d: SplitDraft): [number, number, number] {
  const total = d.surplus;
  if (total <= 0) return [0, 0, 100];
  const a = ((d.reserve ?? 0) * 100) / total;
  const b = ((d.cushion ?? 0) * 100) / total;
  return [a, b, Math.max(0, 100 - a - b)];
}

// ---- verteilen-sheet: „{Monat}-Überschuss“ – three rows with a tick each; only what is ticked is booked ----

export type SheetRowKey = 'reserve' | 'cushion' | 'invested';

export interface SheetRow {
  key: SheetRowKey;
  /** cents: the booked amount, else the proposal or what was typed */
  amount: number;
  /** booked already (Rückgängig per row) */
  booked: boolean;
}

export interface SheetInput {
  /** the month card's Überschuss now (cents) – a booked Rücklage is in ① already, so it is lower by it */
  left: number;
  /** what is missing until H after the rate, or in this month (sheetMissing()); 0: no Rücklage to propose */
  missing: number;
  c: Cushion;
  /** what is booked for the month: Σ reservePulls, the Polster confirmed (> 0), investedConfirmed */
  booked: { reserve: number; cushion: number; invested: number | undefined };
  /** the rows ticked (not booked yet) */
  checked: Partial<Record<SheetRowKey, boolean>>;
  /** amounts typed into „Rücklage“ / „Polster“; undefined: the proposal */
  typed?: { reserve?: number; cushion?: number };
}

export interface SheetDraft {
  /** the Überschuss before anything was distributed: left + the Rücklage booked */
  surplus: number;
  reserve: SheetRow | null;
  cushion: SheetRow | null;
  invested: SheetRow;
  /** rows ticked, not booked, with an amount > 0: „{n} buchen“ */
  count: number;
  /** rows not booked with an amount > 0 when nothing is ticked: the chip says „Verteilen ›“ */
  open: number;
}

/**
 * The rows of the sheet. Rücklage: booked, else (something missing until H) min(Überschuss, fehlt bis H) or the typed
 * amount. Polster: booked, else (goal set, not full) as splitDraft from the rest after the Rücklage row. Investiert:
 * booked, else the Überschuss minus the Rücklage and Polster rows (ticked or not) – never below 0. null: no Überschuss.
 */
export function sheetDraft({ left, missing, c, booked, checked, typed = {} }: SheetInput): SheetDraft | null {
  const surplus = left + booked.reserve;
  if (surplus <= 0) return null;
  const cap = surplus - booked.cushion;
  let reserve: SheetRow | null = null;
  if (booked.reserve > 0) reserve = { key: 'reserve', amount: booked.reserve, booked: true };
  else if (missing > 0) reserve = { key: 'reserve', amount: clamp(typed.reserve ?? Math.min(cap, missing), cap), booked: false };
  const rest = surplus - (reserve?.amount ?? 0);
  let cushion: SheetRow | null = null;
  if (booked.cushion > 0) cushion = { key: 'cushion', amount: booked.cushion, booked: true };
  else {
    const balance = c.balance ?? 0;
    if (c.goal !== null && balance < c.goal) {
      const room = c.goal - balance;
      let p: number;
      if (typed.cushion === undefined) {
        const d = distribution(rest, c);
        p = d?.kind === 'fill' ? d.amount : 0;
      } else p = clamp(typed.cushion, Math.min(rest, room));
      cushion = { key: 'cushion', amount: p, booked: false };
    }
  }
  // fix-investiert-rest: the rest of the proposal – the Überschuss minus both rows (booked or as shown), ticks aside
  const invested: SheetRow =
    booked.invested !== undefined
      ? { key: 'invested', amount: booked.invested, booked: true }
      : { key: 'invested', amount: Math.max(0, surplus - (reserve?.amount ?? 0) - (cushion?.amount ?? 0)), booked: false };
  const rows = [reserve, cushion, invested].filter((r): r is SheetRow => r !== null && !r.booked && r.amount > 0);
  // with nothing ticked: Investiert is the Überschuss minus what is booked
  const idle = booked.invested !== undefined ? 0 : Math.max(0, surplus - (reserve?.booked ? reserve.amount : 0) - (cushion?.booked ? cushion.amount : 0));
  const open = rows.filter((r) => r.key !== 'invested').length + (idle > 0 ? 1 : 0);
  return { surplus, reserve, cushion, invested, count: rows.filter((r) => checked[r.key]).length, open };
}

/**
 * The bar: shares of the Überschuss for Rücklage, Polster and Investiert (widths only). feinschliff-verteilen-konfetti:
 * only rows ticked or booked colour it; a row without a tick shows no share.
 */
export function sheetShares(d: SheetDraft, checked: Partial<Record<SheetRowKey, boolean>> = {}): [number, number, number] {
  const part = (r: SheetRow | null) => (r && (r.booked || checked[r.key]) ? (r.amount * 100) / d.surplus : 0);
  const a = part(d.reserve);
  const b = part(d.cushion);
  return [a, b, Math.max(0, Math.min(100 - a - b, part(d.invested)))];
}

/**
 * feinschliff-verteilen-konfetti: a field no longer shows the proposal („geändert · zurücksetzen“) when what was
 * typed differs from what the sheet would propose without it (the other field as it is). Booked rows: never.
 */
export function sheetChanged(input: SheetInput): { reserve: boolean; cushion: boolean } {
  const typed = input.typed ?? {};
  const now = sheetDraft(input);
  const without = (key: 'reserve' | 'cushion') => sheetDraft({ ...input, typed: { ...typed, [key]: undefined } });
  const differs = (key: 'reserve' | 'cushion') => {
    const row = now?.[key];
    if (!row || row.booked || typed[key] === undefined) return false;
    return row.amount !== (without(key)?.[key]?.amount ?? 0);
  };
  return { reserve: differs('reserve'), cushion: differs('cushion') };
}

/** What a month has booked: Σ reservePulls, the Polster confirmed (> 0), investedConfirmed. */
export function bookedOf(settings: KontoSettings, period: Period): SheetInput['booked'] {
  const confirmed = settings.cushionConfirmed[period];
  return {
    reserve: settings.reservePulls.reduce((a, r) => a + (r.period === period ? r.amount : 0), 0),
    cushion: confirmed !== undefined && confirmed > 0 ? confirmed : 0,
    invested: settings.investedConfirmed[period],
  };
}

/**
 * chip-verteilt / verteilen-sheet: the chip at the bottom of the month card. An Überschuss with a row still open →
 * „Verteilen ›“; everything booked → „✓ Verteilt ›“; a gap → „€ X aus dem Polster ›“ as before; a gap taken → nothing.
 */
export type SurplusOffer = { kind: 'out'; amount: number } | { kind: 'split' } | { kind: 'done' } | null;

export interface ChipInput {
  settings: KontoSettings;
  c: Cushion;
  /** the Polster planned month by month (projectCushion), for the gap of a later month */
  proj: CushionRow[];
  sum: ReserveSummary;
  period: Period;
  active: Period;
  /** the month card's Überschuss (euros); null: no salary */
  left: number | null;
}

/**
 * What the sheet proposes for the Rücklage: only in the active month with the Fixkostenkonto set up.
 * fix-ruecklage-vorschlag: the larger of A and B, at least 0. A = sum.short (nötig − vorhanden − ①). B = `gap`
 * (monthGap): what this month lacks, as the next salary's ① in A comes too late for it. Not capped at the
 * Überschuss (`_leftCents`) – sheetDraft does that.
 */
export function sheetMissing(settings: KontoSettings, sum: Pick<ReserveSummary, 'short'>, period: Period, active: Period, _leftCents: number, gap = 0): number {
  return period === active && settings.enabled && settings.setupDone ? Math.max(sum.short, gap, 0) : 0;
}

/**
 * B (cents): the payments from the Rücklage still open in the active month − the Rücklage as it is today
 * (plan.balance, below 0 too; sum.available stops at 0) − this month's rate while it is not confirmed.
 */
export function monthGap(ds: Dataset, plan: MonthPlan, start: MonthStart): number {
  const active = plan.current.period;
  const open = monthItems(ds, active, start).reduce((a, i) => (i.account === 'fixkostenkonto' && i.fromNet && !i.paid ? a + toCents(i.amount) : a), 0);
  return open - toCents(plan.balance) - (plan.first.period === active ? toCents(plan.current.transfer) : 0);
}

export function chipOffer({ settings, c, proj, sum, period, active, left }: ChipInput): SurplusOffer {
  if (left === null) return null;
  const future = period > active;
  const cents = toCents(left);
  if (future) {
    if (left > 0) return { kind: 'split' };
    const d = distribution(cents, { ...c, balance: cushionBefore(proj, period, c) });
    return d?.kind === 'take' && d.amount > 0 ? { kind: 'out', amount: d.amount } : null;
  }
  const confirmed = c.confirmed[period];
  if (confirmed !== undefined && confirmed < 0) return null;
  const draft = sheetDraft({ left: cents, missing: sheetMissing(settings, sum, period, active, cents), c, booked: bookedOf(settings, period), checked: {} });
  if (draft) return draft.open > 0 ? { kind: 'split' } : { kind: 'done' };
  const d = distribution(cents, c);
  return d?.kind === 'take' && d.amount > 0 ? { kind: 'out', amount: d.amount } : null;
}
