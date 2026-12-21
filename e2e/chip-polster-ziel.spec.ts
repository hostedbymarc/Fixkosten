import type { Locator, Page } from '@playwright/test';
import { appSettled, checkRadio, expect, goTo, setUpKonto, settled, test, TODAY, touchSwipe } from './fixtures';
import { importQuelle, quelleBackup } from './quelle';

// chip-polster-ziel. Two follow-ups to #75 (invented data only):
// 1. „Polster festlegen ›“ is gone. Its state: Konto on, no Polster-Ziel, positive Überschuss. From an empty
//    database the Polster-Ziel is still set from the month: the Polster card under the month card says
//    „Leg dein Polster-Ziel fest ›“ and opens „Dein Polster“ with „Ziel & Regel“ open.
// 2. The import toast covers no controls: above the tab bar, a tap or a swipe closes it, 4 s at most, and it
//    closes when a sheet opens (the plan's „Wie?“ is clickable right away – no wait in plan-optionen any more).

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

/** „Sicherung importieren“ → „Ersetzen“ in the settings; returns the toast */
async function importAgain(page: Page): Promise<Locator> {
  await goTo(page, 'einstellungen');
  await page.getByTestId('backup-file').setInputFiles({ name: 'fixkosten-export.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(quelleBackup())) });
  const sheet = page.getByTestId('import-sheet');
  await expect(sheet).toBeVisible();
  await checkRadio(sheet.getByRole('radio', { name: /Ersetzen/ }));
  await sheet.getByRole('button', { name: 'Ersetzen', exact: true }).click();
  await expect(sheet).toBeHidden();
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Sicherung importiert');
  return toast;
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  test.describe(`Polster-Ziel und Import-Toast · ${vp}`, () => {
    test.use(use);
    test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));

    test('leere Datenbank → Monat → Polster-Ziel setzbar', async ({ page }) => {
      await page.clock.setFixedTime(TODAY);
      await page.goto('/');
      await expect(page.getByTestId('setup-dialog')).toBeVisible();
      await page.getByTestId('setup-new').click();
      await page.getByTestId('setup-currency-EUR').click();
      await page.getByTestId('setup-next').click();
      await page.getByTestId('setup-finish').click();
      await expect(page.getByTestId('setup-dialog')).toHaveCount(0);
      await appSettled(page);
      await setUpKonto(page);

      // no goal: the card right under the month card offers it
      await expect(page.getByTestId('polster-card-set-goal')).toHaveText('Leg dein Polster-Ziel fest ›');
      await page.getByTestId('polster-card-open').click();
      await expect(page.getByTestId('polster-sheet')).toBeVisible();
      // without a goal „Ziel & Regel“ is open with the field
      await expect(page.getByTestId('polster-fold')).toHaveAttribute('data-open', '');
      const goal = page.getByTestId('polster-goal-input');
      await goal.fill('5000');
      await goal.press('Enter');
      // redesign-2-grafiken: the goal shows as „€ X bis zum Ziel“ under the Stand
      await expect(page.getByTestId('polster-progress')).toHaveText(/^€\s5\.000 bis zum Ziel$/);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('polster-sheet')).toHaveCount(0);
      await expect(page.getByTestId('polster-card-progress')).toHaveText(/^€\s5\.000 bis zum Ziel$/);
      await expect(page.getByTestId('polster-card-set-goal')).toHaveCount(0);
    });

    test('Import-Toast: über der Navigation, Tippen und Wischen schließen, höchstens 4 s, weg beim Sheet', async ({ page }) => {
      await importQuelle(page);

      // above the tab bar (phone/tablet); in the sidebar layout at the bottom of the content
      let toast = await importAgain(page);
      const box = (await toast.boundingBox())!;
      const tabbar = page.getByTestId('tabbar');
      if (await tabbar.isVisible()) {
        const bar = (await tabbar.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      } else {
        expect(box.y + box.height).toBeLessThanOrEqual(use.viewport.height);
      }
      // a tap closes it
      await toast.getByText('Sicherung importiert').click();
      await expect(toast).toHaveCount(0);

      // a swipe closes it
      toast = await importAgain(page);
      await touchSwipe(page, toast, 0, 80);
      await expect(toast).toHaveCount(0);

      // gone by itself within 4 s
      toast = await importAgain(page);
      // measured in the page from here (it is shown already): no round trips to the test runner in it
      const ms = await page.evaluate(
        () =>
          new Promise<number>((done) => {
            const t0 = performance.now();
            const id = setInterval(() => {
              if (document.querySelector('[data-testid=toast]')) return;
              clearInterval(id);
              done(performance.now() - t0);
            }, 20);
          }),
      );
      expect(ms).toBeLessThanOrEqual(4100);

      // a sheet opens: the toast closes, the sheet's controls are free at once
      toast = await importAgain(page);
      await settled(page);
      await page.getByTestId('settings-open-plan').click();
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await expect(toast).toHaveCount(0);
      await page.getByTestId('plan-how-toggle').click({ timeout: 2000 });
      await expect(page.getByTestId('plan-how-toggle')).toHaveAttribute('aria-expanded', 'true');
    });
  });
}
