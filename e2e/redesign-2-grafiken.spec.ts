import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { marcDataset, marcSettings, M_START } from '../tests/fixtures/marc-dez-2026';
import { appSettled, expect, settled, test } from './fixtures';

// redesign-2-grafiken: Grafiken nach Board 28/29 (Canvas „Erbse – Polster-Ziel Mockups“, Look 20.12.).
// Marcs Dezember 2026, nachgebaut (tests/fixtures/marc-dez-2026.ts). Screenshots hell und dunkel für
// iphone-pro-max, ipad-pro und desktop nach docs/screenshots/redesign-2-grafiken/.

const DIR = 'docs/screenshots/redesign-2-grafiken';
mkdirSync(DIR, { recursive: true });
const TODAY = new Date('2026-12-20T10:00:00+01:00');

function backup(): BackupFile {
  const ds = marcDataset();
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-20T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: M_START, fixkostenkonto: storedKonto(marcSettings()) },
  };
}

const plain = (s: string | null) => (s ?? '').replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const tapper = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 20_000 });
  await appSettled(page);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`redesign-2-grafiken · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(180_000);

    test('Bildschirme', async ({ page }, info) => {
      const shot = async (screen: string) => {
        await settled(page);
        await page.screenshot({ path: `${DIR}/${info.project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}.jpg`, type: 'jpeg', quality: 80 });
      };
      await start(page);
      await shot('1-monat-oben');
      await page.getByTestId('big-month').evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await shot('2-kurzkarten');
      void tapper;
      void plain;
    });
  });
}
