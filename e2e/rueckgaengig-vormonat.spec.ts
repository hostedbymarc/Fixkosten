import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto, type KontoSettings } from '../src/db/settings';
import { janDataset, janSettings, J_START, J_TODAY } from '../tests/fixtures/marc-jan-2027';
import { animationsDone, appSettled, bookRows, expect, openVerteilen, settled, sheetSettled, test } from './fixtures';

// rueckgaengig-vormonat: Dezember 2026 als vergangener Monat (tests/fixtures/marc-jan-2027.ts). „Rückgängig“ für
// Polster und Investiert, die Rücklage bleibt fest; Plan ohne Zwölftel-Satz bei erhöhter Rücklage. Screenshots nach
// docs/screenshots/rueckgaengig-vormonat/. RUECK=vorher: nur die Screenshots.

const DIR = 'docs/screenshots/rueckgaengig-vormonat';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.RUECK === 'vorher';
const plain = (s: string | null) => (s ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const tap = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page, extra: Partial<KontoSettings> = {}) {
  const ds = janDataset();
  const backup: BackupFile = {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-27T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: J_START, fixkostenkonto: storedKonto(janSettings({ milestonesShown: ['firstPod'], ...extra })) },
  };
  await page.clock.setFixedTime(new Date(J_TODAY));
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2027-01', { timeout: 20_000 });
  await appSettled(page);
}

async function december(page: Page) {
  await tap(page.getByRole('button', { name: 'Vorheriger Monat' }).first());
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2026-12');
  await settled(page);
  await openVerteilen(page, tap);
  await animationsDone(page, 'bottom-sheet');
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`rueckgaengig-vormonat · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(120_000);
    const shot = async (page: Page, screen: string) => {
      await settled(page);
      await page.screenshot({ path: `${DIR}/${test.info().project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}-${BEFORE ? 'vorher' : 'nachher'}.jpg`, type: 'jpeg', quality: 80 });
    };

    test('Dezember: beides buchen, einzeln zurücknehmen', async ({ page }) => {
      await start(page);
      const polster = page.getByTestId('polster-card-balance');
      expect(plain(await polster.textContent())).toMatch(/^€ ?19\.423$/);
      await december(page);
      const cushion = page.getByTestId('verteilen-cushion');
      const invested = page.getByTestId('verteilen-invested');
      const surplus = page.getByTestId('verteilen-surplus');
      await expect(surplus).toHaveText(/^€\s3\.492,19$/);
      await bookRows(page, ['cushion', 'invested'], tap);
      await expect(page.locator('.confetti')).toHaveCount(0, { timeout: 15_000 });
      await shot(page, 'gebucht');
      if (BEFORE) return;
      const undoCushion = page.getByTestId('verteilen-cushion-undo');
      const undoInvested = page.getByTestId('verteilen-invested-undo');
      for (const b of [undoCushion, undoInvested]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // one back: the other stays
      await tap(undoCushion);
      await expect(cushion).not.toHaveAttribute('data-booked');
      await expect(cushion).toHaveAttribute('data-cents', '57700');
      await expect(invested).toHaveAttribute('data-booked', '');
      await expect(surplus).toHaveText(/^€\s3\.492,19$/);
      await tap(undoInvested);
      await expect(invested).not.toHaveAttribute('data-booked');
      await expect(invested).toHaveAttribute('data-cents', '291519');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('verteilen-sheet')).toHaveCount(0);
      await expect(page.getByTestId('dein-monat-chip')).toHaveText('Überschuss verteilen');
      await tap(page.getByRole('button', { name: 'Nächster Monat' }).first());
      await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2027-01');
      await expect(polster).toHaveText(/^€\s?19\.423$/);
      await expect(page.getByTestId('dein-monat')).toContainText('41,01');
    });

    test('Dezember: gebuchte Rücklage bleibt fest', async ({ page }) => {
      test.skip(BEFORE, 'unverändert');
      await start(page, { reservePulls: [{ id: 'r-2026-12-1', period: '2026-12', amount: 10000, at: '2026-12-20T09:00:00.000Z' }] });
      await december(page);
      await expect(page.getByTestId('verteilen-reserve')).toHaveAttribute('data-booked', '');
      await expect(page.getByTestId('verteilen-reserve-undo')).toHaveCount(0);
      await bookRows(page, ['cushion'], tap);
      await expect(page.getByTestId('verteilen-cushion-undo')).toBeVisible();
    });

    test('Plan: Rücklage erhöht → kein Zwölftel-Satz', async ({ page }) => {
      await start(page, { reservePulls: [{ id: 'r-2027-01-1', period: '2027-01', amount: 2000, at: '2026-12-26T09:00:00.000Z' }] });
      await tap(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await animationsDone(page, 'bottom-sheet');
      await sheetSettled(page);
      await expect(page.getByTestId('plan-set-amount')).toHaveText(/^€\s207,99$/);
      await shot(page, 'plan-erhoeht');
      if (!BEFORE) await expect(page.getByTestId('plan-set-state')).toHaveCount(0);
    });
  });
}
