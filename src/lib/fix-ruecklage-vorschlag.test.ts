// fix-ruecklage-vorschlag: der Vorschlag „In die Rücklage“ zählt die Rate desselben Monats mit (sum.short statt
// „nötig − vorhanden“). Nachgebaute Daten: marc-jan-2027 und marc-dez-2026. Beträge in Cent.
import { describe, expect, it } from 'vitest';
import { marcDataset, marcSettings, M_ACTIVE, M_START } from '../../tests/fixtures/marc-dez-2026';
import { janDataset, janSettings, J_ACTIVE, J_START } from '../../tests/fixtures/marc-jan-2027';
import type { KontoSettings } from '../db/settings';
import { monthCard } from './monthCard';
import { monthPlan } from './monthPlan';
import { cushionOf, toCents } from './polster';
import { reserveSummary } from './reserveSummary';
import type { Dataset } from './types';
import { bookedOf, sheetDraft, sheetMissing } from './verteilen';

interface Case {
  name: string;
  ds: Dataset;
  s: KontoSettings;
  active: string;
  start: typeof J_START;
}

function sheet({ ds, s, active, start }: Case) {
  const plan = monthPlan(ds, active, s, start);
  const sum = reserveSummary({ ds, plan, settings: s, start });
  const card = monthCard(ds, active, plan, start);
  const left = toCents(card.left!);
  const missing = sheetMissing(s, sum, active, active, left);
  return { sum, left, missing, rate: toCents(plan.current.transfer), d: sheetDraft({ left, missing, c: cushionOf(s), booked: bookedOf(s, active), checked: {} }) };
}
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

/** both months × both modes × the pot from far too little to more than enough × a small and a large salary */
const CASES: Case[] = [];
for (const planMode of ['even', 'due'] as const) {
  for (let shift = -1500; shift <= 1500; shift += 73.37) {
    const pot = (c: Case): Case => ({ ...c, name: `${c.name} ${planMode} ${shift.toFixed(2)}`, s: { ...c.s, anchor: { ...c.s.anchor!, amount: Math.round((c.s.anchor!.amount + shift) * 100) / 100 } } });
    CASES.push(pot(jan({ planMode })), pot(jan({ planMode }, 6386)), pot(jan({ planMode }, 8000)), pot(dez({ planMode })));
  }
}

describe('Vorschlag: Rücklage / Polster / Investiert', () => {
  it('marc-jan-2027, Gleichmäßig: keine Zeile / 41,01 / 0', () => expect(rows(jan())).toEqual([null, 4101, 0]));
  it('marc-jan-2027, Bei Fälligkeit: 25,19 / 203,81 / 0', () => expect(rows(jan({ planMode: 'due' }))).toEqual([2519, 20381, 0]));
  it('marc-dez-2026: 686 / 577 / 2.229,19, Summe 3.492,19', () => {
    expect(rows(dez())).toEqual([68600, 57700, 222919]);
    expect(sheet(dez()).d!.surplus).toBe(349219);
  });
});

describe(`Eigenschaften (${CASES.length} Fälle)`, () => {
  it('die Summe der Zeilen ist der Überschuss, auf den Cent', () => {
    let n = 0;
    for (const c of CASES) {
      const { d, left } = sheet(c);
      if (!d) continue;
      n++;
      expect((d.reserve?.amount ?? 0) + (d.cushion?.amount ?? 0) + d.invested.amount, c.name).toBe(left);
    }
    expect(n).toBeGreaterThan(100);
  });

  it('Vorhanden + Rate + Vorschlag reicht genau, außer der Überschuss ist zu klein', () => {
    const seen = { exact: 0, small: 0, none: 0 };
    for (const c of CASES) {
      const { d, left, sum } = sheet(c);
      if (!d) continue;
      const have = sum.available + sum.toSet;
      if (d.reserve === null) {
        expect(have, c.name).toBeGreaterThanOrEqual(sum.needed);
        seen.none++;
      } else if (d.reserve.amount < left) {
        expect(have + d.reserve.amount, c.name).toBe(sum.needed);
        seen.exact++;
      } else {
        expect(have + left, c.name).toBeLessThanOrEqual(sum.needed);
        seen.small++;
      }
    }
    expect(Math.min(seen.exact, seen.small, seen.none), JSON.stringify(seen)).toBeGreaterThan(0);
  });

  // H (reserveSummary.horizon) ist der nächste Monat mit einer Zahlung ≥ ①. Mit fast leerem Topf wird ① nach dem
  // Bestätigen viel größer und H springt weiter: siehe „bekannte Ausnahme“ unten.
  it('nach „{Betrag} zur Seite gelegt“ steigt der Vorschlag nicht, solange H gleich bleibt', () => {
    const rises: string[] = [];
    const jumps: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const before = sheet(c);
      // marc-dez-2026: der Dezember ist schon bestätigt, ein zweites Mal geht in der App nicht
      if (!before.d || before.rate <= 0 || c.s.checks.some((x) => x.period === c.active && x.deposited)) continue;
      n++;
      const check = { period: c.active, deposited: true, amount: before.rate / 100, answeredAt: '2026-12-27T09:00:00.000Z' };
      const after = sheet({ ...c, s: { ...c.s, checks: [...c.s.checks.filter((x) => x.period !== c.active), check], receivedFor: c.active } });
      const a = before.d.reserve?.amount ?? 0;
      const b = after.d?.reserve?.amount ?? 0;
      if (b > a) (after.sum.horizon === before.sum.horizon ? rises : jumps).push(`${c.name}: ${a} → ${b}`);
    }
    expect(n).toBeGreaterThan(50);
    expect(rises).toEqual([]);
    // nur „Bei Fälligkeit“ mit fast leerem Topf
    expect(jumps.every((x) => x.includes(' due -'))).toBe(true);
  });

  it('bekannte Ausnahme: Bei Fälligkeit, Topf leer → H springt von März auf Oktober, Vorschlag 716 → 1.190,80', () => {
    const c = jan({ planMode: 'due', anchor: { amount: -1000, at: '2026-11-24T08:00:00.000Z' } }, 8000);
    const before = sheet(c);
    const check = { period: c.active, deposited: true, amount: before.rate / 100, answeredAt: '2026-12-27T09:00:00.000Z' };
    const after = sheet({ ...c, s: { ...c.s, checks: [...c.s.checks, check], receivedFor: c.active } });
    expect([before.sum.horizon, before.d!.reserve!.amount]).toEqual(['2027-03', 71600]);
    expect([after.sum.horizon, after.d!.reserve!.amount]).toEqual(['2027-10', 119080]);
  });

  it('ohne Bedarf keine Zeile Rücklage, Polster und Investiert nehmen alles', () => {
    let n = 0;
    for (const c of CASES) {
      const { d, left, sum } = sheet(c);
      if (!d || sum.available + sum.toSet < sum.needed) continue;
      n++;
      expect(d.reserve, c.name).toBeNull();
      expect((d.cushion?.amount ?? 0) + d.invested.amount, c.name).toBe(left);
    }
    expect(n).toBeGreaterThan(0);
  });
});
