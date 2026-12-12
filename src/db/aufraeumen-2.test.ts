// aufraeumen-2, K: „{Monat}-Überschuss verteilen“. Vorbelegung bei beiden Regeln, Frei = Rest (nie negativ, begrenzt),
// „Verteilen“ bucht genau die zwei Bewegungen der früheren Einzelbuttons, „Rückgängig“ nimmt beide zurück.
// Nachgebaut auf dem Dezember-Fall (tests/fixtures/quelle.ts, „Gleichmäßig“) mit Gehalt 7.715,00: Überschuss 3.592,19,
// fehlt bis Februar 1.255,19, Polster 19.423,12 von 20.000,00 (97 % · fehlt 576,88). Nur erfundene Zahlen.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { cushionOf, toCents } from '../lib/polster';
import { pullSuggestion, reserveSummary } from '../lib/reserveSummary';
import type { Dataset } from '../lib/types';
import { splitDraft } from '../lib/verteilen';
import { FixkostenDB } from './db';
import { addReservePull, bookSurplus, confirmCushion, undoCushion, undoReserve } from './kontoActions';
import { readKonto, writeKonto, type KontoSettings } from './settings';

const TODAY = new Date(2026, 11, 4);

function dataset(): Dataset {
  const ds = quelleDataset('even');
  ds.monthClose = ds.monthClose.map((m) => (m.period === Q_ACTIVE ? { ...m, netSalary: 7715 } : m));
  return ds;
}
const settings = (extra: Partial<KontoSettings> = {}) =>
  quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30, ...extra });

/** the month card and the Rücklage proposal, as „Dein Polster“ reads them */
function look(ds: Dataset, s: KontoSettings) {
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const left = toCents(monthCard(ds, Q_ACTIVE, plan, Q_START, TODAY).left!);
  const offer = pullSuggestion(reserveSummary({ ds, plan, settings: s, start: Q_START }), left);
  return { left, offer, topf: toCents(expectedBalance(ds, s)), cushion: s.cushionBalance };
}

describe('Vorbelegung und Frei (splitDraft)', () => {
  const ds = dataset();
  const s = settings();
  const { left, offer } = look(ds, s);

  it('Beispiel: Überschuss 3.592,19 · Rücklage 1.255,19 · Polster 576,88 · Frei 1.760,12', () => {
    expect([left, offer.missing, offer.amount]).toEqual([359219, 125519, 125519]);
    expect(splitDraft({ surplus: left, missing: offer.missing, c: cushionOf(s) })).toEqual({ surplus: 359219, reserve: 125519, cushion: 57688, free: 176012, room: 57688 });
  });

  it('Regel „Alles“: min(Rest, fehlt bis Ziel) · „Fester Anteil“: Anteil vom Rest, höchstens fehlt bis Ziel', () => {
    const c = (rule: 'all' | 'share', balance: number) => cushionOf(settings({ cushionRule: rule, cushionBalance: balance }));
    // Rest nach der Rücklage: 3.592,19 − 1.255,19 = 2.337,00
    expect(splitDraft({ surplus: 359219, missing: 125519, c: c('all', 1500000) })!.cushion).toBe(233700);
    expect(splitDraft({ surplus: 359219, missing: 125519, c: c('all', 1942312) })!.cushion).toBe(57688);
    expect(splitDraft({ surplus: 359219, missing: 125519, c: c('share', 1500000) })!.cushion).toBe(70110);
    expect(splitDraft({ surplus: 359219, missing: 125519, c: c('share', 1942312) })!.cushion).toBe(57688);
    // die Rücklage geändert: der Polster folgt der Regel auf dem neuen Rest
    expect(splitDraft({ surplus: 359219, missing: 125519, c: c('share', 1500000), reserve: 59219 })!.cushion).toBe(90000);
  });

  it('Frei = Überschuss − Rücklage − Polster, nie negativ; zu viel eingegeben → auf den Rest begrenzt', () => {
    const c = cushionOf(s);
    // Polster 500,00 statt 576,88 → Frei 1.837,00
    expect(splitDraft({ surplus: 359219, missing: 125519, c, cushion: 50000 })!.free).toBe(183700);
    // Rücklage über dem Überschuss: höchstens der Überschuss, dann nichts mehr für Polster und Frei
    expect(splitDraft({ surplus: 359219, missing: 125519, c, reserve: 900000 })).toMatchObject({ reserve: 359219, cushion: 0, free: 0 });
    // Polster über dem Rest: höchstens der Rest (und höchstens, was bis zum Ziel fehlt)
    expect(splitDraft({ surplus: 359219, missing: 125519, c: cushionOf(settings({ cushionBalance: 0 })), reserve: 300000, cushion: 900000 })).toMatchObject({ reserve: 300000, cushion: 59219, free: 0 });
    expect(splitDraft({ surplus: 359219, missing: 125519, c, cushion: 900000 })).toMatchObject({ cushion: 57688, free: 176012 });
    // negative Eingaben zählen als 0
    expect(splitDraft({ surplus: 359219, missing: 125519, c, reserve: -5, cushion: -5 })).toMatchObject({ reserve: 0, cushion: 0, free: 359219 });
    for (const [r, p] of [[0, 0], [100, 200], [359219, 1], [200000, 200000], [1, 359219]]) {
      const d = splitDraft({ surplus: 359219, missing: 125519, c, reserve: r, cushion: p })!;
      expect(d.free).toBeGreaterThanOrEqual(0);
      expect(d.reserve! + d.cushion! + d.free).toBe(359219);
    }
  });

  it('Zeilen ausblenden: nichts fehlt bis H → keine Rücklage; Polster voll oder ohne Ziel → kein Polster; Überschuss ≤ 0 → kein Block', () => {
    expect(splitDraft({ surplus: 359219, missing: 0, c: cushionOf(s) })).toMatchObject({ reserve: null, cushion: 57688, free: 301531 });
    expect(splitDraft({ surplus: 359219, missing: 125519, c: cushionOf(settings({ cushionBalance: 2000000 })) })).toMatchObject({ reserve: 125519, cushion: null, free: 233700 });
    expect(splitDraft({ surplus: 359219, missing: 125519, c: cushionOf(settings({ cushionGoal: null })) })).toMatchObject({ cushion: null });
    expect([splitDraft({ surplus: 0, missing: 1, c: cushionOf(s) }), splitDraft({ surplus: -100, missing: 1, c: cushionOf(s) })]).toEqual([null, null]);
  });
});

describe('Verteilen bucht wie die früheren Einzelbuttons', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00'));
    name = `verteilen-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    vi.useRealTimers();
    db.close();
    await new FixkostenDB(name).delete();
  });
  /** what is stored, without the Rücklage's id and time (they carry the clock) */
  const stored = (s: KontoSettings) => ({ ...s, reservePulls: s.reservePulls.map((r) => ({ period: r.period, amount: r.amount })) });

  it('genau zwei Bewegungen: reservePull 1.255,19 und Polster-Bestätigung 576,88 (mit dem Überschuss nach der Rücklage)', async () => {
    const ds = dataset();
    const start = await readKonto(db);
    const before = look(ds, start);
    // the former way: „In die Rücklage legen“, then „€ 576,88 eingezahlt“ under the Überschuss that is left then
    const other = new FixkostenDB(`${name}-einzeln`);
    await writeKonto(other, start);
    await addReservePull(other, Q_ACTIVE, 125519, TODAY);
    const afterPull = look(ds, await readKonto(other));
    expect(afterPull.left).toBe(before.left - 125519);
    await confirmCushion(other, Q_ACTIVE, 57688, TODAY, afterPull.left);
    const single = await readKonto(other);
    other.close();
    await new FixkostenDB(`${name}-einzeln`).delete();

    const r = await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 57688 }, before.left, TODAY);
    const one = await readKonto(db);
    expect(r.pullId).not.toBeNull();
    expect(r.stages).toEqual([100]);
    expect(stored(one)).toEqual(stored(single));
    expect(one.reservePulls).toHaveLength(1);
    expect(one.cushionMoves.length - start.cushionMoves.length).toBe(1);
    // Topf +1.255,19, Polster 20.000,00 (100 %), Übrig wie bei den Einzelbuchungen
    const after = look(ds, one);
    expect([after.topf - before.topf, after.cushion, after.left]).toEqual([125519, 2000000, afterPull.left]);
  });

  it('Beträge 0 werden nicht gebucht', async () => {
    const start = await readKonto(db);
    await bookSurplus(db, Q_ACTIVE, { reserve: 0, cushion: 57688 }, 359219, TODAY);
    let s = await readKonto(db);
    expect([s.reservePulls.length, s.cushionConfirmed[Q_ACTIVE]]).toEqual([0, 57688]);
    await undoReserve(db, Q_ACTIVE);
    await undoCushion(db, Q_ACTIVE, TODAY);
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 0 }, 359219, TODAY);
    s = await readKonto(db);
    expect([s.reservePulls.length, s.cushionConfirmed[Q_ACTIVE], s.cushionMoves]).toEqual([1, undefined, start.cushionMoves]);
  });

  it('Rückgängig entfernt beide → Ausgangswerte', async () => {
    const ds = dataset();
    const start = await readKonto(db);
    const before = look(ds, start);
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 57688 }, before.left, TODAY);
    await undoReserve(db, Q_ACTIVE);
    await undoCushion(db, Q_ACTIVE, TODAY);
    const back = await readKonto(db);
    expect(back.reservePulls).toEqual([]);
    expect(back.cushionConfirmed[Q_ACTIVE]).toBeUndefined();
    expect(back.cushionMoves).toEqual(start.cushionMoves);
    expect(look(ds, back)).toEqual(before);
  });
});
