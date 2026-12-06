// aufraeumen-1, F: „Ab {Monat}“ setzt die Standard-Quelle der Position ab diesem Monat; frühere Monate bleiben gleich.
// Nur erfundene Testdaten (tests/fixtures/quelle.ts).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { accountIn, monthItems, paidFromOf } from '../lib/calc';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import type { Dataset, Period } from '../lib/types';
import { FixkostenDB } from './db';
import { loadDataset, markPaid, setPaidFrom, setPaidFromFrom } from './repo';

let name: string;
let db: FixkostenDB;
beforeEach(async () => {
  name = `f-${crypto.randomUUID()}`;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T10:00:00'));
  db = new FixkostenDB(name);
  const ds = quelleDataset('even');
  await db.transaction('rw', db.tables, async () => {
    await db.categories.bulkAdd(ds.categories);
    await db.positions.bulkAdd(ds.positions);
    await db.payments.bulkAdd(ds.payments);
    await db.oneOffs.bulkAdd(ds.oneOffs);
    await db.monthClose.bulkAdd(ds.monthClose);
  });
});
afterEach(async () => {
  vi.useRealTimers();
  db.close();
  await new FixkostenDB(name).delete();
});

const PAST: Period[] = Array.from({ length: 11 }, (_, i) => addPeriods('2026-01', i));
const kindOf = (ds: Dataset, id: string) => ds.categories.find((c) => c.id === ds.positions.find((p) => p.id === id)!.categoryId)!.kind;
const acc = (ds: Dataset, id: string, p: Period) => accountIn(ds, ds.positions.find((x) => x.id === id)!, kindOf(ds, id), p);
/**
 * what a past month booked: every item with its amount, account and tick, and the month card's ② Direkt, ③ and ④.
 * Not ①: for a month whose deposit is not confirmed it is a plan that looks ahead (like after an „Ab“ amount change).
 */
const past = (ds: Dataset) =>
  PAST.map((p) => {
    const plan = monthPlan(ds, p, quelleSettings('even'), Q_START);
    const card = monthCard(ds, p, plan, Q_START, new Date(2026, 11, 4));
    return { p, items: monthItems(ds, p, Q_START), direct: card.direct, wealth: card.wealth, unplanned: card.unplanned };
  });

describe('F: „Ab {Monat}“ gilt für Betrag und „Bezahlt aus“', () => {
  it('Garage (Direkt) ab Dezember aus der Rücklage: Standard neu, Jänner folgt, November und davor unverändert', async () => {
    const before = await loadDataset(db);
    // a ticked month in the past with its own choice stays as it is
    await setPaidFrom(db, 'q-garage', '2026-10', 'reserve');
    await markPaid(db, 'q-garage', '2026-10', 50);
    const withOwn = await loadDataset(db);
    await setPaidFromFrom(db, 'q-garage', Q_ACTIVE, 'reserve');
    const after = await loadDataset(db);
    const garage = after.positions.find((p) => p.id === 'q-garage')!;
    expect(garage.account).toBe('fixkostenkonto');
    expect(paidFromOf(after, garage, Q_ACTIVE)).toBeUndefined();
    for (const p of [Q_ACTIVE, '2027-01', '2027-06']) expect(acc(after, 'q-garage', p), p).toBe('fixkostenkonto');
    for (const p of PAST) expect(acc(after, 'q-garage', p), p).toBe(acc(withOwn, 'q-garage', p));
    expect(acc(after, 'q-garage', '2026-11')).toBe('girokonto');
    expect(acc(after, 'q-garage', '2026-10')).toBe('fixkostenkonto');
    // every past month: items, accounts and the month card identical
    expect(past(after)).toEqual(past(withOwn));
    expect(past(before).map((m) => m.p)).toEqual(PAST);
  });

  it('Baurechtszins (Rücklage) ab Dezember direkt; zurück ab Jänner auf Rücklage: Dezember bleibt direkt', async () => {
    const s = quelleSettings('even');
    const start = await loadDataset(db);
    await setPaidFromFrom(db, 'h-baurecht', Q_ACTIVE, 'direct');
    const a = await loadDataset(db);
    expect(a.positions.find((p) => p.id === 'h-baurecht')!.account).toBe('girokonto');
    expect(acc(a, 'h-baurecht', Q_ACTIVE)).toBe('girokonto');
    for (const p of PAST) expect(acc(a, 'h-baurecht', p), p).toBe(acc(start, 'h-baurecht', p));
    expect(past(a)).toEqual(past(start));
    // the Topf since the anchor (before December) does not move
    expect(expectedBalance(a, s)).toBe(expectedBalance(start, s));
    await setPaidFromFrom(db, 'h-baurecht', '2027-01', 'reserve');
    const b = await loadDataset(db);
    expect(acc(b, 'h-baurecht', Q_ACTIVE)).toBe('girokonto');
    expect(acc(b, 'h-baurecht', '2027-12')).toBe('fixkostenkonto');
    expect(past(b)).toEqual(past(start));
  });

  it('Standard noch einmal gewählt: eigene Werte ab dem Monat fallen weg, frühere bleiben', async () => {
    await setPaidFrom(db, 'q-garage', '2026-11', 'reserve');
    await setPaidFrom(db, 'q-garage', '2027-02', 'reserve');
    await setPaidFromFrom(db, 'q-garage', Q_ACTIVE, 'direct');
    const ds = await loadDataset(db);
    const garage = ds.positions.find((p) => p.id === 'q-garage')!;
    expect(garage.account).toBe('girokonto');
    expect(garage.paidFromIn).toEqual({ '2026-11': 'reserve' });
  });

  it('Vermögensaufbau: keine neue Standard-Quelle, nur dieser Monat', async () => {
    await setPaidFromFrom(db, 'g-etf', Q_ACTIVE, 'reserve');
    const ds = await loadDataset(db);
    expect(ds.positions.find((p) => p.id === 'g-etf')!.account).toBe(quelleDataset('even').positions.find((p) => p.id === 'g-etf')!.account);
  });
});
