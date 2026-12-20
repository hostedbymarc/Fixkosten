import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { appSettled, expect, goTo, openVerteilen, settled, sheetSettled, test } from './fixtures';
import { DEC_TODAY, polsterBackup } from './quelle';

// redesign-1-grundlook (Variante C): screenshots light and dark on the three test:voll projects (iphone-pro-max,
// ipad-pro, desktop): Monat oben und Kategorien, Plan, Polster, Überschuss-Sheet, Positionen, Analyse, Einstellungen.
// The December case (tests/fixtures/quelle.ts, invented). SHOT_TAG=vorher writes the same shots from a main build
// (before/after in the PR); default is „nachher“.

const TAG = process.env.SHOT_TAG ?? 'nachher';
const DIR = `docs/screenshots/redesign-1-grundlook/${TAG}`;
mkdirSync(DIR, { recursive: true });

async function importPolster(page: Page) {
  await page.clock.setFixedTime(DEC_TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(polsterBackup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
  await appSettled(page);
}

async function closeSheet(page: Page, testId: string) {
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Grundlook · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(240_000);

    test('7 Bildschirme', async ({ page, isMobile, hasTouch }, info) => {
      const name = (screen: string) => `${DIR}/${info.project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}.jpg`;
      const shot = async (screen: string) => {
        await settled(page);
        await page.screenshot({ path: name(screen), type: 'jpeg', quality: 80 });
      };
      const tap = (l: Locator) => (hasTouch || isMobile ? l.tap() : l.click());

      await importPolster(page);
      await shot('1-monat-oben');
      await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
      await shot('2-monat-kategorien');
      await page.evaluate(() => window.scrollTo(0, 0));

      await tap(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await sheetSettled(page);
      await shot('3-plan');
      await closeSheet(page, 'plan-sheet');

      await tap(page.getByTestId('polster-card-open'));
      await expect(page.getByTestId('polster-sheet')).toBeVisible();
      await sheetSettled(page);
      await shot('4-polster');
      await closeSheet(page, 'polster-sheet');

      await openVerteilen(page, tap);
      await shot('5-ueberschuss');
      await closeSheet(page, 'verteilen-sheet');

      await goTo(page, 'positionen');
      await shot('6-positionen');
      await goTo(page, 'analyse');
      await shot('7-analyse');
      await goTo(page, 'einstellungen');
      await shot('8-einstellungen');
    });
  });
}
