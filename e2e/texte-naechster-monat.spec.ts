import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { naechsterDataset, naechsterSettings, N_START } from '../tests/fixtures/naechster-monat';
import { animationsDone, appSettled, expect, settled, test } from './fixtures';
import { DEC_TODAY } from './quelle';

// texte-naechster-monat: the case seen on the device, rebuilt in tests/fixtures/naechster-monat.ts (invented,
// „Bei Fälligkeit“). Karte „Nächster großer Monat“: Jänner € 889 (redesign-2-grafiken: no lines, a mini year chart).
// „Plan ansehen“ → under € 149,19 „Wegen Jänner. Danach ca. € 686.“
// iPhone 15, iPad portrait/landscape, desktop 1440; screenshots to docs/screenshots/texte-naechster-monat/.
// TEXTE_SHOTS=vorher: only the screenshots (for the state before the fix), no assertions.

const DIR = 'docs/screenshots/texte-naechster-monat';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.TEXTE_SHOTS === 'vorher';
const SUFFIX = BEFORE ? 'vorher' : 'nachher';

const VIEWPORTS = {
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

type Tap = (l: Locator) => Promise<void>;
const euro = (s: string) => new RegExp(`^€\\s${s.replace('.', '\\.')}$`);

function backup(): BackupFile {
  const ds = naechsterDataset();
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-04T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: N_START, fixkostenkonto: storedKonto(naechsterSettings('due')) },
  };
}

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}-${SUFFIX}.jpg`, type: 'jpeg', quality: 78 });
}

/** no text cut off: every line of the card fits its box */
async function nothingCut(card: Locator) {
  const cut = await card.locator('span').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden').map((e) => e.textContent));
  expect(cut, 'abgeschnittener Text').toEqual([]);
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  test.describe(`Nächster großer Monat · Wegen/Danach · ${vp}`, () => {
    test.use({ ...use, colorScheme: 'light' });
    test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
    test.setTimeout(180_000);
    const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

    test('Dezember: Karte Jänner 840 · 35 · 14 = 889; Plan „Wegen Jänner. Danach ca. € 686.“', async ({ page }) => {
      await page.clock.setFixedTime(DEC_TODAY);
      await page.goto('/');
      await expect(page.getByTestId('setup-dialog')).toBeVisible();
      await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
      await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
      await appSettled(page);

      // ── 1: the card
      const big = page.getByTestId('big-month');
      await expect(big).toHaveAttribute('data-period', '2027-01');
      await expect(page.getByTestId('big-month-head')).toHaveText(/^Jänner\s*€\s889$/);
      await shot(page, `${vp}-karte`, big);
      if (!BEFORE) {
        // redesign-2-grafiken: a short card – no lines; the status and a mini year chart (Jänner = the next month)
        await expect(big.getByTestId('big-month-line')).toHaveCount(0);
        // redesign-2-grafiken: ready without anything to add → no subline
        if ((await big.getByTestId('big-month-status').count()) > 0) await expect(big.getByTestId('big-month-status')).toHaveText(/^(kommt mit dem Dezember-Gehalt|Schon angespart)$/);
        expect(await big.getAttribute('aria-label')).not.toContain('vorbereitet');
        const bars = big.getByTestId('big-month-year').locator('rect');
        await expect(bars).toHaveCount(12);
        await expect(bars.first()).toHaveAttribute('data-cents', '88900');
        await expect(bars.first()).toHaveAttribute('data-next', 'true');
        await nothingCut(big);
      }

      // ── 2: „Plan ansehen“ → ① „Zur Seite legen“
      await tap(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await animationsDone(page, 'bottom-sheet');
      const set = page.getByTestId('plan-card-set');
      await expect(page.getByTestId('plan-set-amount')).toHaveText(euro('149,19'));
      await shot(page, `${vp}-zur-seite-legen`, set);
      if (!BEFORE) {
        await expect(page.getByTestId('plan-set-state')).toHaveText('Deckt alles, was im Jänner fällig ist.');
        await expect(page.getByTestId('plan-set-state')).toHaveAttribute('data-because', '2027-01');
        // aufraeumen-3 (Board 20): no „Danach“, no „Wofür?“ – „Fällig“ lists the three Jänner payments
        await expect(page.locator('[data-testid=plan-due-group][data-period="2027-01"] [data-testid=plan-next-row]')).toHaveCount(3);
      }
    });
  });
}
