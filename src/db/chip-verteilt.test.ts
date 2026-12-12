// chip-verteilt / verteilen-sheet: the chip at the bottom of the month card. Positive Überschuss → „Verteilen ›“ (no
// amount) while a row of „{Monat}-Überschuss“ is still open; every row booked → „✓ Verteilt ›“; negative → „€ X aus dem Polster ›“ as before. Built on the December case
// (tests/fixtures/quelle.ts, „Gleichmäßig“, salary 7.715,00, Polster 19.423,12 / 20.000,00). Only invented numbers.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { monthCard, planRows } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { addPeriods } from '../lib/period';
import { cushionOf, projectCushion } from '../lib/polster';
import { reserveSummary } from '../lib/reserveSummary';
import type { Dataset, Period } from '../lib/types';
import { chipOffer } from '../lib/verteilen';
import { FixkostenDB } from './db';
import { bookSurplus, setInvested, undoCushion, undoReserve } from './kontoActions';
import { readKonto, writeKonto, type KontoSettings } from './settings';

const TODAY = new Date(2026, 11, 4);

function dataset(salary = 7715): Dataset {
  const ds = quelleDataset('even');
  ds.monthClose = ds.monthClose.map((m) => (m.period === Q_ACTIVE ? { ...m, netSalary: salary } : m));
  return ds;
}
const settings = (extra: Partial<KontoSettings> = {}) =>
  quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30, ...extra });

/** what the chip of a month shows, as the month card computes it */
function chip(ds: Dataset, s: KontoSettings, period: Period = Q_ACTIVE) {
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const c = cushionOf(s);
  const proj = projectCushion(planRows(ds, plan, Q_START), c);
  const sum = reserveSummary({ ds, plan, settings: s, start: Q_START });
  const left = monthCard(ds, period, plan, Q_START, TODAY).left;
  return { offer: chipOffer({ settings: s, c, proj, sum, period, active: Q_ACTIVE, left }), left };
}

describe('Chip ohne Datenbank', () => {
  it('Überschuss > 0 → „Verteilen“ ohne Betrag; auch ohne Polster-Ziel und mit vollem Polster', () => {
    expect(chip(dataset(), settings())).toEqual({ offer: { kind: 'split' }, left: 3592.19 });
    expect(chip(dataset(), settings({ cushionGoal: null })).offer).toEqual({ kind: 'split' });
    expect(chip(dataset(), settings({ cushionBalance: 2000000 })).offer).toEqual({ kind: 'split' });
  });

  it('Überschuss < 0 → „€ X aus dem Polster“ wie bisher; schon genommen → kein Chip', () => {
    const { offer, left } = chip(dataset(2000), settings());
    expect(left).toBeLessThan(0);
    expect(offer).toEqual({ kind: 'out', amount: Math.round(-left! * 100) });
    expect(chip(dataset(2000), settings({ cushionConfirmed: { [Q_ACTIVE]: -100 } })).offer).toBeNull();
  });

  it('nichts mehr zu buchen (Polster voll, keine Rücklage offen) und „investiert“ an → „✓ Verteilt“', () => {
    const full = settings({ cushionBalance: 2000000, enabled: false });
    expect(chip(dataset(), full).offer).toEqual({ kind: 'split' });
    expect(chip(dataset(), { ...full, investedConfirmed: { [Q_ACTIVE]: 100 } }).offer).toEqual({ kind: 'done' });
    // a Polster row still open: „investiert“ alone is not everything
    expect(chip(dataset(), settings({ investedConfirmed: { [Q_ACTIVE]: 100 } })).offer).toEqual({ kind: 'split' });
  });

  it('späterer Monat: nie „✓ Verteilt“', () => {
    const next = addPeriods(Q_ACTIVE, 1);
    expect(chip(dataset(), settings(), next).offer?.kind).not.toBe('done');
  });
});

describe('Chip nach „buchen“ und „Rückgängig“ (verteilen-sheet, T)', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00'));
    name = `chip-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    vi.useRealTimers();
    db.close();
    await new FixkostenDB(name).delete();
  });

  it('Rücklage + Polster gebucht, Investiert offen → weiter „Verteilen“; alle drei → „✓ Verteilt“; eine zurück → „Verteilen“', async () => {
    const ds = dataset();
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'split' });
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519, cushion: 57688 }, 359219, TODAY);
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'split' });
    await bookSurplus(db, Q_ACTIVE, { invested: 176012 }, 233700, TODAY);
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'done' });
    await undoCushion(db, Q_ACTIVE, TODAY);
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'split' });
  });

  it('die ganze Rücklage (Überschuss danach 0) → „✓ Verteilt“; Rückgängig der Rücklage → „Verteilen“', async () => {
    const ds = dataset();
    await bookSurplus(db, Q_ACTIVE, { reserve: 359219 }, 359219, TODAY);
    const all = chip(ds, await readKonto(db));
    expect([all.left, all.offer]).toEqual([0, { kind: 'done' }]);
    await undoReserve(db, Q_ACTIVE);
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'split' });
    // „investiert“ alone, a Polster row still open: not everything
    await setInvested(db, Q_ACTIVE, 100);
    expect(chip(ds, await readKonto(db)).offer).toEqual({ kind: 'split' });
  });
});
