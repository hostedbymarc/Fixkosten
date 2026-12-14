// ruecklage-gekoppelt: „✓ Gebucht“ der Rücklage im Überschuss-Sheet ⇔ Wirkung in Monatskarte, Plan und Topf – nie eines
// ohne das andere. Fall nachgebaut (Testdaten): „Gleichmäßig“, planSalary 4.000, Kontostand 142 am 24.11.,
// Dezember bestätigt 946,81 (Ist ≠ Plan), Gehalt Dezember 10.884 und Jänner 5.300, Parqet 87 (Rücklage) im Dezember
// bezahlt, orderStartsAfter November, receivedFor Dezember, „Neuer Monat beginnt am“ 25, Buchung Rücklage 1.255,19.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { toCents } from '../lib/polster';
import { reserveSummary } from '../lib/reserveSummary';
import type { Dataset } from '../lib/types';
import { bookedOf } from '../lib/verteilen';
import { FixkostenDB } from './db';
import { bookSurplus, undoReserve } from './kontoActions';
import { readKonto, writeKonto, type KontoSettings } from './settings';

const DEC = Q_ACTIVE;
const JAN = addPeriods(DEC, 1);
const TODAY = new Date('2026-12-14T11:32:22+01:00');
const PULL = 125519;

function dataset(): Dataset {
  const ds = quelleDataset('even');
  ds.positions.push({
    id: 'h-parqet',
    name: 'Parqet',
    categoryId: 'g-ruecklage',
    history: [{ validFrom: '2026-01', amount: 87, frequency: 'annual', dueMonths: [12], dueDay: 5 }],
    createdAt: '2026-01-01T08:00:00.000Z',
    sortOrder: 81,
    account: 'fixkostenkonto',
  });
  ds.payments.push({ id: 'p-parqet', positionId: 'h-parqet', period: DEC, status: 'paid', plannedAmount: 87, actualAmount: 87, paidAt: '2026-12-05T08:00:00.000Z' });
  ds.monthClose = ds.monthClose.map((m) => (m.period === DEC ? { ...m, netSalary: 10884 } : m));
  ds.monthClose.push({ period: JAN, netSalary: 5300, updatedAt: '2026-12-01T08:00:00.000Z' });
  return ds;
}
const ds = dataset();
const settings = (): KontoSettings =>
  quelleSettings('even', 142, 946.81, {
    planSalary: 4000,
    anchor: { amount: 142, at: '2026-11-24T13:40:25Z' },
    checks: [{ period: DEC, deposited: true, amount: 946.81, answeredAt: '2026-11-26T09:00:00.000Z' }],
    orderStartsAfter: '2026-11',
    receivedFor: DEC,
  });

/** what the screens show (cents): Topf, ① and Überschuss Dezember, Plan ② vorhanden / gebraucht, Übrig Jänner */
function look(s: KontoSettings) {
  const plan = monthPlan(ds, DEC, s, Q_START);
  const card = (p: string) => monthCard(ds, p, plan, Q_START, TODAY);
  const sum = reserveSummary({ ds, plan, settings: s, start: Q_START });
  return {
    booked: bookedOf(s, DEC).reserve,
    topf: toCents(expectedBalance(ds, s)),
    t1: toCents(card(DEC).reserve.total),
    left: toCents(card(DEC).left!),
    have: sum.available,
    needed: sum.needed,
    jan: toCents(card(JAN).left!),
  };
}

/** the coupling: booked ⇔ every screen moved by exactly the booked amount */
function coupled(base: ReturnType<typeof look>, now: ReturnType<typeof look>) {
  const b = now.booked;
  expect([now.topf - base.topf, now.t1 - base.t1, base.left - now.left, now.have - base.have]).toEqual([b, b, b, b]);
}

describe('ruecklage-gekoppelt: Gebucht ⇔ Wirkung (bestätigt ≠ Plan, Folgegehalt eingetragen)', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    name = `ruecklage-gekoppelt-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    vi.useRealTimers();
    db.close();
    await new FixkostenDB(name).delete();
  });

  it('Ausgang: Topf 1.001,81 · ① Dezember 946,81 (bestätigt) · nichts gebucht', async () => {
    const l = look(await readKonto(db));
    expect([l.booked, l.topf, l.t1]).toEqual([0, 100181, 94681]);
  });

  it('Rücklage 1.255,19 gebucht → Topf 2.257,00 · ① 2.202,00 · Überschuss −1.255,19 · Plan ② 2.257,00 / 2.257,00', async () => {
    const base = look(await readKonto(db));
    await bookSurplus(db, DEC, { reserve: PULL }, base.left, TODAY);
    const s = await readKonto(db);
    expect(s.reservePulls).toEqual([expect.objectContaining({ period: DEC, amount: PULL })]);
    const l = look(s);
    expect([l.booked, l.topf, l.t1, l.left]).toEqual([PULL, 225700, 220200, base.left - PULL]);
    expect([l.have, l.needed]).toEqual([225700, 225700]);
    coupled(base, l);
    // the later salary plans with the higher pot: Jänner keeps more
    expect(l.jan).toBeGreaterThan(base.jan);
  });

  it('Rückgängig → nichts gebucht und jede Zahl wieder wie vorher', async () => {
    const base = look(await readKonto(db));
    await bookSurplus(db, DEC, { reserve: PULL }, base.left, TODAY);
    await undoReserve(db, DEC);
    const l = look(await readKonto(db));
    expect(l).toEqual(base);
  });

  it('Teilbeträge: jede Buchung wirkt genau um ihren Betrag, nie Gebucht ohne Wirkung', async () => {
    const base = look(await readKonto(db));
    for (const amount of [1, 50000, 87, PULL]) {
      await bookSurplus(db, DEC, { reserve: amount }, look(await readKonto(db)).left, TODAY);
      coupled(base, look(await readKonto(db)));
    }
  });
});
