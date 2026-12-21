import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, expect, settled, test } from './fixtures';
import { DEC_TODAY, polsterBackup } from './quelle';

// aufraeumen-2 („Dein Polster“ schlanker). The December case (tests/fixtures/quelle.ts, „Gleichmäßig“, invented) with
// salary 7.715,00 and a Polster of 19.423,12 of 20.000,00 (rule „Alles“):
// - oben nur „97 % · fehlt € 576,88“ – no hint box (J)
// - K: since verteilen-sheet the Überschuss has its own sheet (e2e/verteilen-sheet.spec.ts) – none here
// - no „Anderer/Anderen Betrag“, no „€ X investiert/eingezahlt“, no „Danach … voll“ (L, M, N); Ø in the ⓘ (O)
// - „Ziel & Regel“ (goal and rule) by tap and by keyboard (P)
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots „nachher“ to
// docs/screenshots/aufraeumen-2/ (the „vorher“ ones come from main with the same data).

const DIR = 'docs/screenshots/aufraeumen-2';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

const data = async (l: Locator) => Number(await l.getAttribute('data-cents'));
type Tap = (l: Locator) => Promise<void>;

async function importPolster(page: Page) {
  await page.clock.setFixedTime(DEC_TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(polsterBackup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
  await appSettled(page);
}

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

async function sheetOpen(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toBeVisible();
  await animationsDone(page, 'bottom-sheet');
}

async function closeSheet(page: Page, testId: string) {
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Aufräumen 2 · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Polster oben schlank; Überschuss verteilen live, Verteilen und Rückgängig; Ziel & Regel per Tap und Tastatur', async ({ page }) => {
        await importPolster(page);
        const planHave = async () => {
          await tap(page.getByTestId('next-salary'));
          await sheetOpen(page, 'plan-sheet');
          const v = await data(page.locator('[data-testid=plan-legend-row][data-key=have]'));
          await closeSheet(page, 'plan-sheet');
          return v;
        };
        const have = await planHave();
        const openPolster = async () => {
          await tap(page.getByTestId('polster-card-open'));
          await sheetOpen(page, 'polster-sheet');
        };
        await openPolster();
        const sheet = page.getByTestId('bottom-sheet');

        // ── J: on top only „97 % · fehlt € 576,88“
        await expect(page.getByTestId('polster-progress')).toHaveText(/^€\s576,88 bis zum Ziel$/);
        await expect(page.getByTestId('polster-nudge')).toHaveCount(0);
        await expect(sheet.getByText(/bis 100 %|bringt dich auf/)).toHaveCount(0);
        await shot(page, `${tag}-nachher-polster-oben`, page.getByTestId('polster-goal-card'));

        // ── K → verteilen-sheet, V: the Überschuss is not distributed here any more (own sheet, e2e/verteilen-sheet.spec.ts)
        await expect(page.getByTestId('verteilen')).toHaveCount(0);
        // aufraeumen-3 (Board 21): the rule line names the Überschuss; no way to distribute it here
        await expect(sheet.getByRole('button', { name: /Überschuss|Verteilen/ })).toHaveCount(0);
        expect(have).toBeGreaterThan(0);

        // ── O → aufraeumen-3 (Board 21): the other numbers only in the ⓘ of „Reicht für …“
        await expect(page.getByTestId('polster-pays-more')).toHaveCount(0);
        await page.getByTestId('polster-pays-info').scrollIntoViewIfNeeded();
        await tap(page.getByTestId('polster-pays-info'));
        await expect(page.getByTestId('polster-pays-more')).toContainText('Mit Spielgeld:');
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('polster-pays-more')).toHaveCount(0);
        await expect(page.getByTestId('polster-sheet')).toBeVisible();

        // ── P: „Ziel & Regel“ – one row, closed; by tap and by keyboard
        const fold = page.getByTestId('polster-fold');
        const toggle = page.getByTestId('polster-fold-toggle');
        await expect(fold).not.toHaveAttribute('data-open', '');
        await expect(page.getByTestId('polster-goal-input')).toHaveCount(0);
        await expect(page.getByTestId('polster-fold-summary')).toHaveText('Überschuss geht ganz in den Polster.');
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await tap(toggle);
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByTestId('polster-goal-input')).toHaveValue('20.000');
        // verteilen-sheet, W: only goal and rule – the Stand is corrected at the Stand („Korrigieren“)
        await expect(page.getByTestId('polster-balance-input')).toHaveCount(0);
        await expect(page.getByTestId('polster-rule-all')).toBeChecked();
        await fold.scrollIntoViewIfNeeded();
        await shot(page, `${tag}-nachher-ziel-regel-offen`, sheet);
        await tap(toggle);
        await expect(page.getByTestId('polster-goal-input')).toHaveCount(0);
        await toggle.focus();
        await page.keyboard.press('Enter');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        // the rule changes the summary (field logic unchanged)
        await tap(page.getByTestId('polster-rule-share'));
        await expect(page.getByTestId('polster-rule-share')).toBeChecked();
        await expect(page.getByTestId('polster-fold-summary')).toHaveText('30 % vom Überschuss gehen in den Polster.');
        await tap(page.getByTestId('polster-rule-all'));
        await expect(page.getByTestId('polster-rule-all')).toBeChecked();
        await toggle.focus();
        await page.keyboard.press(' ');
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(page.getByTestId('polster-goal-input')).toHaveCount(0);
        // „+ Einzahlen“, „− Entnehmen“, „Reicht für …“, „Verlauf“ stay
        for (const id of ['polster-in', 'polster-out', 'polster-pays', 'polster-history']) await expect(page.getByTestId(id)).toBeVisible();
      });
    });
  }
}
