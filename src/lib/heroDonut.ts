// hero-donut: what the ring of the month card shows – where the salary goes (the outer ring) and how many bills of the
// month are paid (the middle). Only a view of monthCard() and monthFigures(): no amount is computed anew, the
// segments are the rows of the card as shares of the net salary.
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
