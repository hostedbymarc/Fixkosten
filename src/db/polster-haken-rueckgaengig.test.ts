// polster-haken-rueckgaengig: (1) die bestätigte Rücklage zurücknehmen, (3) „Geht in den Polster“: Haken und
// Polster-Bewegung in einer Transaktion. Nachgebaute Daten: marc-jan-2027 (Topf 739,81, Rate 187,99, Überschuss 41,01).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { janDataset, janSettings, J_ACTIVE, J_START, J_TODAY } from '../../tests/fixtures/marc-jan-2027';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { toCents } from '../lib/polster';
import { haveSplit, reserveSummary } from '../lib/reserveSummary';
import { reserveConfirmed } from '../lib/statusLine';
import type { Dataset } from '../lib/types';
import { exportBackup, importIntoEmpty, parseBackup } from './backup';
import { FixkostenDB } from './db';
import {
  addCushionMove,
  addReservePull,
  answerMonthCheck,
  CushionNegativeError,
  deleteCushionMove,
  setAnchor,
  setCushionBalance,
  setMoveFromSalary,
  undoMonthCheck,
} from './kontoActions';
import {
  deletePositionForUndo,
  loadDataset,
  markPaid,
  markSkipped,
  removePayment,
  restoreDeletedPosition,
  restorePayment,
  setMonthAmount,
  updatePayment,
  updatePositionInfo,
} from './repo';
import { cushionBroken, KONTO_KEY, readKonto, storedKonto, type KontoSettings } from './settings';

const opened: FixkostenDB[] = [];
let name: string;
const openDb = (maxVersion?: number, as = name) => {
  const db = new FixkostenDB(as, { maxVersion });
  opened.push(db);
  return db;
};

beforeEach(() => {
  name = `phr-${crypto.randomUUID()}`;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(J_TODAY));
});
afterEach(async () => {
  vi.useRealTimers();
  for (const db of opened.splice(0)) await db.delete();
});

/** jede Aktion eine Minute später, wie am Gerät */
const later = () => vi.setSystemTime(new Date(Date.now() + 60_000));

async function fill(db: FixkostenDB, ds: Dataset, s: KontoSettings) {
  await db.transaction('rw', db.tables, async () => {
    await db.categories.bulkAdd(ds.categories);
    await db.positions.bulkAdd(ds.positions);
    await db.payments.bulkAdd(ds.payments);
    await db.monthClose.bulkAdd(ds.monthClose);
    await db.meta.put({ key: KONTO_KEY, value: storedKonto(s) });
  });
}

async function numbers(db: FixkostenDB) {
  const ds = await loadDataset(db);
  const s = await readKonto(db);
  const plan = monthPlan(ds, J_ACTIVE, s, J_START);
  return {
    pot: expectedBalance(ds, s),
    left: toCents(monthCard(ds, J_ACTIVE, plan, J_START).left!),
    rate: plan.current.transfer,
    canConfirm: !plan.state.monthDone,
    confirmed: reserveConfirmed(s.checks, J_ACTIVE, J_ACTIVE),
  };
}

describe('Rücklage-Bestätigung zurücknehmen', () => {
  const confirm = async (db: FixkostenDB) => {
    later();
    await answerMonthCheck(db, J_ACTIVE, true, new Date(), (await numbers(db)).rate);
  };
  const undo = async (db: FixkostenDB) => {
    later();
    await undoMonthCheck(db, J_ACTIVE);
  };

  it('1e: 739,81 → 927,80 → 739,81 → 927,80, Überschuss immer 41,01', async () => {
    const db = openDb();
    await fill(db, janDataset(), janSettings());
    const before = await readKonto(db);
    expect(await numbers(db)).toEqual({ pot: 739.81, left: 4101, rate: 187.99, canConfirm: true, confirmed: false });
    await confirm(db);
    expect(await numbers(db)).toMatchObject({ pot: 927.8, left: 4101, canConfirm: false, confirmed: true });
    await undo(db);
    expect(await numbers(db)).toEqual({ pot: 739.81, left: 4101, rate: 187.99, canConfirm: true, confirmed: false });
    expect(await readKonto(db)).toEqual(before); // Dezember bleibt bestätigt, sonst nichts geändert
    await confirm(db);
    expect(await numbers(db)).toMatchObject({ pot: 927.8, left: 4101, canConfirm: false, confirmed: true });
  });

  it('1f: nach der Bestätigung von Hand auf 739,81 gesetzt → Rückgängig lässt 739,81, danach bestätigen 927,80', async () => {
    const db = openDb();
    await fill(db, janDataset(), janSettings());
    await confirm(db);
    later();
    await setAnchor(db, 739.81, new Date());
    expect((await numbers(db)).pot).toBe(739.81);
    await undo(db);
    expect(await numbers(db)).toMatchObject({ pot: 739.81, canConfirm: true });
    await confirm(db);
    expect((await numbers(db)).pot).toBe(927.8);
  });

  it('Punkt 4: 927,80 decken bis April, „Bis März alles da“ ist der feste Zeitraum (laufender Monat und zwei danach)', async () => {
    const db = openDb();
    await fill(db, janDataset(), janSettings());
    await confirm(db);
    const ds = await loadDataset(db);
    const s = await readKonto(db);
    const sum = reserveSummary({ ds, plan: monthPlan(ds, J_ACTIVE, s, J_START), settings: s, start: J_START });
    expect(haveSplit(sum, J_START)).toEqual({ kind: 'all', horizon: '2027-03' });
  });

  it('1c: Extra-Buchungen aus dem Überschuss-Sheet bleiben; nichts bestätigt: keine Änderung', async () => {
    const db = openDb();
    await fill(db, janDataset(), janSettings());
    await undo(db);
    expect((await numbers(db)).pot).toBe(739.81);
    await confirm(db);
    later();
    await addReservePull(db, J_ACTIVE, 2000, new Date());
    expect((await numbers(db)).pot).toBe(947.8);
    const pulls = (await readKonto(db)).reservePulls;
    await undo(db);
    expect((await numbers(db)).pot).toBe(759.81);
    expect((await readKonto(db)).reservePulls).toEqual(pulls);
  });
});

/** Polster 18.102, Ziel 20.000 */
const polster = (extra: Partial<KontoSettings> = {}) =>
  janSettings({ cushionBalance: 1810200, cushionMoves: [{ id: 'start', date: '2026-10-01', amount: 1810200, source: 'start' }], ...extra });
const withSwitch = (on = true): Dataset => {
  const ds = janDataset();
  return { ...ds, positions: ds.positions.map((p) => (p.id === 'j-cash' && on ? { ...p, toCushion: true } : p)) };
};
const stand = async (db: FixkostenDB) => {
  const s = await readKonto(db);
  expect(cushionBroken(s)).toBeNull();
  return s.cushionBalance;
};
const moves = async (db: FixkostenDB) => (await readKonto(db)).cushionMoves.filter((m) => m.tick);
const tickCash = (db: FixkostenDB) => markPaid(db, 'j-cash', J_ACTIVE, 400);

describe('„Geht in den Polster“', () => {
  it('3l: 18.102 → Haken 18.502 (noch 1.498) → 450: 18.552, Überschuss −50 → Haken weg 18.102', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const { left } = await numbers(db);
    const tick = await tickCash(db);
    expect(tick.cushionMove).toMatchObject({ date: '2026-12-27', amount: 40000, source: 'manual', fromSalary: false, tick: { positionId: 'j-cash', period: J_ACTIVE, name: 'Cash' } });
    expect((await db.payments.get(tick.id)) as object).not.toHaveProperty('cushionMove');
    expect(await stand(db)).toBe(1850200);
    expect((await readKonto(db)).cushionGoal! - (await stand(db))!).toBe(149800);
    expect((await numbers(db)).left).toBe(left);
    await updatePayment(db, tick.id, { actualAmount: 450 });
    expect(await stand(db)).toBe(1855200);
    expect((await numbers(db)).left).toBe(left - 5000);
    await removePayment(db, tick.id);
    expect(await stand(db)).toBe(1810200);
    expect((await numbers(db)).left).toBe(left);
    expect(await moves(db)).toEqual([]);
  });

  it('schnelles Doppeltippen: ein Haken, eine Bewegung', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const ticks = await Promise.all([tickCash(db), tickCash(db), tickCash(db)]);
    expect(new Set(ticks.map((t) => t.id)).size).toBe(1);
    expect(ticks.filter((t) => t.cushionMove)).toHaveLength(1);
    expect(await moves(db)).toHaveLength(1);
    expect(await stand(db)).toBe(1850200);
    await Promise.all([removePayment(db, ticks[0]!.id), removePayment(db, ticks[0]!.id)]);
    expect(await stand(db)).toBe(1810200);
  });

  it('nichts nachbuchen: alter Haken ohne Bewegung bleibt ohne, auch bei neuem Betrag, Entfernen und Rückgängig', async () => {
    const db = openDb();
    await fill(db, withSwitch(false), polster());
    const tick = await tickCash(db);
    await updatePositionInfo(db, 'j-cash', { name: 'Cash', categoryId: 'j-sparen', toCushion: true });
    expect((await db.positions.get('j-cash'))?.toCushion).toBe(true);
    await updatePayment(db, tick.id, { actualAmount: 450 });
    const removed = await removePayment(db, tick.id);
    await restorePayment(db, removed!);
    expect(await moves(db)).toEqual([]);
    expect(await stand(db)).toBe(1810200);
  });

  it('Betrag 0: keine Bewegung; danach wieder ein Betrag: wieder genau eine', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const zero = await markPaid(db, 'j-cash', J_ACTIVE, 400, { actualAmount: 0 });
    expect([zero.cushionMove, await stand(db)]).toEqual([undefined, 1810200]);
    await updatePayment(db, zero.id, { actualAmount: 50 });
    expect([await stand(db), (await moves(db)).length]).toEqual([1815200, 1]);
    await updatePayment(db, zero.id, { actualAmount: 0 });
    expect([await stand(db), (await moves(db)).length]).toEqual([1810200, 0]);
  });

  it('Haken mit anderem Betrag, „Betrag für Jänner“ und „Entfallen → bezahlt“: die Bewegung hat den Ist-Betrag', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const tick = await markPaid(db, 'j-cash', J_ACTIVE, 400, { actualAmount: 380.5, note: ' bar ' });
    expect(await db.payments.get(tick.id)).toMatchObject({ plannedAmount: 400, actualAmount: 380.5, note: 'bar' });
    expect(await stand(db)).toBe(1848250);
    await setMonthAmount(db, 'j-cash', J_ACTIVE, 420, 'only');
    expect(await stand(db)).toBe(1852200);
    await removePayment(db, tick.id);
    const skipped = await markSkipped(db, 'j-cash', J_ACTIVE, 420);
    expect(await stand(db)).toBe(1810200);
    await markPaid(db, 'j-cash', J_ACTIVE, 420);
    expect((await db.payments.get(skipped.id))?.status).toBe('paid');
    expect(await stand(db)).toBe(1852200);
  });

  it('Haken weg löscht genau diese Bewegung; Rückgängig bringt dieselbe zurück', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const dec = await db.payments.get('j-cash-pay');
    const tick = await tickCash(db);
    await addCushionMove(db, 40000);
    const before = await readKonto(db);
    const removed = await removePayment(db, tick.id);
    expect(await stand(db)).toBe(1850200);
    await restorePayment(db, removed!);
    expect(await stand(db)).toBe(1890200);
    expect(new Set((await readKonto(db)).cushionMoves)).toEqual(new Set(before.cushionMoves));
    expect(await db.payments.get('j-cash-pay')).toEqual(dec);
  });

  it('Schalter aus, Art geändert, Position gelöscht: Bewegungen bleiben', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const tick = await tickCash(db);
    await updatePositionInfo(db, 'j-cash', { name: 'Cash', categoryId: 'j-freizeit' });
    expect((await db.positions.get('j-cash')) as object).not.toHaveProperty('toCushion');
    expect(await stand(db)).toBe(1850200);
    const move = (await moves(db))[0]!;
    expect(await deleteCushionMove(db, move.id)).toBe('locked');
    await setMoveFromSalary(db, move.id, true);
    expect((await moves(db))[0]!.fromSalary).toBe(false);
    const deleted = await deletePositionForUndo(db, 'j-cash');
    expect(await stand(db)).toBe(1850200);
    await restoreDeletedPosition(db, deleted);
    await removePayment(db, tick.id); // der Haken nimmt seine Bewegung mit, auch bei ausgeschaltetem Schalter
    expect(await stand(db)).toBe(1810200);
  });

  it('Position gelöscht: ohne Haken lässt sich der Eintrag löschen', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    await tickCash(db);
    await deletePositionForUndo(db, 'j-cash');
    const move = (await moves(db))[0]!;
    expect(move.tick?.name).toBe('Cash');
    expect(await deleteCushionMove(db, move.id)).toEqual(move);
    expect(await stand(db)).toBe(1810200);
  });

  it('Ausgabe mit Merker oder kein Polster: der Haken bucht nichts', async () => {
    const db = openDb();
    const ds = withSwitch();
    ds.positions = ds.positions.map((p) => (p.id === 'j-kredit' ? { ...p, toCushion: true } : p));
    await fill(db, ds, polster());
    expect((await markPaid(db, 'j-kredit', J_ACTIVE, 735)).cushionMove).toBeUndefined();
    await setCushionBalance(db, null);
    expect((await tickCash(db)).cushionMove).toBeUndefined();
    expect(await stand(db)).toBeNull();
  });

  it('Geld schon entnommen: Haken und Bewegung bleiben beide, nie ein Stand unter 0', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const tick = await tickCash(db);
    await addCushionMove(db, -1840000);
    await expect(removePayment(db, tick.id)).rejects.toBeInstanceOf(CushionNegativeError);
    await expect(updatePayment(db, tick.id, { actualAmount: 1 })).rejects.toBeInstanceOf(CushionNegativeError);
    expect((await db.payments.get(tick.id))?.actualAmount).toBe(400);
    expect(await stand(db)).toBe(10200);
  });
});

describe('Dexie v7 und Sicherung', () => {
  it('v6 → v7: Tabellen, Einstellungen, Beträge unverändert', async () => {
    const v6 = openDb(6);
    await fill(v6, janDataset(), janSettings());
    const before = { ds: await loadDataset(v6), konto: (await v6.meta.get(KONTO_KEY))?.value, n: await numbers(v6) };
    v6.close();
    const db = openDb();
    expect(await loadDataset(db)).toEqual(before.ds);
    expect(db.verno).toBe(7);
    expect((await db.meta.get(KONTO_KEY))?.value).toEqual(before.konto);
    expect((await db.meta.get('schemaVersion'))?.value).toBe(7);
    expect(await numbers(db)).toEqual(before.n);
  });

  it('Export und Import mit den neuen Feldern: gleich, der Haken nimmt seine Bewegung weiter mit', async () => {
    const db = openDb();
    await fill(db, withSwitch(), polster());
    const tick = await tickCash(db);
    const file = JSON.parse(JSON.stringify(await exportBackup(db)));
    const other = openDb(undefined, `${name}-b`);
    await importIntoEmpty(other, parseBackup(file));
    expect((await other.positions.get('j-cash'))?.toCushion).toBe(true);
    expect((await readKonto(other)).cushionMoves).toEqual((await readKonto(db)).cushionMoves);
    const ds = await loadDataset(other);
    const s = await readKonto(other);
    expect(reserveSummary({ ds, plan: monthPlan(ds, J_ACTIVE, s, J_START), settings: s, start: J_START }).available).toBe(73981);
    await removePayment(other, tick.id);
    expect(await stand(other)).toBe(1810200);
  });

  it('Datei v6 ohne die neuen Felder und mit kaputten Werten: Import geht, Schalter aus', async () => {
    const src = openDb();
    await fill(src, janDataset(), polster());
    const file = JSON.parse(JSON.stringify(await exportBackup(src)));
    file.schemaVersion = 6;
    expect(JSON.stringify(file)).not.toMatch(/toCushion|"tick"/);
    file.data.positions[0].toCushion = 'ja';
    file.settings.fixkostenkonto.cushionMoves[0].tick = { positionId: 'j-cash' };
    const db = openDb(undefined, `${name}-b`);
    await importIntoEmpty(db, parseBackup(file));
    expect((await db.positions.toArray()).some((p) => 'toCushion' in p)).toBe(false);
    expect(await moves(db)).toEqual([]);
    expect(await stand(db)).toBe(1810200);
  });
});
