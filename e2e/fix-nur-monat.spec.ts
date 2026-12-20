import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { marcDataset, marcSettings, M_START } from '../tests/fixtures/marc-dez-2026';
import { appSettled, expect, goTo, settled, test } from './fixtures';

// fix-nur-monat-anzeige: an amount for one month only („Nur {Monat}“) – Monat-Tab and Positionen-Tab with
// marc-dez-2026 (PR #83, nachgebaut). Screenshots to docs/screenshots/fix-nur-monat-anzeige/.
// NUR_SHOTS=vorher: only the screenshots (main before this sprint), no assertions.

const DIR = 'docs/screenshots/fix-nur-monat-anzeige';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.NUR_SHOTS === 'vorher';
const SUFFIX = BEFORE ? 'vorher' : 'nachher';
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

async function start(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 20_000 });
  await appSettled(page);
}

async function shot(page: Page, name: string) {
  await settled(page);
  await page.screenshot({ path: `${DIR}/${test.info().project.name}-${name}-${SUFFIX}.jpg`, type: 'jpeg', quality: 78 });
}

const plain = (s: string | null) => (s ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const row = (page: Page, name: string) => page.getByTestId('position-row').filter({ has: page.getByTestId('position-title').getByText(name, { exact: true }) });

test.describe('fix-nur-monat-anzeige · marc-dez-2026', () => {
  test.setTimeout(120_000);

  test('Monat Dezember: ETF Sparplan „nur im Dezember, sonst € 400“, Haushalt „im Februar € 2.477,67“', async ({ page }) => {
    await start(page);
    const etf = row(page, 'ETF Sparplan');
    await etf.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await shot(page, 'monat');
    if (BEFORE) return;
    expect(plain(await etf.getByTestId('position-note').textContent())).toBe('nur im Dezember, sonst € 400');
    expect(plain(await row(page, 'Haushalt').getByTestId('position-note').textContent())).toBe('im Februar € 2.477,67');
    expect(plain(await row(page, 'Chelsea Boots').getByTestId('position-note').textContent())).toBe('einmalig am 1.12., statt € 600 geplant');
    // the amount on the right as before
    await expect(etf.getByTestId('position-amount')).toHaveText(/^€\s415$/);
  });

  test('Positionen-Tab: ETF Sparplan dasselbe, Betrag rechts wie bisher', async ({ page }) => {
    await start(page);
    await goTo(page, 'positionen');
    const etf = page.getByTestId('position-list-row').filter({ hasText: 'ETF Sparplan' });
    await expect(etf).toHaveCount(1);
    await etf.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await shot(page, 'positionen');
    if (BEFORE) return;
    expect(plain(await etf.getByTestId('next-change').textContent())).toBe('nur im Dezember, sonst € 400');
    expect(plain(await etf.textContent())).toContain('€ 415');
    const haushalt = page.getByTestId('position-list-row').filter({ hasText: 'Haushalt' });
    expect(plain(await haushalt.getByTestId('next-change').textContent())).toBe('im Februar € 2.477,67');
  });
});
