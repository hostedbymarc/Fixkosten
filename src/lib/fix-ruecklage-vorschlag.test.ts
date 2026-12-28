// fix-ruecklage-vorschlag: der Vorschlag „In die Rücklage“ zählt die Rate desselben Monats mit (sum.short statt
// „nötig − vorhanden“) und deckt mindestens, was in diesem Monat fehlt (monthGap). Vorschlag = max(A, B), mindestens 0,
// höchstens der Überschuss. Nachgebaute Daten: marc-jan-2027 und marc-dez-2026. Beträge in Cent.
import { describe, expect, it } from 'vitest';
import { marcDataset, marcSettings, M_ACTIVE, M_START } from '../../tests/fixtures/marc-dez-2026';
import { janDataset, janSettings, J_ACTIVE, J_START } from '../../tests/fixtures/marc-jan-2027';
import type { KontoSettings } from '../db/settings';
import { monthCard } from './monthCard';
import { billsOf, monthPlan } from './monthPlan';
import { cushionOf, toCents } from './polster';
import { reserveSummary } from './reserveSummary';
import type { Dataset } from './types';
import { bookedOf, monthGap, sheetDraft, sheetMissing } from './verteilen';

interface Case {
  name: string;
  ds: Dataset;
  s: KontoSettings;
  active: string;
  start: typeof J_START;
}

function calc({ ds, s, active, start }: Case) {
  const plan = monthPlan(ds, active, s, start);
  const sum = reserveSummary({ ds, plan, settings: s, start });
  const card = monthCard(ds, active, plan, start);
  const left = toCents(card.left!);
  const gap = monthGap(ds, plan, start);
  const missing = sheetMissing(s, sum, active, active, left, gap);
  return { plan, sum, left, gap, missing, rate: toCents(plan.current.transfer), d: sheetDraft({ left, missing, c: cushionOf(s), booked: bookedOf(s, active), checked: {} }) };
}
/** jeder Fall wird nur einmal gerechnet */
function once<T>(make: (c: Case) => T): (c: Case) => T {
  const seen = new WeakMap<Case, T>();
  return (c) => {
    if (!seen.has(c)) seen.set(c, make(c));
    return seen.get(c)!;
  };
}
const sheet = once(calc);
const rows = (c: Case) => {
  const { d } = sheet(c);
  return [d!.reserve?.amount ?? null, d!.cushion?.amount ?? null, d!.invested.amount];
};

const jan = (extra: Partial<KontoSettings> = {}, salary?: number): Case => {
  const ds = janDataset();
  if (salary !== undefined) ds.monthClose = ds.monthClose.map((m) => (m.period === J_ACTIVE ? { ...m, netSalary: salary } : m));
  return { name: 'marc-jan-2027', ds, s: janSettings(extra), active: J_ACTIVE, start: J_START };
};
const dez = (extra: Partial<KontoSettings> = {}): Case => ({ name: 'marc-dez-2026', ds: marcDataset(), s: { ...marcSettings(), ...extra }, active: M_ACTIVE, start: M_START });

const anchored = (c: Case, amount: number, name: string): Case => ({ ...c, name, s: { ...c.s, anchor: { ...c.s.anchor!, amount: Math.round(amount * 100) / 100 } } });
const isConfirmed = (c: Case) => c.s.checks.some((x) => x.period === c.active && x.deposited);
/** „{Betrag} zur Seite gelegt“ */
const confirm = (c: Case): Case => {
  const check = { period: c.active, deposited: true, amount: sheet(c).rate / 100, answeredAt: '2026-12-27T09:00:00.000Z' };
  return { ...c, name: `${c.name} bestätigt`, s: { ...c.s, checks: [...c.s.checks.filter((x) => x.period !== c.active), check], receivedFor: c.active } };
};
/** den Vorschlag „In die Rücklage“ buchen */
const book = once((c): Case => {
  const amount = sheet(c).d?.reserve?.amount ?? 0;
  return amount > 0 ? { ...c, s: { ...c.s, reservePulls: [...c.s.reservePulls, { id: 'r', period: c.active, amount, at: '2026-12-27T10:00:00.000Z' }] } } : c;
});
/** die 349 (Parqet 87, Baurechtszins 262) sind im Dezember noch offen */
const unpaid = (c: Case): Case => ({ ...c, name: `${c.name} offen`, ds: { ...c.ds, payments: [] } });

/** die Rücklage am Ende jedes Monats: vom echten Stand aus, mit den geplanten Raten, minus jede offene Zahlung */
const potByMonth = once((c) => {
  const { plan } = sheet(c);
  const paid = new Set(c.ds.payments.filter((p) => p.status === 'paid').map((p) => `${p.positionId}@${p.period}`));
  const bills = (period: string) => billsOf(c.ds, period, c.start).reduce((a, b) => (paid.has(b.key) ? a : a + b.amount), 0);
  let pot = toCents(plan.balance);
  const out: { period: string; end: number }[] = [];
  if (plan.first.period !== c.active) out.push({ period: c.active, end: (pot -= bills(c.active)) });
  for (const m of plan.months) out.push({ period: m.period, end: (pot += toCents(m.transfer) - bills(m.period)) });
  return out;
});
const lowest = (c: Case, until: string) => Math.min(...potByMonth(c).filter((m) => m.period <= until).map((m) => m.end));

/** both months × both modes × the pot from far below 0 to more than enough × a small and a large salary */
const OPEN: Case[] = [];
for (const planMode of ['even', 'due'] as const) {
  for (let shift = -1500; shift <= 1500; shift += 73.37) {
    for (const c of [jan({ planMode }), jan({ planMode }, 6386), jan({ planMode }, 8000), dez({ planMode })]) OPEN.push(anchored(c, c.s.anchor!.amount + shift, `${c.name} ${planMode} ${shift.toFixed(2)}`));
  }
  for (let amount = 0; amount <= 1500; amount += 25) {
    OPEN.push(anchored(dez({ planMode }), amount, `marc-dez-2026 ${planMode} Anker ${amount}`));
    for (const salary of [5386, 6386, 8000]) OPEN.push(anchored(jan({ planMode }, salary), amount, `marc-jan-2027 ${planMode} ${salary} Anker ${amount}`));
  }
}
/** dazu jeder Fall nach „{Betrag} zur Seite gelegt“ (marc-dez-2026 ist es schon, ein zweites Mal geht in der App nicht) */
const PAIRS = OPEN.filter((c) => !isConfirmed(c) && sheet(c).rate > 0).map((c) => [c, confirm(c)] as const);
const PAID = [...OPEN, ...PAIRS.map((p) => p[1])];
const UNPAID = OPEN.filter((c) => c.active === M_ACTIVE).map(unpaid);
const CASES = [...PAID, ...UNPAID];

describe('Vorschlag: Rücklage / Polster / Investiert', () => {
  it('marc-jan-2027, Gleichmäßig: keine Zeile / 41,01 / 0', () => expect(rows(jan())).toEqual([null, 4101, 0]));
  it('marc-jan-2027, Bei Fälligkeit: 25,19 / 203,81 / 0', () => expect(rows(jan({ planMode: 'due' }))).toEqual([2519, 20381, 0]));
  it('marc-dez-2026: 686 / 577 / 2.229,19, Summe 3.492,19', () => {
    expect(rows(dez())).toEqual([68600, 57700, 222919]);
    expect(sheet(dez()).d!.surplus).toBe(349219);
  });

  // Anker 142 − 1.059,78: „Gleichmäßig“, Dezember bestätigt
  const low = () => anchored(dez({ planMode: 'even' }), 142 - 1059.78, 'Dezember, Stand unter 0');
  it('Stand −319,97, die 349 bezahlt: 319,97 / 577 / 2.595,22, danach nie unter 0', () => {
    const { plan, sum, gap, d } = sheet(low());
    expect([toCents(plan.balance), sum.available, sum.needed, sum.short, gap]).toEqual([-31997, 0, 157500, 0, 31997]);
    expect(rows(low())).toEqual([31997, 57700, 259522]);
    expect(d!.surplus).toBe(349219);
    const out = potByMonth(book(low()));
    expect(out[0]).toEqual({ period: '2026-12', end: 0 });
    expect(Math.min(...out.map((m) => m.end))).toBe(0);
  });
  it('Stand 29,03, die 349 noch offen: auch 319,97, Ende Dezember 0, danach nie unter 0', () => {
    const c = unpaid(low());
    const { plan, sum, gap } = sheet(c);
    expect([toCents(plan.balance), sum.needed, sum.short, gap]).toEqual([2903, 192400, 25549, 31997]);
    expect(rows(c)[0]).toBe(31997);
    const out = potByMonth(book(c));
    expect(out[0]).toEqual({ period: '2026-12', end: 0 });
    expect(Math.min(...out.map((m) => m.end))).toBe(0);
  });

  it('Vorhanden 40 → 49, Bei Fälligkeit: Zielmonat März → Oktober, Vorschlag 716 → 1.141,80', () => {
    const c = jan({ planMode: 'due', checks: [{ period: '2026-12', deposited: true, amount: 247, answeredAt: '2026-11-26T09:00:00.000Z' }] }, 8000);
    const [before, after] = [sheet(c), sheet(confirm(c))];
    expect([before.sum.available, before.sum.horizon, before.d!.reserve!.amount]).toEqual([4000, '2027-03', 71600]);
    expect([after.sum.available, after.sum.horizon, after.d!.reserve!.amount]).toEqual([4900, '2027-10', 114180]);
  });
});

describe(`Regeln (${PAID.length} Fälle, dazu ${UNPAID.length} mit offenen 349)`, { timeout: 30_000 }, () => {
  it('die Fälle: beide Modi, vor und nach dem Bestätigen, Stand unter und über 0', () => {
    expect([PAID.length, UNPAID.length]).toEqual([1158, 204]);
    for (const mode of ['even', 'due']) for (const done of [false, true]) expect(CASES.some((c) => c.s.planMode === mode && isConfirmed(c) === done)).toBe(true);
    expect(CASES.filter((c) => sheet(c).plan.balance < 0).length).toBeGreaterThan(100);
  });

  it('1 · der Vorschlag ist nie höher als der größere Wert von A und B', () => {
    for (const c of CASES) {
      const { d, sum, gap } = sheet(c);
      expect(d?.reserve?.amount ?? 0, c.name).toBeLessThanOrEqual(Math.max(sum.short, gap, 0));
    }
  });

  it('2 · reicht der Überschuss, fällt die Rücklage nach dem Buchen bis zum Zielmonat nie unter 0', () => {
    let n = 0;
    let onlyByGap = 0;
    for (const c of CASES) {
      const { missing, left, sum } = sheet(c);
      if (missing > left) continue;
      n++;
      if (missing > sum.short) onlyByGap++;
      expect(lowest(book(c), sum.horizon), c.name).toBeGreaterThanOrEqual(0);
    }
    expect(n).toBeGreaterThan(1000);
    expect(onlyByGap).toBeGreaterThanOrEqual(13);
  });

  it('3 · reicht der Überschuss nicht, ist der Vorschlag der ganze Überschuss', () => {
    let n = 0;
    let below = 0;
    for (const c of PAID) {
      const { d, missing, left, sum } = sheet(c);
      if (left <= 0) expect(d, c.name).toBeNull();
      if (left <= 0 || missing <= left) continue;
      n++;
      expect(d!.reserve!.amount, c.name).toBe(left);
      if (lowest(book(c), sum.horizon) < 0) below++;
    }
    expect(n).toBeGreaterThanOrEqual(16);
    expect(below).toBe(16);
  });

  it('4 · nach dem Bestätigen steigt der Vorschlag nur, wenn der Zielmonat später liegt', () => {
    let rises = 0;
    for (const [c, done] of PAIRS) {
      const [a, b] = [sheet(c), sheet(done)];
      if ((b.d?.reserve?.amount ?? 0) <= (a.d?.reserve?.amount ?? 0)) continue;
      rises++;
      expect(b.sum.horizon > a.sum.horizon, c.name).toBe(true);
    }
    expect(rises).toBeGreaterThan(0);
  });

  it('5 · die Summe der Zeilen ist der Überschuss, auf den Cent', () => {
    let n = 0;
    for (const c of CASES) {
      const { d, left } = sheet(c);
      if (!d) continue;
      n++;
      expect((d.reserve?.amount ?? 0) + (d.cushion?.amount ?? 0) + d.invested.amount, c.name).toBe(left);
    }
    expect(n).toBeGreaterThan(1000);
  });

  it('ohne Bedarf keine Zeile Rücklage, Polster und Investiert nehmen alles', () => {
    let n = 0;
    for (const c of CASES) {
      const { d, left, sum, gap } = sheet(c);
      if (!d || sum.short > 0 || gap > 0) continue;
      n++;
      expect(d.reserve, c.name).toBeNull();
      expect((d.cushion?.amount ?? 0) + d.invested.amount, c.name).toBe(left);
    }
    expect(n).toBeGreaterThan(0);
  });
});
