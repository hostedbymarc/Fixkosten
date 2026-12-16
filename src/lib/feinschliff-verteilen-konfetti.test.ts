// feinschliff-verteilen-konfetti: der Auslöser der Feier (nur der Wechsel offen → alle bezahlt im aktiven Monat,
// Grundlage = Ringmitte), der Balken (nur angehakte oder gebuchte Zeilen) und „geändert · zurücksetzen“.
import { describe, expect, it } from 'vitest';
import { DEFAULT_KONTO } from '../db/settings';
import { FEIER, FEIER_MS, feierDone, feierLive, feierPeas } from './celebration';
import { ringFigures, ringProgress } from './heroDonut';
import { cushionOf } from './polster';
import { sheetChanged, sheetDraft, sheetShares, type SheetInput } from './verteilen';

const DEC = '2026-12';

describe('Feier: Auslöser nur beim Wechsel offen → alle bezahlt', () => {
  it('der letzte Haken im aktiven Monat', () => expect(feierLive({ period: DEC, done: false }, DEC, true, true)).toBe(true));
  it('nicht beim Laden (kein Vorher)', () => expect(feierLive(null, DEC, true, true)).toBe(false));
  it('nicht ohne Haken (Import, erstes Laden in Schritten)', () => expect(feierLive({ period: DEC, done: false }, DEC, true, false)).toBe(false));
  it('nicht, wenn es schon erledigt war', () => expect(feierLive({ period: DEC, done: true }, DEC, true, true)).toBe(false));
  it('nicht bei einem neuen aktiven Monat', () => expect(feierLive({ period: '2026-11', done: false }, DEC, true, true)).toBe(false));
  it('nicht beim Haken weg', () => expect(feierLive({ period: DEC, done: true }, DEC, false, true)).toBe(false));
  it('erneut nach Haken weg und wieder dran', () => {
    let before: { period: string; done: boolean } | null = null;
    const fired: boolean[] = [];
    for (const [done, ticked] of [
      [false, false], // laden
      [true, true], // letzter Haken
      [false, true], // Haken weg
      [true, true], // wieder dran
    ] as const) {
      fired.push(feierLive(before, DEC, done, ticked));
      before = { period: DEC, done };
    }
    expect(fired).toEqual([false, true, false, true]);
  });
});

describe('Feier: Grundlage ist die Ringmitte („x von n“)', () => {
  const bill = (paid: boolean) => ({ kind: 'expense' as const, fromNet: false, paid, amount: 10 });
  const wealth = (paid: boolean) => ({ kind: 'savings' as const, fromNet: true, paid, amount: 100 });
  it('alle Rechnungen bezahlt, Vermögensaufbau offen: nicht erledigt', () => {
    const f = ringFigures([bill(true), bill(true), wealth(false)]);
    expect([feierDone(f), ringProgress(f).paid, ringProgress(f).count]).toEqual([false, 2, 3]);
  });
  it('alles inklusive Vermögensaufbau: erledigt, genau wie 100 % in der Mitte', () => {
    const f = ringFigures([bill(true), bill(true), wealth(true)]);
    expect([feierDone(f), ringProgress(f).percent, ringProgress(f).paid, ringProgress(f).count]).toEqual([true, 100, 3, 3]);
  });
  it('nichts fällig: keine Feier', () => expect(feierDone(ringFigures([]))).toBe(false));
});

describe('Feier: Erbsen über dem Bildschirm, ca. 1,8 s', () => {
  it('Dauer', () => expect(FEIER_MS).toBe(1800));
  it('jede Erbse fällt bis zum unteren Rand und ist rechtzeitig fertig', () => {
    const peas = feierPeas(393, 852, FEIER.count, 8, DEC);
    expect(peas).toHaveLength(FEIER.count);
    for (const p of peas) {
      expect(p.endY + p.size).toBe(852);
      expect(p.delay + p.duration).toBeLessThanOrEqual(FEIER.maxDelay + FEIER.maxDuration + 1e-9);
      expect(p.x + p.size).toBeLessThanOrEqual(393);
    }
  });
});

const input = (extra: Partial<SheetInput> = {}): SheetInput => ({
  left: 100000,
  missing: 30000,
  c: { ...cushionOf(DEFAULT_KONTO), goal: 500000, balance: 100000 },
  booked: { reserve: 0, cushion: 0, invested: undefined },
  checked: {},
  ...extra,
});

describe('Balken: nur angehakte oder gebuchte Zeilen', () => {
  it('ohne Haken leer', () => expect(sheetShares(sheetDraft(input())!, {})).toEqual([0, 0, 0]));
  it('Rücklage angehakt: nur ihr Anteil', () => {
    const checked = { reserve: true };
    expect(sheetShares(sheetDraft(input({ checked }))!, checked)).toEqual([30, 0, 0]);
  });
  it('alle angehakt: zusammen 100 %', () => {
    const checked = { reserve: true, cushion: true, invested: true };
    const [a, b, f] = sheetShares(sheetDraft(input({ checked }))!, checked);
    expect(a + b + f).toBeCloseTo(100, 6);
    expect(a).toBe(30);
  });
  it('gebucht färbt auch ohne Haken', () => {
    const d = sheetDraft(input({ left: 70000, booked: { reserve: 30000, cushion: 0, invested: undefined } }))!;
    expect(sheetShares(d, {})[0]).toBe(30);
  });
});

describe('„geändert · zurücksetzen“', () => {
  it('Vorschlag: nicht geändert', () => expect(sheetChanged(input())).toEqual({ reserve: false, cushion: false }));
  it('derselbe Betrag getippt: nicht geändert', () => expect(sheetChanged(input({ typed: { reserve: 30000 } }))).toEqual({ reserve: false, cushion: false }));
  it('anderer Betrag: geändert, nur dieses Feld', () => expect(sheetChanged(input({ typed: { reserve: 74000 } }))).toEqual({ reserve: true, cushion: false }));
  it('zurücksetzen (getippt weg): wieder der Vorschlag', () => {
    const typed = sheetDraft(input({ typed: { reserve: 74000 } }))!;
    const reset = sheetDraft(input({ typed: { reserve: undefined } }))!;
    expect([typed.reserve!.amount, reset.reserve!.amount]).toEqual([74000, 30000]);
  });
  it('Investiert rechnet mit dem geänderten Betrag', () => {
    // fix-investiert-rest: the rest of the proposal, ticks aside
    for (const checked of [{}, { reserve: true }]) {
      const d = sheetDraft(input({ checked, typed: { reserve: 74000 } }))!;
      expect(d.invested.amount).toBe(100000 - 74000 - d.cushion!.amount);
    }
  });
  it('gebucht: nie geändert', () =>
    expect(sheetChanged(input({ left: 70000, booked: { reserve: 30000, cushion: 0, invested: undefined }, typed: { reserve: 1 } })).reserve).toBe(false));
});
