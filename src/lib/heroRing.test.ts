// hero-ring-betraege: the middle in euros – paid (actual amounts) and open (planned), no bills, all paid, an actual
// amount other than the plan, and the font steps of a long amount inside the inner ring. Invented figures only.
import { describe, expect, it } from 'vitest';
import { monthFigures } from './calc';
import { amountSize, billsAmounts, billsProgress, innerRadius, insideCircle, middleWidth, splitCents } from './heroDonut';
import { formatEUR } from './format';
import type { Category, Dataset, Payment, Position } from './types';

const CATS: Category[] = [{ id: 'fix', name: 'Fixkosten', kind: 'expense', color: '#5B5BD6', sortOrder: 0 }];
const pos = (id: string, amount: number): Position => ({
  id,
  name: id,
  categoryId: 'fix',
  history: [{ validFrom: '2026-01', amount, frequency: 'monthly', dueMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }],
  createdAt: '2026-01-01T00:00:00.000Z',
  sortOrder: 0,
});
const paid = (positionId: string, plannedAmount: number, actualAmount: number): Payment => ({
  id: `${positionId}@2026-11`,
  positionId,
  period: '2026-11',
  status: 'paid',
  plannedAmount,
  actualAmount,
  paidAt: '2026-11-03T09:00:00.000Z',
});
const ds = (positions: Position[], payments: Payment[] = []): Dataset => ({ categories: CATS, positions, payments, oneOffs: [], monthClose: [], reminders: [], changeLog: [] });
const eur = (c: number) => formatEUR(c / 100, { fixed: true }).replace(/\s/g, ' ');

describe('Beträge: bezahlt (Ist) und noch offen (Plan)', () => {
  it('Beispiel: 100 (abgehakt, Ist 95), 200 offen, 50 offen → 33 % · 1 von 3; € 95,00 bezahlt · € 250,00 noch offen', () => {
    const f = monthFigures(ds([pos('a', 100), pos('b', 200), pos('c', 50)], [paid('a', 100, 95)]), '2026-11');
    const p = billsProgress(f.count, f.count - f.openCount);
    expect([p.percent, p.paid, p.count]).toEqual([33, 1, 3]);
    const a = billsAmounts(f);
    expect(a).toEqual({ kind: 'open', paid: 9500, open: 25000 });
    expect([eur(a.paid), eur(a.open)]).toEqual(['€ 95,00', '€ 250,00']);
  });
  it('Ist-Betrag ≠ Plan-Betrag: bezahlt zählt den Ist-Betrag, offen den Plan', () => {
    const f = monthFigures(ds([pos('a', 100), pos('b', 200)], [paid('a', 100, 123.45)]), '2026-11');
    expect(billsAmounts(f)).toEqual({ kind: 'open', paid: 12345, open: 20000 });
  });
  it('keine Rechnungen: „–“ / „keine Rechnungen“', () => {
    expect(billsAmounts(monthFigures(ds([]), '2026-11'))).toEqual({ kind: 'none', paid: 0, open: 0 });
  });
  it('alles bezahlt: nichts mehr offen', () => {
    const f = monthFigures(ds([pos('a', 100), pos('b', 50)], [paid('a', 100, 100), paid('b', 50, 49.99)]), '2026-11');
    expect(billsAmounts(f)).toEqual({ kind: 'all', paid: 14999, open: 0 });
  });
  it('Cent klein und gedämpft: „€ 3.120,00“ → „€ 3.120“ + „,00“', () => {
    expect(splitCents('€ 3.120,00')).toEqual(['€ 3.120', ',00']);
    expect(splitCents('–')).toEqual(['–', '']);
  });
});

describe('Mitte: Platz und Schriftstufen', () => {
  it('Block höchstens 150 px, bei kleinerem Ring Innen-Durchmesser − 2 × 12 px', () => {
    expect(innerRadius(236)).toBe(61);
    expect(middleWidth(1000)).toBe(150);
    expect(middleWidth(310)).toBeCloseTo((2 * 61 * 310) / 236 - 24, 6);
  });
  it('innerhalb des Kreises: jede Ecke drin; eine Ecke auf dem Rand zählt als berührt', () => {
    expect(insideCircle([{ left: -10, top: -10, right: 10, bottom: 10 }], 0, 0, 20)).toBe(true);
    expect(insideCircle([{ left: -20, top: -1, right: 0, bottom: 1 }], 0, 0, 20)).toBe(false);
  });

  // the layout of view B as the card draws it (a simple text model: 0,6 em per character)
  const layout = (amount: string, size: number) => {
    const [main, cent] = splitCents(amount);
    const cents = Math.round((size * 14) / 24);
    const width = main.length * 0.6 * size + cent.length * 0.6 * cents;
    const lines = [
      { h: size * 1.2, w: width, gap: 9 },
      { h: 11, w: 50, gap: 11 },
      { h: 1, w: 32, gap: 10 },
      { h: 15, w: 70, gap: 7 },
      { h: 11, w: 70, gap: 0 },
    ];
    const total = lines.reduce((a, l) => a + l.h + l.gap, 0);
    let y = -total / 2;
    return lines.map((l) => {
      const box = { left: -l.w / 2, right: l.w / 2, top: y, bottom: y + l.h };
      y += l.h + l.gap;
      return box;
    });
  };
  const fits = (amount: string, ring: number) => (size: number) => {
    const boxes = layout(amount, size);
    return insideCircle(boxes, 0, 0, innerRadius(ring)) && boxes.every((b) => b.right - b.left <= middleWidth(ring));
  };
  it('kurzer Betrag: 24 px', () => expect(amountSize(fits('€ 95,00', 303))).toBe(24));
  it('langer Betrag (€ 12.345,67) auf dem kleineren Ring: eine Stufe kleiner, nie umbrochen', () => {
    expect(amountSize(fits('€ 12.345,67', 303))).toBe(20);
  });
  it('passt gar nichts: die kleinste Stufe (18 px)', () => expect(amountSize(() => false)).toBe(18));
});
