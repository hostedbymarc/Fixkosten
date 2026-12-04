// hero-donut: what the ring of the month card shows – where the salary goes (the outer ring) and how many bills of the
// month are paid (the middle). Only a view of monthCard() and monthFigures(): no amount is computed anew, the
// segments are the rows of the card as shares of the net salary.
import type { SourceItem } from './calc';
import type { MonthCard } from './monthCard';

export type SegmentKey = 'direkt' | 'ueberschuss' | 'spielgeld' | 'ruecklage' | 'vermoegen' | 'fehlbetrag';

export interface Segment {
  key: SegmentKey;
  /** cents; „fehlbetrag“ negative (it brings the rows to the net salary) */
  cents: number;
  /** share of the net salary in % (unrounded) */
  share: number;
}

export interface Arc {
  key: SegmentKey;
  /** fraction of the ring, 0 … 1 */
  part: number;
}

export interface Donut {
  /** null: no net salary – an empty ring */
  net: number | null;
  /** the legend: by amount, largest first; „fehlbetrag“ last; rows with 0 € left out. Sum = net, to the cent. */
  rows: Segment[];
  /** the ring, same order as the rows (no negative rows) */
  arcs: Arc[];
  /** > 0: the Überschuss is negative by this much (cents) */
  shortfall: number;
}

const cents = (v: number) => Math.round(v * 100);

type CardPart = Pick<MonthCard, 'salary' | 'reserve' | 'direct' | 'wealth' | 'unplanned' | 'left'>;

/**
 * The segments of a month: ② direct, the Überschuss, ④ Spielgeld, ① Rücklage, ③ Vermögensaufbau (from the net) – each a
 * share of the net. A negative Überschuss: no Überschuss segment; the costs fill the ring and a narrow warn segment
 * shows the gap as a share of the costs.
 */
export function donut(card: CardPart): Donut {
  const netValue = card.salary.value;
  if (netValue === null || card.left === null) return { net: null, rows: [], arcs: [], shortfall: 0 };
  const net = cents(netValue);
  const left = cents(card.left);
  const parts: [SegmentKey, number][] = [
    ['direkt', cents(card.direct.total)],
    ['ueberschuss', Math.max(left, 0)],
    ['spielgeld', cents(card.unplanned.total)],
    ['ruecklage', cents(card.reserve.total)],
    ['vermoegen', cents(card.wealth.total)],
  ];
  const shortfall = Math.max(-left, 0);
  const share = (c: number) => (net > 0 ? (c / net) * 100 : 0);
  const rows: Segment[] = parts
    .filter(([, c]) => c !== 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, c]) => ({ key, cents: c, share: share(c) }));
  if (shortfall > 0) rows.push({ key: 'fehlbetrag', cents: -shortfall, share: share(-shortfall) });
  const drawn = rows.filter((r) => r.cents > 0);
  const total = drawn.reduce((a, r) => a + r.cents, 0);
  let arcs: Arc[] = [];
  if (total > 0) {
    if (shortfall > 0) {
      // the gap as a share of the costs; the costs share the rest of the ring
      const gap = Math.min(shortfall / total, 1);
      arcs = [...drawn.map((r) => ({ key: r.key, part: (r.cents / total) * (1 - gap) })), { key: 'fehlbetrag' as const, part: gap }];
    } else arcs = drawn.map((r) => ({ key: r.key, part: r.cents / total }));
  }
  return { net: netValue, rows, arcs, shortfall };
}

export interface Progress {
  paid: number;
  count: number;
  /** 0 … 1; null: no bills planned */
  ratio: number | null;
  /** rounded half up: 11 of 19 → 58; 100 only when all are paid */
  percent: number | null;
}

/** The middle of the ring: paid / all planned bills of the month (number of bills). */
export function billsProgress(count: number, paid: number): Progress {
  if (count <= 0) return { paid: 0, count: 0, ratio: null, percent: null };
  const ratio = Math.min(Math.max(paid / count, 0), 1);
  // „100 %“ only when every bill is paid (199 of 200 shows 99 %)
  const percent = paid < count ? Math.min(Math.round(ratio * 100), 99) : 100;
  return { paid, count, ratio, percent };
}

/** „40,0 %“ */
export const pct1 = (share: number) => `${share.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

// ---- hero-ring-betraege: the middle in euros (view B), its font steps and where it may sit ----

/**
 * View B: what is paid (ticked bills with their actual amount) and still open (the others with their planned amount) –
 * the same bills as „x von n bezahlt“ (monthFigures). Cents. `kind`: no bills, some open, all paid.
 */
export interface Amounts {
  kind: 'none' | 'open' | 'all';
  paid: number;
  open: number;
}

export function billsAmounts(f: { count: number; openCount: number; paid: number; open: number }): Amounts {
  if (f.count <= 0) return { kind: 'none', paid: 0, open: 0 };
  return { kind: f.openCount === 0 ? 'all' : 'open', paid: cents(f.paid), open: f.openCount === 0 ? 0 : cents(f.open) };
}

/** the steps of the big amount: 24 → 20 → 18 px, never wrapped */
export const AMOUNT_SIZES = [24, 20, 18] as const;

/** the largest step whose layout fits, else the smallest */
export function amountSize(fits: (size: number) => boolean): number {
  return AMOUNT_SIZES.find((s) => fits(s)) ?? AMOUNT_SIZES[AMOUNT_SIZES.length - 1]!;
}

/** viewBox of the ring and the inner edge of its inner ring (r 64, stroke 6 → 61) */
export const RING_VIEW = 236;
export const INNER_EDGE = 61;

/** the radius in px inside which the middle's text stays (the inner ring's inner edge) */
export const innerRadius = (ringPx: number) => (INNER_EDGE * ringPx) / RING_VIEW;

/** the middle block's width: at most 150 px, at most the inner ring's inside minus 2 × 12 px */
export const middleWidth = (ringPx: number) => Math.min(150, 2 * innerRadius(ringPx) - 24);

/** every box fully inside the circle (no corner on or beyond it) */
export function insideCircle(boxes: { left: number; top: number; right: number; bottom: number }[], cx: number, cy: number, r: number): boolean {
  return boxes.every((b) => [b.left, b.right].every((x) => [b.top, b.bottom].every((y) => Math.hypot(x - cx, y - cy) < r)));
}

/** „€ 3.120,00“ → [„€ 3.120“, „,00“] (the cents small and muted) */
export function splitCents(text: string): [string, string] {
  const i = text.lastIndexOf(',');
  return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i)];
}

// ---- rücklage-quelle-und-ring, Punkt 4: the middle counts every bill AND the Vermögensaufbau from the net ----

/**
 * What the middle counts: every bill of the month (from the Rücklage or direct) plus the Vermögensaufbau from the net
 * salary („nicht vom Netto“ does not count). Paid: ticked with the actual amount; open: the plan. Cents.
 */
export interface RingFigures {
  count: number;
  paidCount: number;
  /** cents */
  paid: number;
  open: number;
  /** the Vermögensaufbau part of paid + open (cents) */
  wealth: number;
}

export function ringFigures(items: Pick<SourceItem, 'kind' | 'fromNet' | 'paid' | 'amount'>[]): RingFigures {
  const counted = items.filter((i) => i.kind === 'expense' || (i.kind === 'savings' && i.fromNet));
  const paidItems = counted.filter((i) => i.paid);
  const sum = (list: typeof counted) => list.reduce((a, i) => a + cents(i.amount), 0);
  return {
    count: counted.length,
    paidCount: paidItems.length,
    paid: sum(paidItems),
    open: sum(counted.filter((i) => !i.paid)),
    wealth: sum(counted.filter((i) => i.kind === 'savings')),
  };
}

/**
 * View A and the inner arc: the share PAID by amount (€ paid ÷ € of all), „x von n“ by number. 100 % only when every
 * item is paid; 0 items: none.
 */
export function ringProgress(f: RingFigures): Progress {
  if (f.count <= 0) return { paid: 0, count: 0, ratio: null, percent: null };
  const total = f.paid + f.open;
  const ratio = total > 0 ? Math.min(Math.max(f.paid / total, 0), 1) : f.paidCount / f.count;
  const all = f.paidCount >= f.count;
  const percent = all ? 100 : Math.min(Math.round(ratio * 100), 99);
  return { paid: f.paidCount, count: f.count, ratio: all ? 1 : ratio, percent };
}

/** View B: paid / still open – or, for a later month with a planned salary, „€ X GEPLANT · davon € Y VERMÖGENSAUFBAU“. */
export type RingAmounts = Amounts | { kind: 'planned'; total: number; wealth: number };

export function ringAmounts(f: RingFigures, planned: boolean): RingAmounts {
  if (f.count <= 0) return { kind: 'none', paid: 0, open: 0 };
  if (planned) return { kind: 'planned', total: f.paid + f.open, wealth: f.wealth };
  return { kind: f.paidCount >= f.count ? 'all' : 'open', paid: f.paid, open: f.paidCount >= f.count ? 0 : f.open };
}

// ---- rücklage-quelle-und-ring, Punkt 5: a segment chosen ----

/** The middle with a segment chosen: its name, the amount („−“ for the gap) and „{x,x} % vom Gehalt“ / „aus dem Polster“. */
export function segmentMiddle(seg: Segment): { amount: number; share: number; gap: boolean } {
  return { amount: seg.cents, share: Math.abs(seg.share), gap: seg.key === 'fehlbetrag' };
}
