import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { storedKonto } from '../src/db/settings';
import { quelleSettings } from '../tests/fixtures/quelle';
import { animationsDone, appSettled, expect, settled, test } from './fixtures';
import { DEC_TODAY, quelleBackup } from './quelle';

// aufraeumen-2 („Dein Polster“ schlanker). The December case (tests/fixtures/quelle.ts, „Gleichmäßig“, invented) with
// salary 7.715,00 and a Polster of 19.423,12 of 20.000,00 (rule „Alles“):
// - oben nur „97 % · fehlt € 576,88“ – no hint box (J)
// - „Dezember-Überschuss verteilen“ € 3.592,19: Rücklage 1.255,19, Polster 576,88, Frei 1.760,12 (K)
// - Polster 500 → Frei 1.837,00 live; too much → the rest; Rücklage 0 → the Polster by the rule
// - „Verteilen“ → „✓ Verteilt“, Verlauf „Polster aufgefüllt“, Polster € 20.000, Plan ② „vorhanden“ +1.255,19
// - „Rückgängig“ → the start values
// - no „Anderer/Anderen Betrag“, no „€ X investiert/eingezahlt“, no „Danach … voll“ (L, M, N); Ø in the ⓘ (O)
// - „Ziel & Regel“ by tap and by keyboard (P); desktop: Tab Rücklage → Polster → investiert → Verteilen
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

/** the December case with salary 7.715,00 and the Polster 19.423,12 / 20.000,00 */
export function polsterBackup() {
  const b = quelleBackup('even');
  b.data.monthClose = b.data.monthClose.map((m) => (m.period === '2026-12' ? { ...m, netSalary: 7715 } : m));
  b.settings = {
    ...b.settings,
    fixkostenkonto: storedKonto(
      quelleSettings('even', 142, 859.81, { cushionGoal: 2000000, cushionBalance: 1942312, cushionBalanceDate: '2026-11-20', cushionRule: 'all', cushionShare: 30 }),
    ),
  };
  return b;
}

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
          const v = await data(page.getByTestId('plan-have-amount'));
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
        await expect(page.getByTestId('polster-progress')).toHaveText(/^97 % · fehlt €\s576,88$/);
        await expect(page.getByTestId('polster-nudge')).toHaveCount(0);
        await expect(sheet.getByText(/bis 100 %|bringt dich auf/)).toHaveCount(0);
        await shot(page, `${tag}-nachher-polster-oben`, page.getByTestId('polster-goal-card'));

        // ── K: the block, prefilled
        const block = page.getByTestId('verteilen');
        const reserve = page.getByTestId('verteilen-reserve');
        const cushion = page.getByTestId('verteilen-cushion');
        const free = page.getByTestId('verteilen-free');
        await expect(block).toHaveAttribute('data-kind', 'draft');
        await expect(page.getByTestId('verteilen-title')).toHaveText('Dezember-Überschuss verteilen');
        await expect(page.getByTestId('verteilen-surplus')).toHaveText(/^€\s3\.592,19$/);
        await expect(reserve).toHaveAttribute('data-cents', '125519');
        await expect(cushion).toHaveAttribute('data-cents', '57688');
        await expect(free).toHaveAttribute('data-cents', '176012');
        await expect(page.getByTestId('verteilen-reserve-input')).toHaveValue('1.255,19');
        await expect(page.getByTestId('verteilen-cushion-input')).toHaveValue('576,88');
        await expect(page.getByTestId('verteilen-free-amount')).toHaveText(/^€\s1\.760,12$/);
        // the bar: three parts, in the order of the rows
        const shares = (await page.getByTestId('verteilen-bar').getAttribute('data-shares'))!.split(' ').map(Number);
        expect(shares).toHaveLength(3);
        expect(Math.round(shares.reduce((a, b) => a + b, 0))).toBe(100);
        // L, M, N: gone
        for (const text of [/Anderer Betrag/, /Anderen Betrag/, /investiert$/, /eingezahlt$/, /^Danach ist dein Polster/, /Rücklage \+/]) await expect(sheet.getByRole('button', { name: text })).toHaveCount(0);
        await expect(sheet.getByText(/Anderer Betrag|Anderen Betrag|Danach ist dein Polster/)).toHaveCount(0);
        // no wrapped amount: each row one line
        for (const row of [reserve, cushion, free]) expect((await row.boundingBox())!.height).toBeLessThan(60);
        await shot(page, `${tag}-nachher-verteilen-vor`, block);

        // live: Polster 500 → Frei 1.837,00; back to 576,88
        const cushionField = page.getByTestId('verteilen-cushion-input');
        await cushionField.fill('500');
        await expect(free).toHaveAttribute('data-cents', '183700');
        await expect(page.getByTestId('verteilen-free-amount')).toHaveText(/^€\s1\.837,00$/);
        // too much: at most the rest up to the goal; the field shows it once left
        await cushionField.fill('9000');
        await expect(cushion).toHaveAttribute('data-cents', '57688');
        await expect(free).toHaveAttribute('data-cents', '176012');
        await cushionField.blur();
        await expect(cushionField).toHaveValue('576,88');
        // Rücklage 0: Frei = Überschuss − Polster; back to 1.255,19
        const reserveField = page.getByTestId('verteilen-reserve-input');
        await reserveField.fill('0');
        await expect(reserve).toHaveAttribute('data-cents', '0');
        await expect(free).toHaveAttribute('data-cents', String(359219 - 57688));
        await reserveField.fill('1255,19');
        await expect(free).toHaveAttribute('data-cents', '176012');

        // desktop: Tab Rücklage → Polster → investiert → Verteilen, the focus ring visible
        if (vp === 'desktop-1440') {
          await reserveField.focus();
          await page.keyboard.press('Tab');
          await expect(cushionField).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(page.getByTestId('invested-switch')).toBeFocused();
          await page.keyboard.press('Tab');
          const confirm = page.getByTestId('verteilen-confirm');
          await expect(confirm).toBeFocused();
          expect(await confirm.evaluate((el) => getComputedStyle(el).boxShadow !== 'none' || getComputedStyle(el).outlineStyle !== 'none')).toBe(true);
        }

        // ── „Verteilen“: both at once
        const rows = page.getByTestId('polster-history-row');
        const count = await rows.count();
        await tap(page.getByTestId('verteilen-confirm'));
        await expect(block).toHaveAttribute('data-kind', 'done');
        await expect(page.getByTestId('verteilen-done')).toHaveText('Verteilt');
        await expect(page.getByTestId('verteilen-done-reserve')).toHaveText(/^€\s1\.255,19$/);
        await expect(page.getByTestId('verteilen-done-cushion')).toHaveText(/^€\s576,88$/);
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s20\.000$/);
        await expect(page.getByTestId('polster-progress')).toHaveText(/^100 % · fehlt €\s0$/);
        await expect(rows).toHaveCount(count + 1);
        await expect(rows.first()).toContainText('Polster aufgefüllt');
        await expect(rows.first()).toContainText(/\+€\s576,88/);
        // the hint gone (it would cover the screenshot)
        await expect(page.locator('[role="status"][aria-live="polite"] > *')).toHaveCount(0, { timeout: 15_000 });
        await shot(page, `${tag}-nachher-verteilen-nach`, block);
        await closeSheet(page, 'polster-sheet');
        expect(await planHave()).toBe(have + 125519);

        // ── „Rückgängig“: the start values
        await openPolster();
        await tap(page.getByTestId('verteilen-undo'));
        await expect(block).toHaveAttribute('data-kind', 'draft');
        await expect(page.getByTestId('polster-progress')).toHaveText(/^97 % · fehlt €\s576,88$/);
        await expect(reserve).toHaveAttribute('data-cents', '125519');
        await expect(cushion).toHaveAttribute('data-cents', '57688');
        await expect(free).toHaveAttribute('data-cents', '176012');
        await expect(rows).toHaveCount(count);

        // ── O: Ø of the next 12 months only in the ⓘ of „Damit zahlst du“
        await expect(page.getByTestId('polster-pays-avg')).toHaveCount(0);
        await page.getByTestId('polster-pays-info').scrollIntoViewIfNeeded();
        await tap(page.getByTestId('polster-pays-info'));
        await expect(page.getByTestId('polster-pays-avg')).toContainText('Ø nächste 12 Monate');
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('polster-pays-avg')).toHaveCount(0);
        await expect(page.getByTestId('polster-sheet')).toBeVisible();

        // ── P: „Ziel & Regel“ – one row, closed; by tap and by keyboard
        const fold = page.getByTestId('polster-fold');
        const toggle = page.getByTestId('polster-fold-toggle');
        await expect(fold).not.toHaveAttribute('data-open', '');
        await expect(page.getByTestId('polster-goal-input')).toHaveCount(0);
        await expect(page.getByTestId('polster-fold-summary')).toHaveText(/^€\s20\.000 · Alles$/);
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await tap(toggle);
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByTestId('polster-goal-input')).toHaveValue('20.000');
        await expect(page.getByTestId('polster-balance-input')).toHaveValue('19.423,12');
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
        await expect(page.getByTestId('polster-fold-summary')).toHaveText(/^€\s20\.000 · 30 %$/);
        await expect(cushion).toHaveAttribute('data-cents', String(Math.min(Math.round((359219 - 125519) * 0.3), 57688)));
        await tap(page.getByTestId('polster-rule-all'));
        await expect(page.getByTestId('polster-rule-all')).toBeChecked();
        await toggle.focus();
        await page.keyboard.press(' ');
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(page.getByTestId('polster-goal-input')).toHaveCount(0);
        // „+ Einzahlen“, „− Entnehmen“, „Damit zahlst du“, „Verlauf“ stay
        for (const id of ['polster-in', 'polster-out', 'polster-pays', 'polster-history']) await expect(page.getByTestId(id)).toBeVisible();
      });
    });
  }
}
