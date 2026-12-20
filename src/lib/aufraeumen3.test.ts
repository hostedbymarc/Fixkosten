// aufraeumen-3: the formatter (R3), the one line under a position row (Board 19, a–f), R5, the legend of the plan
// (Board 20, Σ = nötig) and the Polster sentence with its ⓘ (Board 21) – invented data only.
import { describe, expect, it } from 'vitest';
import { changesSomething, planChangeLabel, visibleNextChange } from '../components/Chips';
import type { DueItem } from './calc';
import { dueItems } from './calc';
import { formatEUR } from './format';
import { monthPlan } from './monthPlan';
import { cushionCover } from './polster';
import { historyDate, polsterHead, polsterInfo, polsterSentence, ruleText } from './polsterText';
import { positionNote, positionNoteParts } from './positionNote';
import { dueGroups, planLegend } from './planLegend';
import { reserveSummary } from './reserveSummary';
import type { Category, PlanEntry, Position } from './types';
import { a3Dataset, a3Settings, A3_ACTIVE, A3_START } from '../../tests/fixtures/aufraeumen3';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';

const plain = (s: string) => s.replace(/[\s\u00a0\u202f]/g, ' ');
const TODAY = new Date(2026, 11, 20);
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe('R3: Formatierer ohne „,00“, echte Cent bleiben', () => {
  it('889,00 → € 889; 149,19; 0,12; −442,00 → −€ 442', () => {
    expect(plain(formatEUR(889))).toBe('€ 889');
    expect(plain(formatEUR(889, { fixed: true }))).toBe('€ 889');
    expect(plain(formatEUR(149.19))).toBe('€ 149,19');
    expect(plain(formatEUR(0.12))).toBe('€ 0,12');
    expect(plain(formatEUR(-442))).toBe('−€ 442');
    expect(plain(formatEUR(-442, { fixed: true }))).toBe('−€ 442');
  });
});

// ---- Board 19: one line under a position row ----
const cat: Category = { id: 'c', name: 'Fix', kind: 'expense', color: 'zinc', sortOrder: 0 };
const pos = (history: PlanEntry[], extra: Partial<Position> = {}): Position => ({ id: 'p', name: 'P', categoryId: 'c', history, createdAt: '2026-01-01T08:00:00.000Z', sortOrder: 0, ...extra });
const monthly = (validFrom: string, amount: number, extra: Partial<PlanEntry> = {}): PlanEntry => ({ validFrom, amount, frequency: 'monthly', dueMonths: ALL, ...extra });
function item(position: Position, extra: Partial<DueItem> = {}): DueItem {
  const plan = position.history.filter((e) => e.validFrom <= '2026-12').at(-1) ?? null;
  return { position, category: cat, kind: 'expense', period: '2026-12', plan, due: true, status: 'open', planned: plan?.amount ?? 0, delta: null, oneOffs: [], fromNet: true, unplanned: false, ...extra };
}
const once = (amount: number, dueDate: string): PlanEntry => ({ validFrom: dueDate.slice(0, 7), amount, frequency: 'once', dueMonths: [Number(dueDate.slice(5, 7))], dueDate });

describe('Board 19: Nebenzeile einer Positionszeile', () => {
  it('a) einmalig am {T.M.}', () => {
    expect(positionNote(item(pos([once(50, '2026-12-01')])), TODAY)).toBe('einmalig am 1.12.');
  });
  it('b) Rhythmus nur bei nicht monatlichen Zahlungen', () => {
    expect(positionNote(item(pos([{ validFrom: '2026-01', amount: 262, frequency: 'semiannual', dueMonths: [6, 12] }])), TODAY)).toBe('halbjährlich, Juni und Dezember');
    expect(positionNote(item(pos([{ validFrom: '2026-01', amount: 14, frequency: 'quarterly', dueMonths: [1, 4, 7, 10] }]), { period: '2027-01' }), TODAY)).toBe('vierteljährlich, Jänner, April, Juli, Oktober');
    expect(positionNote(item(pos([monthly('2026-01', 735)])), TODAY)).toBeNull();
  });
  it('c) statt € {geplant} geplant, wenn der Betrag abweicht', () => {
    const p = pos([monthly('2026-01', 100)]);
    const paid = item(p, { status: 'paid', payment: { id: 'x', positionId: 'p', period: '2026-12', status: 'paid', plannedAmount: 100, actualAmount: 95, paidAt: '2026-12-02T08:00:00.000Z' }, delta: -5 });
    expect(plain(positionNote(paid, TODAY)!)).toBe('statt € 100 geplant');
  });
  it('d) ab {Monat} € {neu} bei einer echten Änderung; mit Jahr, wenn nicht dieses oder nächstes Jahr', () => {
    expect(plain(positionNote(item(pos([monthly('2026-01', 350), monthly('2027-01', 400)])), TODAY)!)).toBe('ab Jänner € 400');
    expect(plain(positionNote(item(pos([monthly('2026-01', 350), monthly('2028-01', 400)])), TODAY)!)).toBe('ab Jänner 2028 € 400');
  });
  it('e) nicht vom Gehalt; f) nicht eingeplant', () => {
    expect(positionNote(item(pos([monthly('2026-01', 10)]), { fromNet: false }), TODAY)).toBe('nicht vom Gehalt');
    expect(positionNote(item(pos([monthly('2026-01', 10)]), { unplanned: true }), TODAY)).toBe('nicht eingeplant');
  });
  it('kombiniert: Reihenfolge a/b, c, d, e, f – verbunden mit „, “', () => {
    const p = pos([{ validFrom: '2026-01', amount: 262, frequency: 'semiannual', dueMonths: [6, 12] }, { validFrom: '2027-06', amount: 280, frequency: 'semiannual', dueMonths: [6, 12] }]);
    const paid = item(p, { status: 'paid', payment: { id: 'x', positionId: 'p', period: '2026-12', status: 'paid', plannedAmount: 262, actualAmount: 270, paidAt: '2026-12-02T08:00:00.000Z' }, delta: 8, fromNet: false });
    expect(positionNoteParts(paid, TODAY).map(plain)).toEqual(['halbjährlich, Juni und Dezember', 'statt € 262 geplant', 'ab Juni € 280', 'nicht vom Gehalt']);
    expect(plain(positionNote(item(pos([once(600, '2026-12-01')]), { fromNet: false, unplanned: true }), TODAY)!)).toBe('einmalig am 1.12., nicht vom Gehalt, nicht eingeplant');
  });
  it('Gerät nachgebaut: Chelsea Boots, Miete, Baurechtszins, Kredit, ETF Sparplan', () => {
    const rows = new Map(dueItems(a3Dataset(), A3_ACTIVE, A3_START).map((i) => [i.position.name, positionNote(i, TODAY)]));
    expect(plain(rows.get('Chelsea Boots')!)).toBe('einmalig am 1.12., statt € 600 geplant');
    expect(rows.get('Miete 1220 & 1160')).toBe('einmalig am 2.12., nicht vom Gehalt');
    expect(rows.get('Baurechtszins 1220')).toBe('halbjährlich, Juni und Dezember');
    expect(rows.get('Kredit 1220')).toBeNull();
    // ETF Sparplan: paid as planned (no c), „ab Jänner € 400“ at the same € 400 monthly is hidden (R5, no d)
    expect(rows.get('ETF Sparplan')).toBeNull();
  });
});

describe('R5: Änderungen, die nichts ändern, ausblenden', () => {
  it('gleicher Betrag und Rhythmus: ausgeblendet; die Daten bleiben', () => {
    const p = pos([monthly('2026-01', 14, { dueDay: 20 }), monthly('2027-01', 14, { dueDay: 20 })]);
    expect(changesSomething(p.history[0]!, p.history[1]!)).toBe(false);
    expect(visibleNextChange(p, '2026-12')).toBeNull();
    expect(p.history).toHaveLength(2);
  });
  it('gleicher Betrag, anderer Rhythmus: sichtbar', () => {
    const from: PlanEntry = { validFrom: '2026-01', amount: 14, frequency: 'quarterly', dueMonths: [1, 4, 7, 10] };
    const to: PlanEntry = { validFrom: '2027-01', amount: 14, frequency: 'semiannual', dueMonths: [1, 7] };
    expect(changesSomething(from, to)).toBe(true);
    expect(visibleNextChange(pos([from, to]), '2026-12')).toBe(to);
  });
  it('nach einer leeren Änderung zählt die nächste echte', () => {
    const p = pos([monthly('2026-01', 14), monthly('2027-01', 14), monthly('2027-06', 16)]);
    expect(plain(planChangeLabel(visibleNextChange(p, '2026-12')!, TODAY))).toBe('ab Juni € 16');
  });
});

describe('Board 20: Legende unter dem Balken', () => {
  it('Gerät nachgebaut: Schon da 739,81 · Vom Dezember-Gehalt 149,19 · Vom Jänner-Gehalt 686; Σ = nötig € 1.575', () => {
    const ds = a3Dataset();
    const s = a3Settings();
    const sum = reserveSummary({ ds, plan: monthPlan(ds, A3_ACTIVE, s, A3_START), settings: s, start: A3_START });
    const legend = planLegend(sum, A3_START);
    expect(legend.map((l) => [l.name, l.cents])).toEqual([
      ['Schon da', 73981],
      ['Vom Dezember-Gehalt', 14919],
      ['Vom Jänner-Gehalt', 68600],
    ]);
    expect(legend.reduce((a, l) => a + l.cents, 0)).toBe(sum.needed);
    expect(sum.needed).toBe(157500);
  });
  it('Σ Legende = nötig, Cent genau, in jedem Modus (erfundene Daten, mit Cent)', () => {
    for (const mode of ['even', 'due'] as const) {
      const ds = quelleDataset(mode);
      const s = quelleSettings(mode);
      const sum = reserveSummary({ ds, plan: monthPlan(ds, Q_ACTIVE, s, Q_START), settings: s, start: Q_START });
      if (sum.lead !== null) continue;
      expect(planLegend(sum, Q_START).reduce((a, l) => a + l.cents, 0)).toBe(sum.needed);
    }
  });
  it('„Fällig“: nach Monat gruppiert, in Datumsreihenfolge', () => {
    const ds = a3Dataset();
    const s = a3Settings();
    const sum = reserveSummary({ ds, plan: monthPlan(ds, A3_ACTIVE, s, A3_START), settings: s, start: A3_START });
    const groups = dueGroups(sum.next.slice(0, 5));
    expect(groups.map((g) => [g.period, g.payments.map((p) => p.name)])).toEqual([
      ['2027-01', ['Steuerberater', 'Entgelt Depot', 'Entgelt Konto']],
      ['2027-02', ['Öffis']],
      ['2027-04', ['Entgelt Depot']],
    ]);
    expect(groups[0]!.payments[0]!.saved).toBe(73981);
  });
});

describe('Board 21: Polster-Karte, Satz und ⓘ', () => {
  it('€ 577 bis zum Ziel · Ziel € 14.000; Satz und ⓘ aus cushionCover', () => {
    const ds = a3Dataset();
    const s = a3Settings();
    const head = polsterHead(s.cushionBalance!, s.cushionGoal);
    expect([plain(head.left), plain(head.right!)]).toEqual(['€ 577 bis zum Ziel', 'Ziel € 14.000']);
    const cover = cushionCover(monthPlan(ds, A3_ACTIVE, s, A3_START), s.cushionBalance!, s.cushionGoal);
    expect(polsterSentence(cover)).toBe(`Reicht für ${cover.months!.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Monate Fixkosten.`);
    expect(polsterInfo(cover)).toMatch(/^Mit Spielgeld: \d+,\d Monate\. Am Ziel: \d+,\d Monate, mit Spielgeld \d+,\d\.$/);
  });
  it('erfundene Zahlen: 5,7 Monate; Ziel erreicht; ohne Ziel nur der erste ⓘ-Satz', () => {
    const cover = { fixed: 300000, spielgeld: 30000, months: 5.7, monthsWithSpielgeld: 5.2, atGoal: 6, atGoalWithSpielgeld: 5.5 };
    expect(polsterSentence(cover)).toBe('Reicht für 5,7 Monate Fixkosten.');
    expect(polsterInfo(cover)).toBe('Mit Spielgeld: 5,2 Monate. Am Ziel: 6,0 Monate, mit Spielgeld 5,5.');
    expect(polsterInfo({ ...cover, atGoal: null, atGoalWithSpielgeld: null })).toBe('Mit Spielgeld: 5,2 Monate.');
    expect(polsterHead(1500000, 1400000)).toMatchObject({ left: 'Ziel erreicht', reached: true });
  });
  it('Regel im Klartext; Datum im laufenden Jahr ohne Jahreszahl', () => {
    expect(ruleText('all', 50)).toBe('Überschuss geht ganz in den Polster.');
    expect(ruleText('share', 30)).toBe('30 % vom Überschuss gehen in den Polster.');
    expect(historyDate('2026-12-19', TODAY)).toBe('19.12.');
    expect(historyDate('2025-12-19', TODAY)).toBe('19.12.2025');
  });
});
