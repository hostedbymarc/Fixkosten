// rücklage-quelle-und-ring, Punkt 1: „Bezahlt aus“ im Dialog „Betrag für {Monat}“ – the standard of what was tapped and
// the live line of what the choice does: „Rücklage € X → € Y“ (from the Rücklage) or „{Monat} übrig € X → € Y“
// (direct). „After“ is the month paid with the amount in the field from the chosen source; „before“ is today.
import type { KontoSettings } from '../db/settings';
import type { MonthStart } from './activeMonth';
import { accountIn, kindOf, standardPaidFrom } from './calc';
import { defaultAccount } from '../db/migrations';
import { expectedBalance } from './kontoBalance';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import type { Dataset, OneOff, PaidFrom, Period } from './types';

export type PaidFromTarget = { kind: 'position'; positionId: string; period: Period } | { kind: 'oneOff'; oneOffId: string; period: Period };

export interface PaidFromInfo {
  /** the position's own setting */
  standard: PaidFrom;
  /** what counts for this month now */
  current: PaidFrom;
}

/** null: nothing to choose (Vermögensaufbau, a one-off without position, unknown). */
export function paidFromInfo(ds: Dataset, target: PaidFromTarget): PaidFromInfo | null {
  const oneOff = target.kind === 'oneOff' ? ds.oneOffs.find((o) => o.id === target.oneOffId) : undefined;
  const positionId = target.kind === 'oneOff' ? oneOff?.positionId : target.positionId;
  const position = ds.positions.find((p) => p.id === positionId);
  if (!position) return null;
  const kind = kindOf(ds, position);
  if (kind === 'savings') return null;
  const standard = standardPaidFrom(position.account ?? defaultAccount(kind));
  return { standard, current: standardPaidFrom(accountIn(ds, position, kind, target.period, oneOff)) };
}

/** The month as if paid with `amount` from `choice` (ticked now, the choice stored for the month). */
export function withPaidFrom(ds: Dataset, target: PaidFromTarget, choice: PaidFrom, amount: number, now: string): Dataset {
  if (target.kind === 'oneOff') {
    return { ...ds, oneOffs: ds.oneOffs.map((o): OneOff => (o.id === target.oneOffId ? { ...o, paidFrom: choice, paidAt: o.paidAt ?? now, amount: o.amount < 0 ? -amount : amount } : o)) };
  }
  const { positionId, period } = target;
  const existing = ds.payments.find((p) => p.positionId === positionId && p.period === period);
  const payments = existing
    ? ds.payments.map((p) => (p === existing ? { ...p, status: 'paid' as const, actualAmount: amount, paidFrom: choice } : p))
    : [...ds.payments, { id: `preview@${positionId}@${period}`, positionId, period, status: 'paid' as const, plannedAmount: amount, actualAmount: amount, paidAt: now, paidFrom: choice }];
  return { ...ds, payments };
}

export interface PaidFromEffect {
  kind: PaidFrom;
  before: number;
  after: number;
}

/** The live line under the segment. `active`: the active period (the plan of every card). */
export function paidFromEffect(
  ds: Dataset,
  settings: KontoSettings,
  active: Period,
  start: MonthStart,
  target: PaidFromTarget,
  choice: PaidFrom,
  amount: number,
  today: Date,
): PaidFromEffect {
  const after = withPaidFrom(ds, target, choice, amount, today.toISOString());
  if (choice === 'reserve') return { kind: 'reserve', before: expectedBalance(ds, settings), after: expectedBalance(after, settings) };
  const left = (d: Dataset) => monthCard(d, target.period, monthPlan(d, active, settings, start), start, today).left ?? 0;
  return { kind: 'direct', before: left(ds), after: left(after) };
}

