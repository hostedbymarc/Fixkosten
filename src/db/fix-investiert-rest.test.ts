// fix-investiert-rest: „Investiert“ ist immer der Rest des Vorschlags – Überschuss − Rücklage − Polster, in Cent,
// nie unter 0, unabhängig von den Haken. Dezember-Fall rekonstruiert (tests/fixtures/quelle.ts, „Gleichmäßig“,
// Gehalt 7.615,00): Überschuss 3.492,19, Rücklage 627,59, Polster 576,88 (19.423,12 von 20.000,00).
// fix-ruecklage-vorschlag: 627,59 = 1.255,19 − Rate 627,60 desselben Monats.
// Nur erfundene Zahlen.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quelleDataset, quelleSettings, Q_ACTIVE, Q_START } from '../../tests/fixtures/quelle';
import { monthCard } from '../lib/monthCard';
import { monthPlan } from '../lib/monthPlan';
import { cushionOf, toCents } from '../lib/polster';
import { reserveSummary } from '../lib/reserveSummary';
import type { Dataset } from '../lib/types';
import { bookedOf, sheetDraft, sheetMissing, type SheetRowKey } from '../lib/verteilen';
import { FixkostenDB } from './db';
import { bookSurplus, setInvested, undoReserve } from './kontoActions';
import { readKonto, writeKonto, type KontoSettings } from './settings';

const TODAY = new Date(2026, 11, 15);

function dataset(): Dataset {
  const ds = quelleDataset('even');
  ds.monthClose = ds.monthClose.map((m) => (m.period === Q_ACTIVE ? { ...m, netSalary: 7615 } : m));
  return ds;
}
const ds = dataset();
const settings = (extra: Partial<KontoSettings> = {}) =>
  quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30, ...extra });

type Checked = Partial<Record<SheetRowKey, boolean>>;
type Typed = { reserve?: number; cushion?: number };

/** the sheet as the month card feeds it (cents) */
function sheet(s: KontoSettings, checked: Checked = {}, typed: Typed = {}) {
  const plan = monthPlan(ds, Q_ACTIVE, s, Q_START);
  const left = toCents(monthCard(ds, Q_ACTIVE, plan, Q_START, TODAY).left!);
  const sum = reserveSummary({ ds, plan, settings: s, start: Q_START });
  return sheetDraft({ left, missing: sheetMissing(s, sum, Q_ACTIVE, Q_ACTIVE, left), c: cushionOf(s), booked: bookedOf(s, Q_ACTIVE), checked, typed })!;
}
const rows = (d: ReturnType<typeof sheet>) => [d.surplus, d.reserve!.amount, d.cushion!.amount, d.invested.amount];

describe('Ausgangslage', () => {
  it('Überschuss 3.492,19, Rücklage 627,59, Polster 576,88', () => {
    expect(rows(sheet(settings())).slice(0, 3)).toEqual([349219, 62759, 57688]);
  });
});

describe('Investiert = Überschuss − Rücklage − Polster (ohne Datenbank)', () => {
  const s = settings();
  it('a) nichts angehakt → 2.287,72', () => {
    const d = sheet(s);
    expect([d.invested.amount, d.invested.booked, d.count]).toEqual([228772, false, 0]);
  });
  it('b) nur Polster angehakt → 2.287,72', () => {
    const d = sheet(s, { cushion: true });
    expect([d.invested.amount, d.count]).toEqual([228772, 1]);
  });
  it('jede Kombination der Haken → 2.287,72', () => {
    const all: Checked[] = [{}, { reserve: true }, { cushion: true }, { invested: true }, { reserve: true, cushion: true }, { reserve: true, cushion: true, invested: true }];
    for (const checked of all) expect(sheet(s, checked).invested.amount).toBe(228772);
  });
  it('c) Polster auf 500,00 geändert, nichts angehakt → 2.364,60', () => {
    const d = sheet(s, {}, { cushion: 50000 });
    expect(rows(d)).toEqual([349219, 62759, 50000, 236460]);
  });
  it('d) Polster auf 3.000,00 geändert → 0,00, kein Minus', () => {
    // a Polster far from its goal, so 3.000,00 fits: the field is capped at the rest after the Rücklage (2.864,60)
    const far = settings({ cushionBalance: 1000000 });
    const d = sheet(far, {}, { cushion: 300000 });
    expect([d.cushion!.amount, d.invested.amount]).toEqual([286460, 0]);
    // the Dezember Polster: only 576,88 fit up to the goal – the field is capped there, Investiert stays the rest
    expect(sheet(s, {}, { cushion: 300000 }).invested.amount).toBe(228772);
  });
  it('nie ein Minus, auch nicht mit einer zu großen Rücklage', () => {
    const d = sheet(s, { reserve: true }, { reserve: 999999999 });
    expect([d.reserve!.amount, d.cushion!.amount, d.invested.amount]).toEqual([349219, 0, 0]);
  });
});

describe('mit gebuchten Zeilen', () => {
  let name: string;
  let db: FixkostenDB;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T10:00:00'));
    name = `fix-investiert-rest-${crypto.randomUUID()}`;
    db = new FixkostenDB(name);
    await writeKonto(db, settings());
  });
  afterEach(async () => {
    vi.useRealTimers();
    db.close();
    await new FixkostenDB(name).delete();
  });

  it('e) Rücklage gebucht mit 1.255,19, Polster offen mit 576,88 → 1.660,12', async () => {
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519 }, 349219, TODAY);
    const d = sheet(await readKonto(db));
    expect([d.reserve!.booked, d.cushion!.booked]).toEqual([true, false]);
    expect(rows(d)).toEqual([349219, 125519, 57688, 166012]);
    expect(sheet(await readKonto(db), { cushion: true }).invested.amount).toBe(166012);
  });

  it('f) Rücklage gebucht, Rückgängig, Feld auf 1.000,00 → 1.915,31', async () => {
    await bookSurplus(db, Q_ACTIVE, { reserve: 125519 }, 349219, TODAY);
    await undoReserve(db, Q_ACTIVE);
    const d = sheet(await readKonto(db), {}, { reserve: 100000 });
    expect([d.reserve!.booked, d.cushion!.booked, d.invested.booked]).toEqual([false, false, false]);
    expect(rows(d)).toEqual([349219, 100000, 57688, 191531]);
  });

  it('g) Investiert gebucht mit 1.660,12, danach Polster auf 500,00 → bleibt 1.660,12', async () => {
    await bookSurplus(db, Q_ACTIVE, { invested: 166012 }, 349219, TODAY);
    const d = sheet(await readKonto(db), {}, { cushion: 50000 });
    expect([d.cushion!.amount, d.cushion!.booked]).toEqual([50000, false]);
    expect(d.invested).toEqual({ key: 'invested', amount: 166012, booked: true });
  });

  it('gebucht wird genau der angezeigte Wert', async () => {
    const shown = sheet(await readKonto(db), { invested: true }, { cushion: 50000 });
    await bookSurplus(db, Q_ACTIVE, { invested: shown.invested.amount }, 349219, TODAY);
    expect((await readKonto(db)).investedConfirmed[Q_ACTIVE]).toBe(236460);
    await setInvested(db, Q_ACTIVE, null);
    expect((await readKonto(db)).investedConfirmed[Q_ACTIVE]).toBeUndefined();
  });
});
