import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { janDataset, janSettings, J_START, J_TODAY } from '../tests/fixtures/marc-jan-2027';
import { animationsDone, appSettled, expect, goTo, openInfo, row, settled, sheetSettled, shown, test } from './fixtures';

// polster-haken-rueckgaengig @kern: (1) „In die Rücklage gelegt“ → ✓ „In der Rücklage“ und „Rückgängig“, auch nach dem
// Neuladen; (3) „Geht in den Polster“: der Haken bucht, ohne Haken ist der Polster wie vorher. Screenshots nach
// docs/screenshots/polster-haken-rueckgaengig/ – erfundene Daten (marc-jan-2027, Polster 18.102 von 20.000).

const DIR = 'docs/screenshots/polster-haken-rueckgaengig';
mkdirSync(DIR, { recursive: true });
const tap = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  const ds = janDataset();
  const settings = janSettings({ milestonesShown: ['firstPod'], cushionMilestones: [25, 50, 75], cushionBalance: 1810200, cushionMoves: [{ id: 'start', date: '2026-10-01', amount: 1810200, source: 'start' }] });
  const backup: BackupFile = {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-27T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: J_START, fixkostenkonto: storedKonto(settings) },
  };
  await page.clock.setFixedTime(new Date(J_TODAY));
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2027-01', { timeout: 20_000 });
  await appSettled(page);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`polster-haken-rueckgaengig @kern · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(90_000);

    const shot = async (page: Page, name: string) => {
      await settled(page);
      await page.screenshot({ path: `${DIR}/${test.info().project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${name}.jpg`, type: 'jpeg', quality: 80 });
    };
    const pot = async (page: Page) => {
      await goTo(page, 'einstellungen');
      const value = await page.getByTestId('konto-balance').inputValue();
      await goTo(page, 'monat');
      return value;
    };

    test('Rücklage bestätigen, neu laden, Rückgängig: 739,81 → 927,80 → 739,81', async ({ page }) => {
      await start(page);
      const confirm = page.getByTestId('dein-monat-confirm');
      const undo = page.getByTestId('dein-monat-confirm-undo');
      const left = await shown(page.getByTestId('hero-half-middle')).first().textContent();
      expect(await pot(page)).toBe('739,81');
      await expect(confirm).toHaveText('In die Rücklage gelegt');
      await tap(page.getByTestId('dein-monat-transfer-toggle'));
      await confirm.scrollIntoViewIfNeeded();
      await shot(page, 'ruecklage-vorher');

      await tap(confirm);
      await expect(confirm).toHaveCount(0);
      await expect(page.getByTestId('dein-monat-confirmed')).toContainText('In der Rücklage');
      await tap(page.getByTestId('dein-monat-transfer-toggle')); // the tap on the button folded the row
      await expect(page.getByTestId('dein-monat-transfer-toggle')).toHaveAttribute('aria-expanded', 'true');
      await undo.scrollIntoViewIfNeeded();
      await shot(page, 'ruecklage-nachher');
      expect(await pot(page)).toBe('927,80');

      await page.reload();
      await appSettled(page);
      const box = (await undo.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await tap(page.getByTestId('dein-monat-transfer-toggle'));
      await tap(undo);
      await expect(confirm).toBeVisible();
      await expect(page.getByTestId('dein-monat-confirmed')).toHaveCount(0);
      expect(await pot(page)).toBe('739,81');
      expect(await shown(page.getByTestId('hero-half-middle')).first().textContent()).toBe(left);
    });

    test('Schalter an, Haken: Polster 18.502, Verlauf „über Cash“, Haken weg: 18.102', async ({ page }) => {
      await start(page);
      const card = page.getByTestId('polster-card');
      const cash = row(page, 'j-cash');
      await expect(card).toHaveAttribute('data-balance', '1810200');

      await goTo(page, 'positionen');
      await tap(page.getByRole('button', { name: 'Cash – Details' }));
      await sheetSettled(page);
      await tap(page.getByRole('button', { name: 'Bearbeiten' }));
      await expect(page.getByTestId('position-form')).toBeVisible();
      await sheetSettled(page);
      const toggle = page.getByTestId('to-cushion-switch');
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      const info = await openInfo(page, page.getByTestId('to-cushion').getByRole('button', { name: /Erklärung/ }));
      await expect(info).toContainText('Beim Abhaken steigt dein Polster um diesen Betrag.');
      await page.keyboard.press('Escape');
      await expect(info).toHaveCount(0);
      await tap(toggle);
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      await toggle.scrollIntoViewIfNeeded();
      await shot(page, 'position-schalter');
      // eine Ausgabe hat keinen Schalter
      await page.getByTestId('position-form').getByLabel('Kategorie').selectOption({ label: 'Wohnen' });
      await expect(page.getByTestId('to-cushion')).toHaveCount(0);
      await page.getByTestId('position-form').getByLabel('Kategorie').selectOption({ label: 'Sparen (Vermögensaufbau)' });
      await tap(page.getByRole('button', { name: 'Speichern' }));
      await expect(page.getByTestId('position-form')).toHaveCount(0);
      await sheetSettled(page); // back on the details
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('bottom-sheet')).toHaveCount(0);

      await goTo(page, 'monat');
      await expect(card).toHaveAttribute('data-balance', '1810200'); // der Schalter allein bucht nichts
      await tap(cash.getByTestId('toggle-paid'));
      await expect(page.getByTestId('toast')).toContainText('In den Polster gebucht');
      await expect(card).toHaveAttribute('data-balance', '1850200');
      await expect(page.getByTestId('polster-card-progress')).toContainText('1.498');

      await tap(page.getByTestId('polster-card-open'));
      await animationsDone(page, 'bottom-sheet');
      const entry = page.getByTestId('polster-history-row').first();
      await expect(entry.getByTestId('polster-history-date')).toHaveText('27.12., über Cash');
      await entry.scrollIntoViewIfNeeded();
      await shot(page, 'polster-verlauf');
      await tap(entry.getByTestId('polster-history-open'));
      await sheetSettled(page);
      await expect(page.getByTestId('polster-entry-tick')).toHaveText('Zum Entfernen den Haken bei Cash im Jänner wegnehmen.');
      await expect(page.getByTestId('polster-entry-salary')).toHaveCount(0);
      await expect(page.getByTestId('polster-entry-delete')).toHaveCount(0);
      await shot(page, 'polster-eintrag');

      await page.reload();
      await appSettled(page);
      await tap(cash.getByTestId('toggle-paid'));
      await expect(card).toHaveAttribute('data-balance', '1810200');
      // „Rückgängig“ im Hinweis: Haken und Bewegung sind wieder da
      await tap(page.getByTestId('toast').getByRole('button', { name: 'Rückgängig' }));
      await expect(card).toHaveAttribute('data-balance', '1850200');
    });
  });
}
