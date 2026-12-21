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

// Fix after the preview: „Dein Plan“ bar/legend and the hero's inner ring were black (a colour triple token held
// `rgb(…)`, so `rgb(var(--x))` was invalid). Now: Rücklage-Grün, light and dark; the ring's track in the line colour.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Grundlook-Farben · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test('Plan-Balken, Legende und Hero-Ring in Rücklage-Grün', async ({ page, isMobile, hasTouch }, info) => {
      const tap = (l: Locator) => (hasTouch || isMobile ? l.tap() : l.click());
      const token = (name: string) =>
        page.evaluate((n) => {
          const probe = document.createElement('div');
          probe.style.color = `rgb(${getComputedStyle(document.documentElement).getPropertyValue(n).trim()})`;
          document.body.append(probe);
          const c = getComputedStyle(probe).color;
          probe.remove();
          return c;
        }, name);
      const paint = (l: Locator, prop: 'fill' | 'stroke') => l.evaluate((el, p) => getComputedStyle(el)[p], prop);
      await importPolster(page);
      // tick the first open payment: the inner ring then shows the paid share
      await tap(page.locator('[data-testid="toggle-paid"][aria-pressed="false"]').first());

      const progress = page.getByTestId('hero-donut-progress');
      await expect(progress).toHaveCount(1);
      const ring = await token('--hero-progress');
      expect(ring).not.toBe('rgb(0, 0, 0)');
      expect(await paint(progress.locator('circle').first(), 'stroke')).toBe(ring);
      expect(await paint(progress.locator('circle').nth(1), 'fill')).toBe(ring);
      await settled(page);
      await page.getByTestId('dein-monat').screenshot({ path: `${DIR}/${info.project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-9-hero-ring.jpg`, type: 'jpeg', quality: 80 });

      await tap(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await sheetSettled(page);
      const green = await token('--donut-ruecklage');
      const bar = page.getByTestId('plan-have-bar');
      expect(await paint(bar.locator(':scope > rect').nth(1), 'fill')).toBe(green);
      expect(await paint(bar.locator('pattern rect').nth(1), 'fill')).toBe(green);
      const have = page.locator('[data-testid="plan-legend-swatch"][data-kind="have"] rect');
      expect(await paint(have, 'fill')).toBe(green);
      const fresh = page.locator('[data-testid="plan-legend-swatch"][data-kind="fresh"] pattern rect');
      if ((await fresh.count()) > 0) expect(await paint(fresh.nth(1), 'fill')).toBe(green);
    });
  });
}
