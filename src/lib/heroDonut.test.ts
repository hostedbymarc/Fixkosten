// hero-donut: segments and shares of the ring, the order, a 0 € segment left out, a negative Überschuss, no net salary,
// the bills in the middle. Invented figures only.
import { describe, expect, it } from 'vitest';
import { billsProgress, donut, pct1 } from './heroDonut';

const row = (total: number) => ({ total, count: 1, items: [] });
function card(net: number | null, r: { direct: number; reserve: number; wealth: number; spielgeld: number }) {
  const left = net === null ? null : net - r.direct - r.reserve - r.wealth - r.spielgeld;
  return {
    salary: { value: net } as never,
    direct: row(r.direct),
    reserve: row(r.reserve),
    wealth: { ...row(r.wealth), notFromNet: 0 },
    unplanned: { ...row(r.spielgeld), other: 0, spent: 0 },
    left,
  };
}

describe('Donut: Anteile am Netto', () => {
  it('Beispiel: Netto 10.000 → Direkt 40 %, Überschuss 30 %, Spielgeld 12 %, Rücklage 10 %, Vermögensaufbau 8 %', () => {
    const d = donut(card(10000, { direct: 4000, reserve: 1000, wealth: 800, spielgeld: 1200 }));
    expect(d.rows.map((r) => [r.key, r.cents, pct1(r.share)])).toEqual([
      ['direkt', 400000, '40,0 %'],
      ['ueberschuss', 300000, '30,0 %'],
      ['spielgeld', 120000, '12,0 %'],
      ['ruecklage', 100000, '10,0 %'],
      ['vermoegen', 80000, '8,0 %'],
    ]);
    // the legend adds up to the net salary, to the cent
    expect(d.rows.reduce((a, r) => a + r.cents, 0)).toBe(1000000);
    expect(d.arcs.map((a) => a.part)).toEqual([0.4, 0.3, 0.12, 0.1, 0.08]);
    expect(d.shortfall).toBe(0);
  });
  it('nach Betrag absteigend sortiert; Cent-genau mit krummen Beträgen', () => {
    const d = donut(card(3456.78, { direct: 123.45, reserve: 1500.01, wealth: 0.5, spielgeld: 600 }));
    expect(d.rows.map((r) => r.key)).toEqual(['ruecklage', 'ueberschuss', 'spielgeld', 'direkt', 'vermoegen']);
    expect(d.rows.reduce((a, r) => a + r.cents, 0)).toBe(345678);
    expect(d.arcs.reduce((a, r) => a + r.part, 0)).toBeCloseTo(1, 10);
  });
  it('ein Segment mit 0 € entfällt (Ring und Legende)', () => {
    const d = donut(card(5000, { direct: 2000, reserve: 0, wealth: 0, spielgeld: 1000 }));
    expect(d.rows.map((r) => r.key)).toEqual(['direkt', 'ueberschuss', 'spielgeld']);
    expect(d.arcs).toHaveLength(3);
  });
  it('Überschuss genau 0: kein Überschuss-Segment', () => {
    const d = donut(card(3000, { direct: 2000, reserve: 1000, wealth: 0, spielgeld: 0 }));
    expect(d.rows.map((r) => r.key)).toEqual(['direkt', 'ruecklage']);
  });
});

describe('Donut: Überschuss < 0', () => {
  it('kein Überschuss-Segment; Kosten füllen den Ring; Fehlbetrag als Anteil der Kosten; Legende = Netto', () => {
    // costs 5.000, net 4.000 → gap 1.000 = 20 % of the costs
    const d = donut(card(4000, { direct: 3000, reserve: 1000, wealth: 0, spielgeld: 1000 }));
    expect(d.shortfall).toBe(100000);
    expect(d.rows.map((r) => r.key)).toEqual(['direkt', 'spielgeld', 'ruecklage', 'fehlbetrag']);
    expect(d.rows.at(-1)!.cents).toBe(-100000);
    expect(d.rows.reduce((a, r) => a + r.cents, 0)).toBe(400000);
    const parts = Object.fromEntries(d.arcs.map((a) => [a.key, a.part]));
    expect(parts.fehlbetrag).toBeCloseTo(0.2, 10);
    expect(parts.direkt).toBeCloseTo(0.6 * 0.8, 10);
    expect(d.arcs.reduce((a, r) => a + r.part, 0)).toBeCloseTo(1, 10);
    expect('ueberschuss' in parts).toBe(false);
  });
});

describe('Donut: kein Netto', () => {
  it('leerer Ring, keine Legende', () => {
    expect(donut(card(null, { direct: 2000, reserve: 0, wealth: 0, spielgeld: 0 }))).toEqual({ net: null, rows: [], arcs: [], shortfall: 0 });
  });
});

describe('Mitte: Fortschritt der Rechnungen', () => {
  it('11 von 19 → Ring 57,9 %, Anzeige 58 %', () => {
    const p = billsProgress(19, 11);
    expect(p.ratio! * 100).toBeCloseTo(57.89, 2);
    expect(p.percent).toBe(58);
  });
  it('kaufmännisch gerundet: 1 von 8 → 13 % (12,5)', () => {
    expect(billsProgress(8, 1).percent).toBe(13);
  });
  it('0 Rechnungen: kein Wert', () => {
    expect(billsProgress(0, 0)).toEqual({ paid: 0, count: 0, ratio: null, percent: null });
  });
  it('fast alles: 199 von 200 → 99 %, nicht 100 %', () => {
    expect(billsProgress(200, 199).percent).toBe(99);
  });
  it('alles bezahlt: 100 %', () => {
    expect(billsProgress(7, 7)).toMatchObject({ ratio: 1, percent: 100 });
  });
});
