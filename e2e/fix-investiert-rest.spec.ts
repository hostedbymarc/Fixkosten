import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, expect, openVerteilen, settled, test } from './fixtures';
import { DEC_TODAY, polsterBackup } from './quelle';

// fix-investiert-rest: „Investiert“ is the rest of the proposal – Überschuss − Rücklage − Polster, ticks aside.
// The December case seen on the device, rebuilt from tests/fixtures/quelle.ts („Gleichmäßig“, invented, salary
// 7.615,00): Überschuss 3.492,19, Rücklage 627,59 (fix-ruecklage-vorschlag: after the
// month's rate), Polster 576,88 → Investiert 2.287,72 with nothing ticked.
// Polster 500 → „geändert · zurücksetzen“, Investiert 2.364,60; zurücksetzen → 2.287,72. Nothing is booked.
// iPhone 15, iPad portrait/landscape, desktop 1440; screenshots to docs/screenshots/fix-investiert-rest/.

const DIR = 'docs/screenshots/fix-investiert-rest';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

type Tap = (l: Locator) => Promise<void>;
const euro = (s: string) => new RegExp(`^€\\s${s.replace('.', '\\.')}$`);

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  test.describe(`Investiert = Rest · ${vp}`, () => {
    test.use({ ...use, colorScheme: 'light' });
    test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
    test.setTimeout(180_000);
    const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

    test('Dezember: nichts angehakt → Investiert 2.287,72; Polster 500 → 2.364,60; zurücksetzen → 2.287,72', async ({ page }) => {
      await page.clock.setFixedTime(DEC_TODAY);
      await page.goto('/');
      await expect(page.getByTestId('setup-dialog')).toBeVisible();
      await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(polsterBackup(7615))) });
      await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
      await appSettled(page);

      await openVerteilen(page, tap);
      await animationsDone(page, 'bottom-sheet');
      const row = (k: string) => page.getByTestId(`verteilen-${k}`);
      const invested = page.getByTestId('verteilen-invested-amount');
      await expect(page.getByTestId('verteilen-surplus')).toHaveText(euro('3.492,19'));
      await expect(row('reserve')).toHaveAttribute('data-cents', '62759');
      await expect(row('cushion')).toHaveAttribute('data-cents', '57688');
      for (const k of ['reserve', 'cushion', 'invested']) await expect(page.getByTestId(`verteilen-${k}-tick`)).toHaveAttribute('aria-checked', 'false');

      // nothing ticked: the rest of the proposal
      await expect(row('invested')).toHaveAttribute('data-cents', '228772');
      await expect(invested).toHaveText(euro('2.287,72'));
      await expect(page.getByTestId('verteilen-bar')).toHaveAttribute('data-shares', '0.0 0.0 0.0');
      await shot(page, `${vp}-nachher-nichts-angehakt`, page.getByTestId('bottom-sheet'));

      // only the Polster ticked: Investiert unchanged
      await tap(page.getByTestId('verteilen-cushion-tick'));
      await expect(invested).toHaveText(euro('2.287,72'));
      await tap(page.getByTestId('verteilen-cushion-tick'));
      await expect(page.getByTestId('verteilen-cushion-tick')).toHaveAttribute('aria-checked', 'false');

      // Polster 500 → „geändert · zurücksetzen“, Investiert 1.737,00
      await page.getByTestId('verteilen-cushion-input').fill('500');
      await expect(page.getByTestId('verteilen-cushion-changed')).toHaveText('geändert, zurücksetzen');
      await expect(invested).toHaveText(euro('2.364,60'));
      await tap(page.getByTestId('verteilen-cushion-reset'));
      await expect(page.getByTestId('verteilen-cushion-changed')).toHaveCount(0);
      await expect(invested).toHaveText(euro('2.287,72'));

      // nothing was booked
      await expect(page.getByTestId('verteilen-confirm')).toHaveText(/buchen|Haken setzen, was du überwiesen hast/);
      for (const k of ['reserve', 'cushion', 'invested']) await expect(row(k)).not.toHaveAttribute('data-booked', '');
    });
  });
}
