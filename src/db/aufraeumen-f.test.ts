// aufraeumen-1, F: „Ab {Monat}“ setzt die Standard-Quelle der Position ab diesem Monat; frühere Monate bleiben gleich.
// Nur erfundene Testdaten (tests/fixtures/quelle.ts).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { accountIn, monthItems, paidFromOf } from '../lib/calc';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard, transferOf } from '../lib/monthCard';
import { reserveSummary } from '../lib/reserveSummary';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import type { KontoSettings } from './settings';
import type { Dataset, PaidFrom, Period } from '../lib/types';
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
 * what a past month shows in the app (plan of the active month December): every item with its amount, account and
 * tick, and the month card's ① (aufraeumen-1 F: frozen), ② Direkt, ③ and ④.
 */
const past = (ds: Dataset) => {
  const plan = monthPlan(ds, Q_ACTIVE, quelleSettings('even'), Q_START);
  return PAST.map((p) => {
    const card = monthCard(ds, p, plan, Q_START, new Date(2026, 11, 4));
    return { p, items: monthItems(ds, p, Q_START), reserve: card.reserve.total, direct: card.direct, wealth: card.wealth, unplanned: card.unplanned };
  });
};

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

// aufraeumen-1 F (Entscheidung): bestätigte Überweisung = ① des Monats (Ist), nie neu gerechnet; offen = Plan.
describe('F: bestätigter Monat behält sein ① auf den Cent', () => {
  const DEC = Q_ACTIVE;
  const JAN = '2027-01';
  const c = (v: number | null) => Math.round((v ?? NaN) * 100);
  const view = (ds: Dataset, s: KontoSettings, active: Period, today: Date) => {
    const plan = monthPlan(ds, active, s, Q_START);
    return { plan, dec: transferOf(ds, DEC, plan, Q_START), jan: transferOf(ds, JAN, plan, Q_START), card: monthCard(ds, DEC, plan, Q_START, today) };
  };
  const change = async (id: string, from: Period, to: PaidFrom) => {
    const a = await loadDataset(db);
    await setPaidFromFrom(db, id, from, to);
    return [a, await loadDataset(db)] as const;
  };
  const TODAY = new Date(2026, 11, 4);

  it('Fall 2: Dezember bestätigt 859,81 – Baurechtszins ab Jänner direkt: Dezember-Karte identisch', async () => {
    const s = quelleSettings('even');
    const [a, b] = await change('h-baurecht', JAN, 'direct');
    const [x, y] = [view(a, s, DEC, TODAY), view(b, s, DEC, TODAY)];
    expect([c(x.dec), c(y.dec)]).toEqual([85981, 85981]);
    expect(y.card).toEqual(x.card);
  });

  it('Fall 2: Steuerberater ab Jänner direkt: Dezember-Karte identisch, Jänner ① sinkt 627,60 → 95,34', async () => {
    const s = quelleSettings('even');
    const [a, b] = await change('h-steuer', JAN, 'direct');
    const [x, y] = [view(a, s, DEC, TODAY), view(b, s, DEC, TODAY)];
    expect([c(x.dec), c(y.dec)]).toEqual([85981, 85981]);
    expect(y.card).toEqual(x.card);
    expect([c(x.jan), c(y.jan)]).toEqual([62760, 9534]);
  });

  it('Fall 2: Baurechtszins ab Dezember direkt: ① bleibt 859,81; die 262,00 wandern nach ② (F gilt ab Dezember)', async () => {
    const s = quelleSettings('even');
    const [a, b] = await change('h-baurecht', DEC, 'direct');
    const [x, y] = [view(a, s, DEC, TODAY), view(b, s, DEC, TODAY)];
    expect([c(x.dec), c(y.dec), c(y.card.reserve.total)]).toEqual([85981, 85981, 85981]);
    expect(c(y.card.direct.total) - c(x.card.direct.total)).toBe(26200);
    expect([c(x.card.left), c(y.card.left)]).toEqual([358904, 332704]);
    expect([c(x.jan), c(y.jan)]).toEqual([62760, 49660]);
  });

  it('Fall 1: aktiv Jänner, Dezember bestätigt 290,49 – Baurechtszins ab Jänner direkt: Dezember bleibt 290,49', async () => {
    vi.setSystemTime(new Date('2027-01-04T10:00:00'));
    const today = new Date(2027, 0, 4);
    const s = quelleSettings('even', 142, 290.49);
    const [a, b] = await change('h-baurecht', JAN, 'direct');
    const [x, y] = [view(a, s, JAN, today), view(b, s, JAN, today)];
    expect([c(x.dec), c(y.dec)]).toEqual([29049, 29049]);
    expect(y.card).toEqual(x.card);
    const sum = (ds: Dataset, plan: typeof x.plan) => reserveSummary({ ds, plan, settings: s, start: Q_START, salaryPeriod: DEC }).toSet;
    expect([sum(a, x.plan), sum(b, y.plan)]).toEqual([29049, 29049]);
  });

  it('aktiver Monat NICHT bestätigt: Steuerberater ab Jänner direkt → ① Dezember sinkt 705,00 → 664,32', async () => {
    const s = quelleSettings('even', 142, null);
    const [a, b] = await change('h-steuer', JAN, 'direct');
    expect([c(view(a, s, DEC, TODAY).dec), c(view(b, s, DEC, TODAY).dec)]).toEqual([70500, 66432]);
  });

  it('Bestätigung zurückgenommen → ① wieder der Planwert', async () => {
    const ds = await loadDataset(db);
    const confirmed = quelleSettings('even');
    const back: KontoSettings = { ...confirmed, checks: confirmed.checks.map((x) => ({ ...x, deposited: false })) };
    const plan = monthPlan(ds, DEC, back, Q_START);
    expect(c(view(ds, confirmed, DEC, TODAY).dec)).toBe(85981);
    expect(c(view(ds, back, DEC, TODAY).dec)).toBe(c(plan.current.transfer));
    expect(c(view(ds, back, DEC, TODAY).dec)).toBe(70500);
  });
});
