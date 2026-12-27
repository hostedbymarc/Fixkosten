// rueckgaengig-vormonat: „Überschuss verteilen“ im vergangenen Monat (Dezember 2026, Jänner 2027 aktiv) zurücknehmen,
// und der Plan-Satz bei erhöhter Rücklage. Nachgebaute Daten: tests/fixtures/marc-jan-2027.ts.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectedBalance } from '../lib/kontoBalance';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { evenReason } from '../lib/planLegend';
import { reserveSummary } from '../lib/reserveSummary';
import { bookedOf } from '../lib/verteilen';
import { janDataset, janSettings, J_ACTIVE, J_PAST, J_START } from '../../tests/fixtures/marc-jan-2027';
import { FixkostenDB } from './db';
import { addReservePull, bookSurplus, setInvested, undoCushion } from './kontoActions';
import { readKonto, writeKonto, type KontoSettings } from './settings';

const TODAY = new Date(2026, 11, 27, 10);
const ds = janDataset();
let db: FixkostenDB;
let n = 0;
beforeEach(async () => {
  db = new FixkostenDB(`rueckgaengig-vormonat-${n++}`);
  await writeKonto(db, janSettings());
});
afterEach(async () => {
  await db.delete();
});

const left = (s: KontoSettings, period: string) => Math.round(monthCard(ds, period, monthPlan(ds, J_ACTIVE, s, J_START), J_START).left! * 100);
/** Dezember 3.492,19 und Jänner 41,01, die Rücklage 739,81 – in jedem Schritt */
async function steady() {
  const s = await readKonto(db);
  expect([left(s, J_PAST), left(s, J_ACTIVE)]).toEqual([349219, 4101]);
  expect(expectedBalance(ds, s)).toBe(739.81);
  return s;
}
/** everything but the date of the last change of the Stand */
const state = ({ cushionBalanceDate: _, ...s }: KontoSettings) => s;

describe('Rückgängig im vergangenen Monat', () => {
  it('Polster 577 gebucht, dann rückgängig: Stand und Verlauf wie vorher', async () => {
    const before = await steady();
    await bookSurplus(db, J_PAST, { cushion: 57700 }, 349219, TODAY);
    const booked = await steady();
    expect(booked.cushionBalance).toBe(2000000);
    expect(booked.cushionMoves.map((m) => m.id)).toEqual(['start', `m-${J_PAST}`]);
    await undoCushion(db, J_PAST, TODAY);
    const after = await steady();
    expect([after.cushionBalance, after.cushionMoves]).toEqual([1942300, before.cushionMoves]);
    // a goal reached stays celebrated, as in the active month
    expect({ ...state(after), cushionMilestones: null }).toEqual({ ...state(before), cushionMilestones: null });
  });

  it('Investiert gebucht, dann rückgängig: wie vorher', async () => {
    const before = await steady();
    await bookSurplus(db, J_PAST, { invested: 291519 }, 349219, TODAY);
    expect((await steady()).investedConfirmed).toEqual({ [J_PAST]: 291519 });
    await setInvested(db, J_PAST, null);
    expect(await steady()).toEqual(before);
  });

  it('beide gebucht, eine rückgängig: die andere bleibt', async () => {
    const both = () => bookSurplus(db, J_PAST, { cushion: 57700, invested: 291519 }, 349219, TODAY);
    await both();
    await undoCushion(db, J_PAST, TODAY);
    expect(bookedOf(await steady(), J_PAST)).toEqual({ reserve: 0, cushion: 0, invested: 291519 });
    await both();
    await setInvested(db, J_PAST, null);
    const s = await steady();
    expect(bookedOf(s, J_PAST)).toEqual({ reserve: 0, cushion: 57700, invested: undefined });
    expect(s.cushionBalance).toBe(2000000);
  });

  it('Buchungen des Jänners bleiben', async () => {
    await bookSurplus(db, J_PAST, { cushion: 50000, invested: 1000 }, 349219, TODAY);
    await bookSurplus(db, J_ACTIVE, { cushion: 4000, invested: 101 }, 4101, TODAY);
    await undoCushion(db, J_PAST, TODAY);
    await setInvested(db, J_PAST, null);
    const s = await steady();
    expect(bookedOf(s, J_ACTIVE)).toEqual({ reserve: 0, cushion: 4000, invested: 101 });
    expect(s.cushionBalance).toBe(1942300 + 4000);
    expect(s.cushionMoves.map((m) => m.id)).toEqual(['start', `m-${J_ACTIVE}`]);
  });
});

describe('Plan-Satz „Gleichmäßig“', () => {
  const why = async (period = J_ACTIVE) => {
    const s = await readKonto(db);
    const plan = monthPlan(ds, period, s, J_START);
    const sum = reserveSummary({ ds, plan, settings: s, start: J_START });
    return [sum.toSet, evenReason(plan, sum)];
  };
  it('ohne Erhöhung: ein Zwölftel; mit „Rücklage +€ 20“: kein Satz', async () => {
    expect(await why()).toEqual([18799, 'twelfth']);
    await addReservePull(db, J_ACTIVE, 2000, TODAY);
    expect(await why()).toEqual([20799, null]);
  });
  it('eine Erhöhung im vergangenen Monat ändert den Satz nicht', async () => {
    await addReservePull(db, J_PAST, 2000, TODAY);
    expect((await why())[1]).toBe('twelfth');
  });
  it('Monat bestätigt: der nächste Betrag ist wieder ein Zwölftel', async () => {
    await addReservePull(db, J_ACTIVE, 2000, TODAY);
    await writeKonto(db, { checks: [...(await readKonto(db)).checks, { period: J_ACTIVE, deposited: true, amount: 187.99, answeredAt: TODAY.toISOString() }] });
    expect(await why()).toEqual([18799, 'twelfth']);
  });
  it('knapper Topf und Erhöhung: „Etwas mehr“ bleibt', async () => {
    await writeKonto(db, { anchor: { amount: -297.81, at: '2026-11-24T08:00:00.000Z' } });
    await addReservePull(db, J_ACTIVE, 2000, TODAY);
    expect((await why())[1]).toEqual({ until: '2027-02' });
  });
});
