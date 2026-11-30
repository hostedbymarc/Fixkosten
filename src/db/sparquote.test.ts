// sparquote: „Vom Gehalt“ and „investiert“ are stored additively – the Polster invariant of polster-stand-feld (#62)
// holds, export and import carry them, a file without them imports as before. Invented figures only.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { goldenDataset } from '../../tests/fixtures/golden-month';
import { exportBackup, importIntoEmpty, parseBackup, type BackupFile } from './backup';
import { FixkostenDB } from './db';
import { addCushionMove, confirmCushion, setCushionBalance, setInvested, setMoveFromSalary } from './kontoActions';
import { cushionBroken, readKonto, storedKonto, toKontoSettings } from './settings';
import { fromSalaryOf } from '../lib/sparquote';

const opened: FixkostenDB[] = [];
function newDb(): FixkostenDB {
  const db = new FixkostenDB(`sparquote-${crypto.randomUUID()}`);
  opened.push(db);
  return db;
}
afterEach(async () => {
  for (const db of opened.splice(0)) await db.delete();
});
const DAY = new Date(2026, 10, 20);

describe('Daten: additiv', () => {
  it('ohne die neuen Felder: leer, und der Standard je Quelle gilt', () => {
    const s = toKontoSettings({ cushionBalance: 300000, cushionMoves: [{ id: 'a', date: '2026-11-02', amount: 300000, source: 'manual' }] });
    expect(s.investedConfirmed).toEqual({});
    expect(s.cushionMoves[0]!.fromSalary).toBeUndefined();
    expect(fromSalaryOf(s.cushionMoves[0]!)).toBe(true);
    // nothing new is written for old data: byte for byte the same
    expect(storedKonto(s).investedConfirmed).toBeUndefined();
    expect(JSON.stringify(storedKonto(s).cushionMoves)).toBe(JSON.stringify(s.cushionMoves));
  });
  it('ungültige Werte fallen weg; gespeichert und gelesen bleibt alles gleich', () => {
    const s = toKontoSettings({
      cushionBalance: 300000,
      cushionMoves: [{ id: 'a', date: '2026-11-02', amount: 300000, source: 'manual', fromSalary: 'ja' }],
      investedConfirmed: { '2026-11': 100000, '2026-12': 0, nope: 5, '2027-01': -3 },
    });
    expect(s.cushionMoves[0]!.fromSalary).toBeUndefined();
    expect(s.investedConfirmed).toEqual({ '2026-11': 100000 });
    expect(toKontoSettings(storedKonto(s))).toEqual(s);
  });
});

describe('Aktionen', () => {
  it('„Vom Gehalt“ beim Einzahlen und im Verlauf: nur das Merkmal ändert sich, die Invariante hält', async () => {
    const db = newDb();
    await setCushionBalance(db, 1000000, DAY);
    const r = await addCushionMove(db, 40000, 'von Cash', DAY, false);
    await confirmCushion(db, '2026-11', 200000, DAY, 200000);
    let s = await readKonto(db);
    expect(s.cushionMoves.find((m) => m.id === r!.id)!.fromSalary).toBe(false);
    await setMoveFromSalary(db, r!.id, true);
    s = await readKonto(db);
    expect(s.cushionMoves.find((m) => m.id === r!.id)!.fromSalary).toBe(true);
    expect([s.cushionBalance, cushionBroken(s)]).toEqual([1240000, null]);
    // an unknown id: nothing changes
    await setMoveFromSalary(db, 'nope', false);
    expect(await readKonto(db)).toEqual(s);
  });
  it('„€ X investiert“: einmal je Monat, ändern ersetzt, Rückgängig nimmt es weg', async () => {
    const db = newDb();
    await setInvested(db, '2026-11', 100000);
    await setInvested(db, '2026-11', 120000);
    await setInvested(db, '2026-12', 5000);
    expect((await readKonto(db)).investedConfirmed).toEqual({ '2026-11': 120000, '2026-12': 5000 });
    await setInvested(db, '2026-11', null);
    expect((await readKonto(db)).investedConfirmed).toEqual({ '2026-12': 5000 });
  });
});

describe('Export und Import', () => {
  it('fromSalary und investedConfirmed reisen mit; ohne sie importiert die Datei wie bisher', async () => {
    const source = newDb();
    const ds = goldenDataset();
    await source.categories.bulkPut(ds.categories);
    await source.positions.bulkPut(ds.positions);
    await setCushionBalance(source, 1000000, DAY);
    await addCushionMove(source, 40000, 'von Cash', DAY, false);
    await setInvested(source, '2026-11', 100000);
    const file = parseBackup(JSON.parse(JSON.stringify(await exportBackup(source))));
    expect(file.settings?.fixkostenkonto?.investedConfirmed).toEqual({ '2026-11': 100000 });
    expect(file.settings?.fixkostenkonto?.cushionMoves?.map((m) => m.fromSalary)).toEqual([undefined, false]);

    const withFields = newDb();
    await importIntoEmpty(withFields, file);
    const a = await readKonto(withFields);
    expect([a.investedConfirmed, a.cushionMoves.map((m) => m.fromSalary), cushionBroken(a)]).toEqual([{ '2026-11': 100000 }, [undefined, false], null]);

    const konto = { ...file.settings!.fixkostenkonto! };
    delete konto.investedConfirmed;
    konto.cushionMoves = konto.cushionMoves!.map(({ fromSalary: _drop, ...m }) => m);
    const without: BackupFile = { ...file, settings: { ...file.settings, fixkostenkonto: konto } };
    const withoutFields = newDb();
    await importIntoEmpty(withoutFields, parseBackup(JSON.parse(JSON.stringify(without))));
    const b = await readKonto(withoutFields);
    expect([b.cushionBalance, b.investedConfirmed, b.cushionMoves.map((m) => fromSalaryOf(m)), cushionBroken(b)]).toEqual([1040000, {}, [false, true], null]);
  });
});
