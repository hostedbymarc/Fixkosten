import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, expect, FIXTURE, openVerteilen, settled, test, TODAY } from './fixtures';
import { DEC_TODAY, polsterBackup } from './quelle';

// feinschliff-verteilen-konfetti.
// 1 · Überschuss-Sheet (December case, tests/fixtures/quelle.ts, invented): „In die Rücklage“, „In den Polster“,
//     „Investiert“; the line „Vorschlag. …“ under the amount, no ⓘ at the Rücklage; a pencil in each field, a tap
//     on the row puts the cursor in it; a changed field says „geändert · zurücksetzen“, the reset restores the
//     proposal; the bar is empty without a tick and shows only what is ticked.
// 2 · „{Monat} erledigt“ (seed data, 5 October 2026, Depotentgelt open): ticked far down the list, the peas fall over
//     the visible screen (overlay ∩ viewport > 0) and the toast says „Oktober erledigt ✓“; untick and tick again:
//     once more; with reduced motion only the toast.
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/feinschliff-verteilen-konfetti/.

const DIR = 'docs/screenshots/feinschliff-verteilen-konfetti';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

type Tap = (l: Locator) => Promise<void>;

async function shot(page: Page, name: string, target?: Locator) {
  if (target) await target.scrollIntoViewIfNeeded();
  await settled(page);
  if (target) await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
  else await page.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

/** the visible part of an element: its box ∩ the viewport (px²) */
const inViewport = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, window.innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0));
    return w * h;
  });

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Feinschliff Verteilen + Konfetti · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(180_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Sheet: neue Namen, Vorschlag-Zeile, Stift, geändert · zurücksetzen, Balken nur mit Haken', async ({ page }) => {
        await page.clock.setFixedTime(DEC_TODAY);
        await page.goto('/');
        await expect(page.getByTestId('setup-dialog')).toBeVisible();
        await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(polsterBackup())) });
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
        await appSettled(page);
        await openVerteilen(page, tap);
        await animationsDone(page, 'bottom-sheet');
        const sheet = page.getByTestId('verteilen');
        const row = (k: string) => page.getByTestId(`verteilen-${k}`);

        // 1a · the names; 1b · the line under the amount, no ⓘ at the Rücklage
        await expect(row('reserve')).toContainText('In die Rücklage');
        await expect(row('cushion')).toContainText('In den Polster');
        await expect(row('invested')).toContainText('Investiert');
        const hint = page.getByTestId('verteilen-hint');
        await expect(hint).toHaveText('Vorschlag. Beträge änderbar, der Rest rechnet sich mit.');
        // redesign-2-grafiken: 14 px under the 52 px amount (Board 28)
        expect(await hint.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBe(14);
        const below = (await hint.boundingBox())!.y >= (await page.getByTestId('verteilen-surplus').boundingBox())!.y;
        expect(below, 'under the amount').toBe(true);
        await expect(page.getByTestId('reserve-pull-info')).toHaveCount(0);
        await expect(sheet.getByRole('button', { name: /Erklärung/ })).toHaveCount(0);

        // 1c · a pencil in each field (decoration only)
        for (const k of ['reserve', 'cushion']) {
          await expect(page.getByTestId(`verteilen-${k}-pencil`)).toBeVisible();
          await expect(page.getByTestId(`verteilen-${k}-pencil`)).toHaveAttribute('aria-hidden', 'true');
        }

        // 1e · nothing ticked: the bar shows no share
        await expect(page.getByTestId('verteilen-bar')).toHaveAttribute('data-shares', '0.0 0.0 0.0');
        await shot(page, `${tag}-01-sheet-leer`, page.getByTestId('bottom-sheet'));

        // 1c · a tap on the name of the row puts the cursor in its field
        const input = page.getByTestId('verteilen-reserve-input');
        await row('reserve').getByText('In die Rücklage').click();
        await expect(input).toBeFocused();

        // 1d · changed: „geändert · zurücksetzen“, Investiert counts along; the reset brings the proposal back
        const proposal = Number(await row('reserve').getAttribute('data-cents'));
        const investedBefore = Number(await row('invested').getAttribute('data-cents'));
        await expect(page.getByTestId('verteilen-reserve-changed')).toHaveCount(0);
        await input.fill('500');
        await expect(row('reserve')).toHaveAttribute('data-cents', '50000');
        await expect(page.getByTestId('verteilen-reserve-changed')).toHaveText('geändert, zurücksetzen');
        await expect(page.getByTestId('verteilen-cushion-changed')).toHaveCount(0);
        // typing ticks the row: the bar shows its share, Investiert is the rest of the proposal
        await expect(row('reserve')).toHaveAttribute('data-checked', '');
        const surplus = Number(await sheet.getAttribute('data-surplus'));
        const share = ((50000 * 100) / surplus).toFixed(1);
        await expect(page.getByTestId('verteilen-bar')).toHaveAttribute('data-shares', `${share} 0.0 0.0`);
        // fix-investiert-rest: the rest of the proposal – Überschuss − Rücklage − Polster
        const cushion = Number(await row('cushion').getAttribute('data-cents'));
        await expect(row('invested')).toHaveAttribute('data-cents', String(surplus - 50000 - cushion));
        await shot(page, `${tag}-02-sheet-geaendert`, page.getByTestId('bottom-sheet'));
        await tap(page.getByTestId('verteilen-reserve-reset'));
        await expect(row('reserve')).toHaveAttribute('data-cents', String(proposal));
        await expect(page.getByTestId('verteilen-reserve-changed')).toHaveCount(0);
        await expect(input).toHaveValue(/\d/);

        // 1e · the tick away: the bar is empty again; Investiert ticked: only its share
        await tap(page.getByTestId('verteilen-reserve-tick'));
        await expect(page.getByTestId('verteilen-bar')).toHaveAttribute('data-shares', '0.0 0.0 0.0');
        await expect(row('invested')).toHaveAttribute('data-cents', String(investedBefore));
        await tap(page.getByTestId('verteilen-invested-tick'));
        await expect(page.getByTestId('verteilen-bar')).toHaveAttribute('data-shares', `0.0 0.0 ${((investedBefore * 100) / surplus).toFixed(1)}`);
      });

      test('Feier: ganz unten abgehakt → Konfetti über dem Bildschirm + Toast; erneut nach Haken weg/dran; reduced motion nur Toast', async ({ page }) => {
        await page.clock.setFixedTime(TODAY);
        await page.goto('/');
        await page.getByTestId('import-file').setInputFiles(FIXTURE);
        await expect(page.getByTestId('hero')).toBeVisible();
        await appSettled(page);
        const overlay = page.getByTestId('feier-overlay');
        const toast = page.getByTestId('toast');
        const depot = page.locator('[data-position="pos-depotentgelt"]').getByTestId('toggle-paid').first();
        const showDepot = async () => {
          if (!(await depot.isVisible())) await tap(page.getByRole('button', { name: 'Alle ausklappen' }));
          // far down: the end of the list, the hero out of sight
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await depot.scrollIntoViewIfNeeded();
        };

        // nothing on opening the app
        await expect(overlay).toHaveCount(0);
        await showDepot();
        expect(await inViewport(page.getByTestId('hero')), 'the hero is out of sight').toBe(0);
        await shot(page, `${tag}-03-feier-vorher-unten`);

        // 2a/b · the last open position ticked far down: the overlay lies in the viewport, the toast says it
        await tap(depot);
        await expect(overlay).toHaveCount(1);
        await expect(toast).toHaveText('Oktober erledigt ✓');
        expect(await inViewport(overlay)).toBeGreaterThan(0);
        expect(await inViewport(overlay)).toBe(use.viewport.width * use.viewport.height);
        // above the content, never in the way of a tap
        expect(await overlay.evaluate((el) => [getComputedStyle(el).position, getComputedStyle(el).pointerEvents, getComputedStyle(el).zIndex])).toEqual(['fixed', 'none', '35']);
        expect(await overlay.locator('.confetti-pea').count()).toBeGreaterThan(0);
        // the peas are moving in the viewport
        await page.waitForTimeout(700);
        const seen = await overlay.evaluate((el) =>
          [...el.querySelectorAll('.confetti-pea')].filter((p) => {
            const r = p.getBoundingClientRect();
            return r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(p).opacity !== '0';
          }).length,
        );
        expect(seen, 'peas visible on screen').toBeGreaterThan(5);
        await page.screenshot({ path: `${DIR}/${tag}-04-feier-unten.jpg`, type: 'jpeg', quality: 78 });
        // 2e · the card keeps its peas lying at the bottom (no falling there)
        await expect(page.getByTestId('hero').getByTestId('hero-confetti')).toHaveCount(1);
        await expect(page.getByTestId('hero').getByTestId('hero-confetti')).not.toHaveAttribute('data-falling', '');
        // ca. 1,8 s, then gone
        await expect(overlay).toHaveCount(0, { timeout: 4000 });

        // 2c · untick and tick again: once more
        await tap(depot);
        await expect(page.getByTestId('hero-done')).toHaveCount(0);
        await expect(overlay).toHaveCount(0);
        await tap(depot);
        await expect(overlay).toHaveCount(1);
        await expect(toast).toHaveText('Oktober erledigt ✓');
        await expect(overlay).toHaveCount(0, { timeout: 4000 });

        // not on a reload of the app
        await page.reload();
        await expect(page.getByTestId('hero-done')).toBeVisible();
        await appSettled(page);
        await page.waitForTimeout(600);
        await expect(overlay).toHaveCount(0);

        // 2d · reduced motion: only the toast
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.reload();
        await appSettled(page);
        await showDepot();
        await tap(depot);
        await expect(page.getByTestId('hero-done')).toHaveCount(0);
        await tap(depot);
        await expect(toast).toHaveText('Oktober erledigt ✓');
        await page.waitForTimeout(400);
        await expect(overlay).toHaveCount(0);
      });
    });
  }
}
