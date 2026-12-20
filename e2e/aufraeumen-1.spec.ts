import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, expect, row, settled, test } from './fixtures';
import { importQuelle } from './quelle';

// aufraeumen-1 (the December case, invented: tests/fixtures/quelle.ts, „Gleichmäßig“, today 4.12.2026):
// - Dein Plan: ① „Wegen {M}. Danach ca. € X.“ (texte-naechster-monat: M from „Wofür?“, X = ① of the next salary); ② one line „a % da · b % … · c % …“, no „Seit …“; ③ without
//   „Dein Spielgeld“; „Ansparen · Gleichmäßig ›“ folds the choice open (tap and keyboard)
// - „Betrag für Dezember“: no note line; the effect line only once „Bezahlt aus“ differs from the start
// - Hero: no „Rechnungen + Vermögensaufbau“; „x von n bezahlt“ counts what the middle counts
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark. Screenshots to
// docs/screenshots/aufraeumen-1/; AUFRAEUMEN_SHOTS=vorher takes the „vorher“ set only (on the state before the sprint).

const DIR = 'docs/screenshots/aufraeumen-1';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.AUFRAEUMEN_SHOTS === 'vorher';
const SUFFIX = BEFORE ? 'vorher' : 'nachher';

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

type Tap = (l: Locator) => Promise<void>;

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}-${SUFFIX}.jpg`, type: 'jpeg', quality: 78 });
}

/** the whole sheet in one picture: the viewport grows for the shot, then goes back */
async function sheetShot(page: Page, name: string) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 3000 });
  await settled(page);
  await shot(page, name, page.getByTestId('bottom-sheet'));
  await page.setViewportSize(size);
  await settled(page);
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
    test.describe(`Aufräumen 1 · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Plan A–E, Dialog F–G, Hero H–I', async ({ page }) => {
        await importQuelle(page, 'even');
        const card = page.getByTestId('dein-monat');
        const donut = card.getByTestId('hero-donut');

        // ── Hero (H, I)
        await shot(page, `${tag}-hero`, card);
        if (!BEFORE) {
          await expect(donut.getByTestId('hero-donut-basis')).toHaveCount(0);
          const counter = card.getByTestId('dein-monat-bills-open');
          await expect(counter).toHaveText(/^\d+ von \d+ bezahlt$/);
          const [, x, n] = /^(\d+) von (\d+)/.exec((await counter.textContent())!)!;
          // the middle (view A) says the same „x von n“
          await expect(donut.getByTestId('hero-donut-sub')).toContainText(new RegExp(`${x} von ${n}`, 'i'));
          await expect(donut).toHaveAttribute('data-count', n!);
        }

        // ── Dein Plan (A – E)
        await tap(page.getByTestId('next-salary'));
        await sheetOpen(page, 'plan-sheet');
        await sheetShot(page, `${tag}-plan-zu`);
        const sheet = page.getByTestId('plan-sheet');
        if (!BEFORE) {
          // texte-naechster-monat: M = latest due month in „Wofür?“ – with „Gleichmäßig“ the last payment of the plan (Dezember 2027)
          // aufraeumen-3 (Board 20): „Deckt alles, was im {M} fällig ist.“; a legend instead of the % line
          await expect(page.getByTestId('plan-set-state')).toHaveText('Deckt alles, was im Dezember fällig ist.');
          await expect(page.getByTestId('plan-legend')).toBeVisible();
          await expect(page.getByTestId('plan-have-legend')).toHaveCount(0);
          await expect(page.getByTestId('plan-have-since')).toHaveCount(0);
          await expect(page.getByTestId('plan-spielgeld')).toHaveCount(0);
          await expect(sheet).not.toContainText('Seit 25.11.');
          await expect(sheet).not.toContainText('Dein Spielgeld');
          await expect(sheet).not.toContainText('Wie zahlst du große Zahlungen');
          await expect(sheet).not.toContainText('Wie wird angespart');
          // aufraeumen-3: „Übrig nach allem“ is gone, „Überschuss der nächsten Monate“ is always open
          await expect(page.getByTestId('plan-card-left')).toContainText('Überschuss der nächsten Monate');
          const how = page.getByTestId('plan-how-toggle');
          await expect(how).toHaveText(/^Ansparen\s*Gleichmäßig ›$/);
          await expect(how).toHaveAttribute('aria-expanded', 'false');
        }
        // every fold open
        const closed = sheet.locator('[data-testid$="-toggle"][aria-expanded="false"]');
        for (let i = 0; i < 10 && (await closed.count()) > 0; i++) await closed.first().dispatchEvent('click');
        await expect(closed).toHaveCount(0);
        await sheetShot(page, `${tag}-plan-auf`);
        if (!BEFORE) {
          const body = page.getByTestId('plan-how-body');
          await expect(body.getByTestId('plan-mode-even')).toHaveAttribute('aria-checked', 'true');
          await expect(body.getByTestId('plan-payments-open')).toHaveText('Einzelne Zahlungen anpassen ›');
          await expect(body.getByTestId('plan-mode-title')).toHaveCount(0);
          // by keyboard: closes and opens again, the focus ring on the row
          const how = page.getByTestId('plan-how-toggle');
          await how.focus();
          await page.keyboard.press('Enter');
          await expect(how).toHaveAttribute('aria-expanded', 'false');
          await page.keyboard.press(' ');
          await expect(how).toHaveAttribute('aria-expanded', 'true');
          if (!use.hasTouch) {
            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Tab');
            await expect(how).toBeFocused();
            const ring = await how.evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle);
            expect(ring).not.toBe('nonenone');
          }
        }
        await closeSheet(page, 'plan-sheet');

        // ── Betrag bearbeiten (G): Baurechtszins, Rücklage → Direkt
        const baurecht = row(page, 'h-baurecht');
        await tap(baurecht.getByTestId('position-amount-edit'));
        await sheetOpen(page, 'amount-sheet');
        await shot(page, `${tag}-dialog-vor`, page.getByTestId('bottom-sheet'));
        if (!BEFORE) {
          await expect(page.getByTestId('paid-from-note')).toHaveCount(0);
          await expect(page.getByTestId('paid-from-effect')).toHaveCount(0);
        }
        await tap(page.getByTestId('paid-from-direct'));
        await expect(page.getByTestId('paid-from-effect')).toHaveText(/^Dezember übrig €\s[\d.]+,\d{2} → €\s[\d.]+,\d{2}$/);
        await shot(page, `${tag}-dialog-nach`, page.getByTestId('bottom-sheet'));
        if (!BEFORE) {
          await tap(page.getByTestId('paid-from-reserve'));
          await expect(page.getByTestId('paid-from-effect')).toHaveCount(0);
        }
        await tap(page.getByTestId('amount-cancel'));
        await expect(page.getByTestId('amount-sheet')).toHaveCount(0);
      });
    });
  }
}
