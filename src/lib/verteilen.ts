// aufraeumen-2, K: „{Monat}-Überschuss verteilen“ – one block for the Rücklage, the Polster and what stays free.
// Pure: what the rows show before booking. Every amount in cents. Nothing here writes; the booking is
// distributeSurplus() (src/db/kontoActions.ts), exactly the two bookings of the former single buttons.
import { distribution, type Cushion } from './polster';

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
