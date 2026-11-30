// sparquote: q1, q2, „Vom Gehalt“ by source, a withdrawal from the salary, the period boundaries (start 25), no net.
// Invented figures only.
import { describe, expect, it } from 'vitest';
import type { CushionMove } from '../db/settings';
import { defaultFromSalary, fromSalaryOf, periodOfDay, permille, quoteText, sparquote } from './sparquote';

const card = (net: number | null, wealth: number, period = '2026-11') => ({ period, salary: { value: net } as never, wealth: { total: wealth, count: 1, items: [], notFromNet: 0 } });
const move = (date: string, amount: number, source: CushionMove['source'], fromSalary?: boolean): CushionMove => ({
  id: `${date}-${amount}`,
  date,
  amount,
  source,
  ...(fromSalary === undefined ? {} : { fromSalary }),
});
const line = (q: NonNullable<ReturnType<typeof sparquote>>) => [quoteText(q.q1), q.q2 === null ? null : quoteText(q.q2)];

describe('Sparquote: Beispiele', () => {
  it('Netto 10.000, Vermögensaufbau 800, Polster vom Gehalt 2.000, investiert 1.000 → 8,0 % · 38,0 %', () => {
    const q = sparquote(card(10000, 800), [move('2026-11-02', 200000, 'manual')], { '2026-11': 100000 }, 1)!;
    expect(line(q)).toEqual(['8,0', '38,0']);
    expect([q.wealth, q.cushion, q.invested, q.net]).toEqual([80000, 200000, 100000, 1000000]);
  });
  it('ohne Bestätigungen: nur q1', () => {
    expect(line(sparquote(card(10000, 800), [], {}, 1)!)).toEqual(['8,0', null]);
  });
  it('kaufmännisch gerundet, eine Nachkommastelle', () => {
    expect(permille(745, 10000)).toBe(75); // 7,45 → 7,5
    expect(permille(744, 10000)).toBe(74);
    expect(quoteText(permille(80500, 1088400))).toBe('7,4');
    expect(permille(-745, 10000)).toBe(-75);
  });
  it('Netto fehlt oder 0: keine Zeile', () => {
    expect(sparquote(card(null, 800), [], {}, 1)).toBeNull();
    expect(sparquote(card(0, 800), [], {}, 1)).toBeNull();
  });
  it('q2 nur, wenn höher als q1 (Entnahme größer als Einzahlung: kein q2)', () => {
    const q = sparquote(card(10000, 800), [move('2026-11-02', 50000, 'manual'), move('2026-11-03', -80000, 'manual', true)], {}, 1)!;
    expect(line(q)).toEqual(['8,0', null]);
  });
});

describe('„Vom Gehalt“: Standard je Quelle', () => {
  it('split → ja; eigene Einzahlung → ja; alles andere → nein', () => {
    expect(defaultFromSalary('split', 100)).toBe(true);
    expect(defaultFromSalary('manual', 100)).toBe(true);
    expect(defaultFromSalary('manual', -100)).toBe(false);
    expect(defaultFromSalary('gap', -100)).toBe(false);
    expect(defaultFromSalary('start', 100)).toBe(false);
    expect(defaultFromSalary('fix', 100)).toBe(false);
  });
  it('ein gespeicherter Wert gilt vor dem Standard', () => {
    expect(fromSalaryOf(move('2026-11-02', 100, 'manual', false))).toBe(false);
    expect(fromSalaryOf(move('2026-11-02', 100, 'start', true))).toBe(true);
  });
  it('nur Bewegungen vom Gehalt zählen; eine Entnahme vom Gehalt mindert q2', () => {
    const moves = [
      move('2026-11-02', 200000, 'manual'),
      move('2026-11-03', 100000, 'start'),
      move('2026-11-04', 50000, 'manual', false),
      move('2026-11-05', -40000, 'gap'),
    ];
    expect(line(sparquote(card(10000, 800), moves, {}, 1)!)).toEqual(['8,0', '28,0']);
    const out = [...moves, move('2026-11-06', -50000, 'manual', true)];
    expect(line(sparquote(card(10000, 800), out, {}, 1)!)).toEqual(['8,0', '23,0']);
  });
});

describe('Zeitraum des Monats (Monatsbeginn 25)', () => {
  it('24.11. gehört zu November, 25.11. zu Dezember', () => {
    expect(periodOfDay('2026-11-24', 25)).toBe('2026-11');
    expect(periodOfDay('2026-11-25', 25)).toBe('2026-12');
    expect(periodOfDay('2026-10-25', 25)).toBe('2026-11');
  });
  it('die Bewegung am 24. zählt für November, die am 25. für Dezember', () => {
    const moves = [move('2026-11-24', 100000, 'manual'), move('2026-11-25', 300000, 'manual')];
    expect(line(sparquote(card(10000, 800, '2026-11'), moves, {}, 25)!)).toEqual(['8,0', '18,0']);
    expect(line(sparquote(card(10000, 800, '2026-12'), moves, {}, 25)!)).toEqual(['8,0', '38,0']);
  });
  it('investiert zählt für den Monat, für den es bestätigt ist', () => {
    expect(line(sparquote(card(10000, 800, '2026-12'), [], { '2026-11': 100000 }, 25)!)).toEqual(['8,0', null]);
  });
});
