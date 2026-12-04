// rücklage-quelle-und-ring: Dexie v6 (nur neue, optionale Felder) – alte Daten ergeben nach dem Update exakt dieselben
// Beträge; Export/Import mit und ohne „Bezahlt aus“ / „Rücklage +€ X“. Nur erfundene Testdaten.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goldenDataset, goldenSettings, P1, P2 } from '../../tests/fixtures/golden-month';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { reserveSummary } from '../lib/reserveSummary';
import type { Dataset } from '../lib/types';
import { exportBackup, importIntoEmpty, parseBackup } from './backup';
import { FixkostenDB } from './db';
import { loadDataset, markPaid, removePayment, setOneOffPaidFrom, setPaidFrom } from './repo';
import { readKonto, writeKonto } from './settings';

let name: string;
const opened: FixkostenDB[] = [];
const openDb = (maxVersion?: number) => {
  const db = new FixkostenDB(name, { maxVersion });
  opened.push(db);
  return db;
};

beforeEach(() => {
  name = `v6-${crypto.randomUUID()}`;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T10:00:00'));
});
afterEach(async () => {
  vi.useRealTimers();
  for (const db of opened.splice(0)) db.close();
  await new FixkostenDB(name).delete();
});

async function fill(db: FixkostenDB, ds: Dataset) {
  await db.transaction('rw', db.tables, async () => {
    await db.categories.bulkAdd(ds.categories);
    await db.positions.bulkAdd(ds.positions);
    await db.payments.bulkAdd(ds.payments);
    await db.oneOffs.bulkAdd(ds.oneOffs);
    await db.monthClose.bulkAdd(ds.monthClose);
  });
}

/** every month card from November 2026 to December 2027 and reserveSummary – the numbers of the app */
function numbers(ds: Dataset, active = P2) {
  const s = goldenSettings({ balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' } });
  const plan = monthPlan(ds, active, s, 1);
  const cards = Array.from({ length: 14 }, (_, i) => monthCard(ds, addPeriods(P1, i), plan, 1, new Date(2026, 11, 4)));
  return { cards, sum: reserveSummary({ ds, plan, settings: s, start: 1 }), plan: plan.months.map((m) => m.transfer) };
}

describe('Migration v5 → v6', () => {
  it('Golden-Daten ohne „Bezahlt aus“: Tabellen unverändert, alle Monatskarten und reserveSummary() gleich', async () => {
    const ds = goldenDataset();
    ds.payments.push({ id: 'pay-miete', positionId: 'g-miete', period: P2, status: 'paid', plannedAmount: 900, actualAmount: 900, paidAt: '2026-12-01T09:00:00.000Z' });
    const v5 = openDb(5);
    await fill(v5, ds);
    const before = await loadDataset(v5);
    v5.close();
    const db = openDb();
    expect(db.verno).toBe(6);
    const after = await loadDataset(db);
    expect(after).toEqual(before);
    expect((await db.meta.get('schemaVersion'))?.value).toBe(6);
    expect(numbers(after)).toEqual(numbers(before));
  });
});

describe('„Bezahlt aus“ in der Datenbank', () => {
  it('offen gewählt, dann abgehakt: der Haken übernimmt die Quelle; Standard entfernt das Feld wieder', async () => {
    const db = openDb();
    await fill(db, quelleDataset());
    const base = await loadDataset(db);
    await setPaidFrom(db, 'h-baurecht', Q_ACTIVE, 'direct');
    expect((await db.positions.get('h-baurecht'))?.paidFromIn).toEqual({ [Q_ACTIVE]: 'direct' });
    const paid = await markPaid(db, 'h-baurecht', Q_ACTIVE, 262);
    expect(paid.paidFrom).toBe('direct');
    // the standard of a Rücklage position is „Rücklage“: choosing it removes the field
    await setPaidFrom(db, 'h-baurecht', Q_ACTIVE, 'reserve');
    expect((await db.payments.get(paid.id))?.paidFrom).toBeUndefined();
    expect((await db.positions.get('h-baurecht'))?.paidFromIn).toBeUndefined();
    await removePayment(db, paid.id);
    expect(await loadDataset(db)).toEqual(base);
  });

  it('Einmalzahlung: eigene Quelle, null = wie ihr Monat', async () => {
    const db = openDb();
    const ds = quelleDataset();
    ds.oneOffs.push({ id: 'o1', positionId: 'h-baurecht', period: Q_ACTIVE, amount: 12, label: 'Nachzahlung' });
    await fill(db, ds);
    await setOneOffPaidFrom(db, 'o1', 'direct');
    expect((await db.oneOffs.get('o1'))?.paidFrom).toBe('direct');
    await setOneOffPaidFrom(db, 'o1', null);
    expect((await db.oneOffs.get('o1'))?.paidFrom).toBeUndefined();
  });
});

describe('Export/Import mit und ohne neue Felder', () => {
  it('mit „Bezahlt aus“ und „Rücklage +€ X“: Export → Import ergibt identische Daten und Zahlen', async () => {
    const source = openDb();
    await fill(source, quelleDataset());
    await setPaidFrom(source, 'h-baurecht', Q_ACTIVE, 'direct');
    await markPaid(source, 'h-baurecht', Q_ACTIVE, 262);
    await setPaidFrom(source, 'q-garage', Q_ACTIVE, 'reserve');
    await writeKonto(source, { ...quelleSettings(), reservePulls: [{ id: 'v1', period: Q_ACTIVE, amount: 125519, at: '2026-12-04T09:00:00.000Z' }] });
    const file = JSON.parse(JSON.stringify(await exportBackup(source)));
    expect(file.schemaVersion).toBe(6);
    expect(file.settings.fixkostenkonto.reservePulls).toHaveLength(1);
    name = `v6-${crypto.randomUUID()}`;
    const target = openDb();
    await importIntoEmpty(target, parseBackup(file));
    const a = await loadDataset(source);
    const b = await loadDataset(target);
    expect(b).toEqual(a);
    const sa = await readKonto(source);
    const sb = await readKonto(target);
    expect(sb.reservePulls).toEqual(sa.reservePulls);
    const plan = (ds: Dataset, s: typeof sa) => monthPlan(ds, Q_ACTIVE, s, Q_START).months.map((m) => m.transfer);
    expect(plan(b, sb)).toEqual(plan(a, sa));
    await new FixkostenDB(name).delete();
  });

  it('ohne neue Felder (v5-Datei): Import unverändert; unbekannte Werte werden verworfen', () => {
    const ds = quelleDataset();
    const v5 = { format: 'fixkosten-backup', schemaVersion: 5, exportedAt: '2026-11-01T00:00:00.000Z', data: { ...ds, changeLog: [], reminders: [] } };
    const parsed = parseBackup(structuredClone(v5));
    expect(parsed.data.positions).toEqual(ds.positions);
    expect(parsed.data.payments).toEqual(ds.payments);
    const broken = structuredClone(v5) as typeof v5 & { data: { payments: Record<string, unknown>[]; positions: Record<string, unknown>[] } };
    broken.data.payments.push({ id: 'x', positionId: 'h-baurecht', period: Q_ACTIVE, status: 'paid', plannedAmount: 262, actualAmount: 262, paidAt: '2026-12-01T09:00:00.000Z', paidFrom: 'bar' });
    (broken.data.positions[0] as Record<string, unknown>).paidFromIn = { [Q_ACTIVE]: 'direct', nope: 'reserve', '2027-01': 'x' };
    const clean = parseBackup(broken);
    expect(clean.data.payments.at(-1)!.paidFrom).toBeUndefined();
    expect(clean.data.positions[0]!.paidFromIn).toEqual({ [Q_ACTIVE]: 'direct' });
  });
});
