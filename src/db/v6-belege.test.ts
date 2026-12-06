// rücklage-quelle-und-ring, Belege nach dem Merge: Golden-Export v5 → v6 je Monat auf den Cent,
// alte Datei ohne neue Felder → gleiche Beträge. Nur erfundene Testdaten.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goldenDataset, goldenSettings, P1, P2 } from '../../tests/fixtures/golden-month';
import { quelleDataset, quelleSettings, Q_START } from '../../tests/fixtures/quelle';
import type { KontoSettings } from './settings';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { reserveSummary } from '../lib/reserveSummary';
import type { MonthStart } from '../lib/activeMonth';
import type { Dataset } from '../lib/types';
import { importIntoEmpty, parseBackup } from './backup';
import { FixkostenDB } from './db';
import { loadDataset } from './repo';

let name: string;
const opened: FixkostenDB[] = [];
const openDb = (maxVersion?: number) => {
  const db = new FixkostenDB(name, { maxVersion });
  opened.push(db);
  return db;
};

beforeEach(() => {
  name = `v6b-${crypto.randomUUID()}`;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T10:00:00'));
});
afterEach(async () => {
  vi.useRealTimers();
  for (const db of opened.splice(0)) db.close();
  await new FixkostenDB(name).delete();
});

const c = (v: number | null) => (v === null ? null : Math.round(v * 100));

/** Jeder Monat als aktiver Monat: ① ② ③ ④, Überschuss und reserveSummary() in Cent. */
function perMonth(ds: Dataset, s: KontoSettings, start: MonthStart) {
  return Array.from({ length: 14 }, (_, i) => {
    const active = addPeriods(P1, i);
    const plan = monthPlan(ds, active, s, start);
    const card = monthCard(ds, active, plan, start, new Date(2026, 11, 4));
    return {
      active,
      r1: c(card.reserve.total),
      r2: c(card.direct.total),
      r3: c(card.wealth.total),
      r4: c(card.unplanned.total),
      ueberschuss: c(card.left),
      summary: reserveSummary({ ds, plan, settings: s, start }),
    };
  });
}

/** Eine Datei wie vor dem Update: Schema 5, ohne paidFrom und reservePulls. */
function v5File(ds: Dataset) {
  return { format: 'fixkosten-backup', schemaVersion: 5, exportedAt: '2026-11-30T00:00:00.000Z', data: structuredClone(ds) };
}

async function fill(db: FixkostenDB, ds: Dataset) {
  await db.transaction('rw', db.tables, async () => {
    await db.categories.bulkAdd(ds.categories);
    await db.positions.bulkAdd(ds.positions);
    await db.payments.bulkAdd(ds.payments);
    await db.oneOffs.bulkAdd(ds.oneOffs);
    await db.monthClose.bulkAdd(ds.monthClose);
  });
}

const cases: [string, () => Dataset, KontoSettings, MonthStart][] = [
  [
    'Golden-Monat',
    () => {
      const ds = goldenDataset();
      ds.payments.push({ id: 'pay-miete', positionId: 'g-miete', period: P2, status: 'paid', plannedAmount: 900, actualAmount: 900, paidAt: '2026-12-01T09:00:00.000Z' });
      return ds;
    },
    goldenSettings({ balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' } }),
    1,
  ],
  ['Dezember-Fall (Rücklage)', () => quelleDataset('due'), quelleSettings('due'), Q_START],
];

describe('Golden: Export vor dem Update → Migration v6 → jeder Monat gleich auf den Cent', () => {
  for (const [label, make, s, start] of cases) {
    it(`${label}: v5-Datenbank → v6, alle Monatskarten ①②③④, Überschuss und reserveSummary() je Monat identisch`, async () => {
      const file = v5File(make());
      const before = perMonth(file.data, s, start);
      const v5 = openDb(5);
      await fill(v5, file.data);
      v5.close();
      const db = openDb();
      expect(db.verno).toBe(6);
      const after = await loadDataset(db);
      expect(after.positions.some((p) => p.paidFromIn)).toBe(false);
      expect(after.payments.some((p) => p.paidFrom)).toBe(false);
      expect(perMonth(after, s, start)).toEqual(before);
    });

    it(`${label}: v5-Datei importiert in v6 → gleiche Daten und gleiche Beträge je Monat`, async () => {
      const file = v5File(make());
      const before = perMonth(file.data, s, start);
      const db = openDb();
      await importIntoEmpty(db, parseBackup(structuredClone(file)));
      const after = await loadDataset(db);
      expect(after.payments).toEqual(file.data.payments);
      expect(after.monthClose).toEqual(file.data.monthClose);
      expect(perMonth(after, s, start)).toEqual(before);
    });
  }
});
