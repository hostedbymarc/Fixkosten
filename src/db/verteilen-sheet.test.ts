// verteilen-sheet: „{Monat}-Überschuss“ – nur Angehaktes wird gebucht, Rückgängig je Zeile, Verlaufseinträge löschen.
// Dezember-Fall (tests/fixtures/quelle.ts, „Gleichmäßig“, Gehalt 7.715,00): Überschuss 3.592,19, fehlt bis Februar
// 1.255,19, Polster 19.423,12 von 20.000,00, Topf 1.001,81. Nur erfundene Zahlen.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { cushionOf, toCents } from '../lib/polster';
import { reserveSummary } from '../lib/reserveSummary';
import { defaultFromSalary } from '../lib/sparquote';
import type { Dataset } from '../lib/types';
import { bookedOf, sheetDraft, sheetMissing, type SheetRowKey } from '../lib/verteilen';
import { FixkostenDB } from './db';
import {
  addCushionMove,
  balanceWithout,
  bookSurplus,
  confirmCushion,
  deleteCushionMove,
  moveDeletable,
  restoreCushionMove,
  setCushionBalance,
  setInvested,
  settleCushionDiff,
  undoCushion,
  undoReserve,
} from './kontoActions';
import { cushionBroken, readKonto, writeKonto, type KontoSettings } from './settings';

const TODAY = new Date(2026, 11, 4);
const JAN = addPeriods(Q_ACTIVE, 1);
const FEB = addPeriods(Q_ACTIVE, 2);

function dataset(): Dataset {
  const ds = quelleDataset('even');
  ds.monthClose = ds.monthClose.map((m) => (m.period === Q_ACTIVE ? { ...m, netSalary: 7715 } : m));
  return ds;
}
const ds = dataset();
const settings = (extra: Partial<KontoSettings> = {}) =>
  quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30, ...extra });

/** what the month cards, the pot and the sheet show (cents) */
function look(s: KontoSettings, checked: Partial<Record<SheetRowKey, boolean>> = {}, typed: { reserve?: number; cushion?: number } = {}, active = Q_ACTIVE) {
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const card = (p: string) => monthCard(ds, p, plan, Q_START, TODAY);
  const left = toCents(card(Q_ACTIVE).left!);
  const sum = reserveSummary({ ds, plan, settings: s, start: Q_START });
  const draft = sheetDraft({ left, missing: sheetMissing(s, sum, Q_ACTIVE, active, left), c: cushionOf(s), booked: bookedOf(s, Q_ACTIVE), checked, typed })!;
  return {
    topf: toCents(expectedBalance(ds, s)),
    polster: s.cushionBalance,
    dez: left,
    t1dez: toCents(card(Q_ACTIVE).reserve.total),
    t1jan: toCents(card(JAN).reserve.total),
    jan: toCents(card(JAN).left!),
    feb: toCents(card(FEB).left!),
    draft,
  };
}

describe('Zeilen ohne Datenbank (sheetDraft)', () => {
  const s = settings();
  it('beim Öffnen nichts angehakt: Knopf 0, Vorschläge wie bisher, Investiert = Rest des Vorschlags', () => {
    const { draft } = look(s);
    expect(draft.count).toBe(0);
    expect([draft.surplus, draft.reserve!.amount, draft.cushion!.amount, draft.invested.amount]).toEqual([359219, 125519, 57688, 176012]);
    expect([draft.reserve!.booked, draft.cushion!.booked, draft.invested.booked]).toEqual([false, false, false]);
  });
  it('Investiert je Kombination; Knopftext n', () => {
    const cases: [Partial<Record<SheetRowKey, boolean>>, number, number][] = [
      // fix-investiert-rest: Investiert hängt nicht von den Haken ab
      [{}, 176012, 0],
      [{ reserve: true }, 176012, 1],
      [{ cushion: true }, 176012, 1],
      [{ reserve: true, cushion: true }, 176012, 2],
      [{ invested: true }, 176012, 1],
      [{ reserve: true, cushion: true, invested: true }, 176012, 3],
    ];
    for (const [checked, invested, n] of cases) {
      const { draft } = look(s, checked);
      expect([draft.invested.amount, draft.count]).toEqual([invested, n]);
    }
  });
  it('Rücklage 500,00 eingetippt: Investiert 2.515,31, mit und ohne Haken', () => {
    expect(look(s, { reserve: true }, { reserve: 50000 }).draft.invested.amount).toBe(309219 - 57688);
    expect(look(s, {}, { reserve: 50000 }).draft.invested.amount).toBe(309219 - 57688);
    expect(look(s, { reserve: true, cushion: true }, { reserve: 50000 }).draft.invested.amount).toBe(309219 - 57688);
  });
  it('nie negativ; Investiert 0 zählt nicht für den Knopf', () => {
    const { draft } = look(s, { reserve: true, invested: true }, { reserve: 999999999 });
    expect([draft.reserve!.amount, draft.invested.amount, draft.count]).toEqual([359219, 0, 1]);
  });
});

describe('Buchen und Rückgängig', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00'));
    name = `verteilen-sheet-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    vi.useRealTimers();
    db.close();
    await new FixkostenDB(name).delete();
  });
  const numbers = (l: ReturnType<typeof look>) => [l.topf, l.polster, l.dez, l.t1dez, l.t1jan, l.jan, l.feb];

  it('Ausgang', async () => {
    expect(numbers(look(await readKonto(db)))).toEqual([100181, 1942312, 359219, 85981, 62760, 406940, 403940]);
  });

  it('nur Rücklage 500,00 → Polster unverändert, Topf 1.501,81 …', async () => {
    await bookSurplus(db, Q_ACTIVE, { reserve: 50000 }, 359219, TODAY);
    const s = await readKonto(db);
    const l = look(s);
    expect(numbers(l)).toEqual([150181, 1942312, 309219, 135981, 37760, 431940, 428940]);
    expect([s.cushionMoves.length, s.investedConfirmed[Q_ACTIVE], cushionBroken(s)]).toEqual([1, undefined, null]);
    // the row booked, the others open; Investiert = Überschuss − Rücklage − Polster (fix-investiert-rest: ticks aside)
    expect([l.draft.reserve, l.draft.cushion!.booked, l.draft.invested.amount]).toEqual([{ key: 'reserve', amount: 50000, booked: true }, false, 309219 - 57688]);
    expect(look(s, { cushion: true }).draft.invested.amount).toBe(309219 - 57688);
  });

  it('Rücklage 1.255,19 + Polster 576,88 → Polster 20.000,00, Topf 2.257,00 …; nur Polster zurück → 19.423,12, Topf bleibt', async () => {
    const r = await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 57688 }, 359219, TODAY);
    expect(r.stages).toEqual([100]);
    let s = await readKonto(db);
    expect(numbers(look(s))).toEqual([225700, 2000000, 233700, 211500, 20034, 449666, 446666]);
    expect(look(s).draft.invested).toEqual({ key: 'invested', amount: 176012, booked: false });
    await undoCushion(db, Q_ACTIVE, TODAY);
    s = await readKonto(db);
    expect([look(s).topf, s.cushionBalance, s.reservePulls.length, cushionBroken(s)]).toEqual([225700, 1942312, 1, null]);
  });

  it('Rückgängig je Zeile entfernt nur seine Buchung', async () => {
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 57688, invested: 176012 }, 359219, TODAY);
    const all = await readKonto(db);
    await undoReserve(db, Q_ACTIVE);
    let s = await readKonto(db);
    expect([s.reservePulls, s.cushionConfirmed[Q_ACTIVE], s.investedConfirmed[Q_ACTIVE]]).toEqual([[], 57688, 176012]);
    await writeKonto(db, all);
    await setInvested(db, Q_ACTIVE, null);
    s = await readKonto(db);
    expect([s.reservePulls.length, s.cushionConfirmed[Q_ACTIVE], s.investedConfirmed[Q_ACTIVE]]).toEqual([1, 57688, undefined]);
    await undoCushion(db, Q_ACTIVE, TODAY);
    s = await readKonto(db);
    expect([s.reservePulls.length, s.cushionConfirmed[Q_ACTIVE], s.cushionBalance]).toEqual([1, undefined, 1942312]);
  });

  it('nichts angehakt → keine Bewegung', async () => {
    const before = await readKonto(db);
    expect(look(before).draft.count).toBe(0);
    await bookSurplus(db, Q_ACTIVE, {}, 359219, TODAY);
    expect(await readKonto(db)).toEqual(before);
  });

  it('Monatswechsel nach reiner Rücklage: „✓ Gebucht“ bleibt, kein neues Rücklage-Angebot', async () => {
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519 }, 359219, TODAY);
    const s = await readKonto(db);
    const l = look(s, {}, {}, JAN);
    expect(sheetMissing(s, reserveSummary({ ds, plan: monthPlan(ds, Q_ACTIVE, s, Q_START), settings: s, start: Q_START }), Q_ACTIVE, JAN, l.dez)).toBe(0);
    expect(l.draft.reserve).toEqual({ key: 'reserve', amount: 125519, booked: true });
    expect(l.draft.surplus).toBe(359219);
  });
});

describe('Verlaufseintrag löschen (X)', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    name = `verlauf-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    db.close();
    await new FixkostenDB(name).delete();
  });

  it('test +100 und Entnommen −100: test löschen → 19.323,12; Entnommen löschen → 19.423,12; Rückgängig bringt ihn zurück', async () => {
    const test = (await addCushionMove(db, 10000, 'test', new Date(2026, 11, 10), true))!;
    const out = (await addCushionMove(db, -10000, undefined, new Date(2026, 11, 11), false))!;
    expect((await readKonto(db)).cushionBalance).toBe(1942312);
    expect(balanceWithout((await readKonto(db)).cushionMoves, test.id)).toBe(1932312);
    const gone = await deleteCushionMove(db, test.id);
    expect(typeof gone === 'object' && gone?.note).toBe('test');
    expect((await readKonto(db)).cushionBalance).toBe(1932312);
    await deleteCushionMove(db, out.id);
    let s = await readKonto(db);
    expect([s.cushionBalance, s.cushionMoves.length, cushionBroken(s)]).toEqual([1942312, 1, null]);
    await restoreCushionMove(db, gone as Exclude<typeof gone, string | null>);
    s = await readKonto(db);
    expect([s.cushionBalance, s.cushionMoves.length, cushionBroken(s)]).toEqual([1952312, 2, null]);
  });

  it('start, fix und m-JJJJ-MM nicht löschbar; manual und -diff schon', async () => {
    await setCushionBalance(db, 1950000, TODAY);
    await confirmCushion(db, Q_ACTIVE, 10000, TODAY, 359219);
    await settleCushionDiff(db, Q_ACTIVE, 369219, true, TODAY);
    const s = await readKonto(db);
    const by = (src: string) => s.cushionMoves.find((m) => m.source === src || m.id.startsWith(src))!;
    expect([moveDeletable(by('start')), moveDeletable(by('fix')), moveDeletable(by(`m-${Q_ACTIVE}`))]).toEqual([false, false, false]);
    const diff = s.cushionMoves.find((m) => m.id.includes('-diff'))!;
    expect(moveDeletable(diff)).toBe(true);
    for (const m of [by('start'), by('fix'), by(`m-${Q_ACTIVE}`)]) expect(await deleteCushionMove(db, m.id)).toBe('locked');
    await deleteCushionMove(db, diff.id);
    const after = await readKonto(db);
    expect([after.cushionConfirmed[Q_ACTIVE], cushionBroken(after)]).toEqual([10000, null]);
  });

  it('Σ < 0 → abgelehnt, nichts geschrieben', async () => {
    await writeKonto(db, settings({ cushionBalance: 0, cushionMoves: [] }));
    const plus = (await addCushionMove(db, 5000))!;
    await addCushionMove(db, -5000);
    const before = await readKonto(db);
    expect(await deleteCushionMove(db, plus.id)).toBe('negative');
    expect(await readKonto(db)).toEqual(before);
  });

  it('Entnehmen startet „Vom Gehalt“ aus, Einzahlen an (defaultFromSalary)', () => {
    expect([defaultFromSalary('manual', -1), defaultFromSalary('manual', 1)]).toEqual([false, true]);
  });
});
