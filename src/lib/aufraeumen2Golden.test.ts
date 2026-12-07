// aufraeumen-2: die Polster-Rechnung ändert sich nicht. distribution(), cushionCover(), projectCushion(),
// cushionMessage(), goalSalary(), cushionLevel() und pullSuggestion() je aktivem Monat (14 Monate, zwei Datensätze,
// beide Modi, Regel „Alles“ und „Fester Anteil“) gegen den Stand von main vor dem Sprint
// (tests/golden/aufraeumen-2-polster.json). Nur erfundene Testdaten. Neu erzeugen nur mit GOLDEN_WRITE=1 und nur auf
// dem Stand vor einer Änderung.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { goldenDataset, goldenSettings, P1 } from '../../tests/fixtures/golden-month';
import { quelleDataset, quelleSettings, Q_START } from '../../tests/fixtures/quelle';
import type { KontoSettings } from '../db/settings';
import type { MonthStart } from './activeMonth';
import { monthCard, planRows } from './monthCard';
import { monthPlan } from './monthPlan';
import { addPeriods } from './period';
import { cushionCover, cushionLevel, cushionMessage, cushionOf, distribution, goalSalary, projectCushion, toCents } from './polster';
import { pullSuggestion, reserveSummary } from './reserveSummary';
import type { Dataset } from './types';

const FILE = 'tests/golden/aufraeumen-2-polster.json';
const TODAY = new Date(2026, 11, 4);

/** Polster 19.423,12 von 20.000,00 (97 % · fehlt 576,88) */
const cushion = (rule: 'all' | 'share'): Partial<KontoSettings> => ({ cushionGoal: 2000000, cushionBalance: 1942312, cushionRule: rule, cushionShare: 30 });

const cases: [string, Dataset, KontoSettings, MonthStart][] = [];
for (const rule of ['all', 'share'] as const) {
  cases.push(
    [`golden-due-${rule}`, goldenDataset(), goldenSettings({ balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' }, ...cushion(rule) }), 1],
    [`golden-even-${rule}`, goldenDataset(), goldenSettings({ planMode: 'even', balance: 500, anchor: { amount: 500, at: '2026-11-20T08:00:00.000Z' }, ...cushion(rule) }), 1],
    [`quelle-even-${rule}`, quelleDataset('even'), quelleSettings('even', 142, 859.81, cushion(rule)), Q_START],
    [`quelle-due-${rule}`, quelleDataset('due'), quelleSettings('due', 142, 859.81, cushion(rule)), Q_START],
  );
}

function compute() {
  const out: Record<string, unknown> = {};
  for (const [name, ds, s, start] of cases) {
    const c = cushionOf(s);
    out[name] = Array.from({ length: 14 }, (_, i) => {
      const active = addPeriods(P1, i);
      const plan = monthPlan(ds, active, s, start);
      const card = monthCard(ds, active, plan, start, TODAY);
      const left = card.left === null ? null : toCents(card.left);
      const sum = reserveSummary({ ds, plan, settings: s, start });
      const pull = pullSuggestion(sum, left ?? 0);
      const rows = planRows(ds, plan, start);
      const proj = projectCushion(rows, c);
      return {
        active,
        left,
        pull,
        // the Polster after the Rücklage (as „Rücklage +“ then „{Monat}-Überschuss“ did it)
        split: distribution(left === null ? null : left - pull.amount, c),
        splitWithoutPull: distribution(left, c),
        cover: cushionCover(plan, c.balance ?? 0, c.goal),
        message: cushionMessage(proj, c),
        goalSalary: goalSalary(rows, proj, plan, c),
        level: cushionLevel(proj),
        proj: createHash('sha256').update(JSON.stringify(proj)).digest('hex').slice(0, 16),
      };
    });
  }
  return JSON.parse(JSON.stringify(out));
}

describe('aufraeumen-2: Golden – Polster-Rechnung vor und nach dem Sprint identisch', () => {
  it('distribution, cushionCover, projectCushion, cushionMessage, goalSalary, cushionLevel, pullSuggestion: 8 Fälle × 14 Monate', () => {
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
