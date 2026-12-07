// aufraeumen-1: keine Rechnung ändert sich. monthCard(), monthPlan(), reserveSummary() und bigMonthCover() je aktivem
// Monat (14 Monate, zwei Datensätze, beide Modi) gegen den Stand von main vor dem Sprint (tests/golden/aufraeumen-1.json).
// Nur erfundene Testdaten. Neu erzeugen nur mit GOLDEN_WRITE=1 und nur auf dem Stand vor einer Änderung.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { goldenDataset, goldenSettings, P1, P2 } from '../../tests/fixtures/golden-month';
import { quelleDataset, quelleSettings, Q_START } from '../../tests/fixtures/quelle';
import type { KontoSettings } from '../db/settings';
import type { MonthStart } from './activeMonth';
import { monthCard } from './monthCard';
import { bigMonthFrom, monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { bigMonthCover, reserveSummary } from './reserveSummary';
import type { Dataset } from './types';

const FILE = 'tests/golden/aufraeumen-1.json';
const TODAY = new Date(2026, 11, 4);

function golden(): Dataset {
  const ds = goldenDataset();
  ds.payments.push({ id: 'pay-miete', positionId: 'g-miete', period: P2, status: 'paid', plannedAmount: 900, actualAmount: 900, paidAt: '2026-12-01T09:00:00.000Z' });
  return ds;
}

const cases: [string, Dataset, KontoSettings, MonthStart][] = [
  ['golden-due', golden(), goldenSettings({ balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' } }), 1],
  ['golden-even', golden(), goldenSettings({ planMode: 'even', balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' } }), 1],
  ['quelle-even', quelleDataset('even'), quelleSettings('even'), Q_START],
  ['quelle-due', quelleDataset('due'), quelleSettings('due'), Q_START],
];

function compute() {
  const out: Record<string, unknown> = {};
  for (const [name, ds, s, start] of cases) {
    out[name] = Array.from({ length: 14 }, (_, i) => {
      const active = addPeriods(P1, i);
      const plan = monthPlan(ds, active, s, start);
      const card = monthCard(ds, active, plan, start, TODAY);
      const sum = reserveSummary({ ds, plan, settings: s, start });
      const big = bigMonthFrom(plan, active);
      const cover = big ? bigMonthCover({ ds, plan, settings: s, start }, big.period) : null;
      const c = (v: number | null) => (v === null ? null : Math.round(v * 100));
      return {
        active,
        // lesbar: die Zahlen der Karten in Cent
        r1: c(card.reserve.total),
        r2: c(card.direct.total),
        r3: c(card.wealth.total),
        r4: c(card.unplanned.total),
        ueberschuss: c(card.left),
        transfers: plan.months.map((m) => c(m.transfer)),
        toSet: sum.toSet,
        available: sum.available,
        needed: sum.needed,
        horizon: sum.horizon,
        bar: sum.bar.pct,
        big: big?.period ?? null,
        cover,
        // vollständig: jedes Feld der vier Ergebnisse
        sha: Object.fromEntries(Object.entries({ plan, card, sum, big }).map(([k, v]) => [k, createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)])),
      };
    });
  }
  return JSON.parse(JSON.stringify(out));
}

describe('aufraeumen-1: Golden – alle Rechenfunktionen vor und nach dem Sprint identisch', () => {
  it('monthPlan, monthCard, reserveSummary, bigMonthCover: 4 Fälle × 14 Monate gleich auf den Cent', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00'));
    try {
      const now = compute();
      if (process.env.GOLDEN_WRITE === '1' || !existsSync(FILE)) writeFileSync(FILE, `${JSON.stringify(now)}\n`);
      expect(now).toEqual(JSON.parse(readFileSync(FILE, 'utf8')));
    } finally {
      vi.useRealTimers();
    }
  });
});
