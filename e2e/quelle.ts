// rücklage-quelle-und-ring: the December case (tests/fixtures/quelle.ts, invented) in the browser – today 4.12.2026,
// „Neuer Monat beginnt am“ 25, so December is active.
import type { Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { quelleDataset, quelleSettings, Q_START } from '../tests/fixtures/quelle';
import { appSettled, expandAll, expect } from './fixtures';

export const DEC_TODAY = new Date('2026-12-04T10:00:00+01:00');

export function quelleBackup(mode: 'even' | 'due' = 'due'): BackupFile {
  const ds = quelleDataset(mode);
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-04T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: Q_START, fixkostenkonto: storedKonto(quelleSettings(mode)) },
  };
}

export async function importQuelle(page: Page, mode: 'even' | 'due' = 'due') {
  await page.clock.setFixedTime(DEC_TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(quelleBackup(mode))) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
  await appSettled(page);
  await expandAll(page);
}

/** aufraeumen-2, verteilen-sheet: the December case with salary 7.715,00 and the Polster 19.423,12 / 20.000,00 */
/** salary 7.715,00: Überschuss 3.592,19; fix-investiert-rest: 7.615,00 → 3.492,19 (the case seen on the device) */
export function polsterBackup(salary = 7715) {
  const b = quelleBackup('even');
  b.data.monthClose = b.data.monthClose.map((m) => (m.period === '2026-12' ? { ...m, netSalary: salary } : m));
  b.settings = {
    ...b.settings,
    fixkostenkonto: storedKonto(
      quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30 }),
    ),
  };
  return b;
}
