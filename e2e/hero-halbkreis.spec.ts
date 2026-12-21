import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, expect, setUpKonto, settled, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// redesign-2-grafiken, Hero als Halbkreis (was hero-donut: the ring, the fold and the Sparquote line are gone).
// Data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active.
// - October, November, December: the half circle, the Überschuss in its middle, the legend of four always open
// - the legend plus the Überschuss add up to the salary (to the cent); a tap on a segment shows its positions
// - the button „Überschuss verteilen“ opens „{Monat}-Überschuss“; booked → „✓ Verteilt“
// - the progress bar only while bills are open
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/hero-halbkreis/.

const DIR = 'docs/screenshots/hero-halbkreis';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

const cents = (text: string) => {
  const negative = /−|-/.test(text);
  const v = Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);
  return negative ? -v : v;
};
const centsOf = async (l: Locator) => cents((await l.textContent())!);
type Tap = (l: Locator) => Promise<void>;

const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve) => {
        const open = indexedDB.open('fixkosten');
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('fixkostenkonto');
          get.onsuccess = () => {
            open.result.close();
            resolve((get.result?.value ?? {}) as Record<string, unknown>);
          };
        };
      }),
  );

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

async function enter(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}

/** ticks every open (planned) position of the month shown */
async function tickAll(page: Page, tap: Tap) {
  const main = page.locator('main > :not([data-tab-hidden])');
  if (await main.getByRole('button', { name: 'Alle ausklappen' }).isVisible()) await tap(main.getByRole('button', { name: 'Alle ausklappen' }));
  const open = main.locator('[data-testid="position-row"][data-status="open"]:not([data-unplanned])').getByTestId('toggle-paid');
  for (let n = await open.count(); n > 0; n = await open.count()) {
    await open.first().scrollIntoViewIfNeeded();
    await tap(open.first());
    await expect(open).toHaveCount(n - 1);
  }
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Hero-Halbkreis · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Halbkreis in Oktober/November/Dezember; Legende + Überschuss = Gehalt; Segment zeigt Positionen; Knopf → Überschuss → „Verteilt“; alles bezahlt ohne Balken', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');
        const half = card.getByTestId('hero-half');

        // Polster-Ziel € 20.000, Stand € 14.000
        await tap(page.getByTestId('polster-card-open'));
        await sheetOpen(page, 'polster-sheet');
        await enter(page.getByTestId('polster-goal-input'), '20000');
        await enter(page.getByTestId('polster-balance-input'), '14000');
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 14.000');
        await expect(page.getByTestId('polster-progress')).toHaveText(/^€\s6\.000 bis zum Ziel$/);
        await closeSheet(page, 'polster-sheet');

        // November: the half circle, the Überschuss in the middle, the progress bar under the status
        await expect(half).toBeVisible();
        const svg = half.getByTestId('hero-half-svg');
        await expect(svg).toHaveAttribute('role', 'img');
        await expect(svg).toHaveAttribute('aria-label', /^So teilt sich dein Gehalt: /);
        expect(await half.getByTestId('hero-half-segment').count()).toBeGreaterThan(1);
        await expect(half.getByTestId('hero-half-label')).toHaveText(/^(bleibt nach allem übrig|fehlt)$/);
        await expect(card.getByTestId('dein-monat-progress')).toBeVisible();
        await expect(card.getByTestId('dein-monat-split-toggle')).toHaveCount(0);
        await expect(card.getByTestId('dein-monat-sparquote')).toHaveCount(0);
        // the legend: always four rows, in the arc's order; with the Überschuss = the salary
        const rows = card.getByTestId('hero-legend').locator(':scope > li');
        await expect(rows).toHaveCount(4);
        const keys = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
        expect(keys).toEqual(['direkt', 'spielgeld', 'vermoegen', 'ruecklage']);
        const values = await rows.evaluateAll((els) => els.map((e) => e.querySelector('[data-testid$="-value"]')!.textContent!));
        const salary = await centsOf(card.getByTestId('dein-monat-salary-value'));
        const free = await centsOf(card.getByTestId('dein-monat-free-value'));
        expect(values.map(cents).reduce((a, v) => a + v, 0) + free).toBe(salary);
        await shot(page, `${tag}-november`, card);

        // a segment (Enter, as a tap: the arc's box centre lies off the stroke) opens its positions; again closes them
        const first = half.getByTestId('hero-half-hit').first();
        const key = (await first.getAttribute('data-segment'))!;
        const row = card.locator(`[data-testid="hero-legend"] > li[data-key="${key}"]`);
        await first.focus();
        await page.keyboard.press('Enter');
        await expect(row).toHaveAttribute('data-focused', 'true');
        await expect(first).toHaveAttribute('aria-pressed', 'true');
        await first.focus();
        await page.keyboard.press('Enter');
        await expect(row).not.toHaveAttribute('data-focused', 'true');

        // October and December: the same half circle
        for (const [button, monat] of [
          ['Vorheriger Monat', 'Oktober 2026'],
          ['Nächster Monat', 'November 2026'],
          ['Nächster Monat', 'Dezember 2026'],
          ['Vorheriger Monat', 'November 2026'],
        ] as const) {
          await tap(page.getByRole('button', { name: button }));
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(monat);
          await expect(page.getByTestId('dein-monat').getByTestId('hero-half')).toBeVisible();
          if (monat === 'Dezember 2026') await shot(page, `${tag}-dezember`, page.getByTestId('dein-monat'));
        }

        // redesign-2-grafiken: the full-width button „Überschuss verteilen“ → „November-Überschuss“, nothing ticked;
        // Polster € Y (and Investiert, if > 0) ticked and booked → „✓ Verteilt“
        const chip = card.getByTestId('dein-monat-chip');
        await expect(chip).toHaveAttribute('data-kind', 'split');
        await expect(chip).toHaveText('Überschuss verteilen');
        const surplus = await centsOf(card.getByTestId('dein-monat-free-value'));
        const before = (await stored(page)).cushionBalance as number;
        await tap(chip);
        await sheetOpen(page, 'verteilen-sheet');
        const split = page.getByTestId('verteilen');
        await expect(page.getByRole('heading', { name: 'November-Überschuss' })).toBeVisible();
        const confirm = split.getByTestId('verteilen-confirm');
        await expect(confirm).toHaveText('Haken setzen, was du überwiesen hast');
        await expect(confirm).toBeDisabled();
        // the Rücklage first (until H); set to 0, the Polster takes the chip's € Y and Investiert follows live
        if ((await split.getByTestId('verteilen-reserve').count()) > 0) {
          await split.getByTestId('verteilen-reserve-input').fill('0');
          await expect(split.getByTestId('verteilen-reserve')).toHaveAttribute('data-cents', '0');
        }
        // rule „Alles“: min(Überschuss, what the Polster still needs: € 6.000)
        const y = Math.min(surplus, 600000);
        expect(y).toBeGreaterThan(0);
        await expect(split.getByTestId('verteilen-cushion')).toHaveAttribute('data-cents', String(y));
        await tap(split.getByTestId('verteilen-cushion-tick'));
        const rest = surplus - y;
        await expect(split.getByTestId('verteilen-invested')).toHaveAttribute('data-cents', String(rest));
        // Investiert only counts with an amount (> 0)
        if (rest > 0) await tap(split.getByTestId('verteilen-invested-tick'));
        // aufraeumen-2, M/N: no „Anderen Betrag“, no „Danach …“
        await expect(page.getByText('Anderen Betrag')).toHaveCount(0);
        await expect(page.getByText(/^Danach ist dein Polster/)).toHaveCount(0);
        await expect(confirm).toHaveText(rest > 0 ? '2 buchen' : '1 buchen');
        await shot(page, `${tag}-polster`, page.getByTestId('bottom-sheet'));
        await tap(confirm);
        await expect(split.getByTestId('verteilen-cushion')).toHaveAttribute('data-booked', '');
        if (rest > 0) await expect(split.getByTestId('verteilen-invested')).toHaveAttribute('data-booked', '');
        await expect.poll(async () => ((await stored(page)).cushionConfirmed as Record<string, number>)?.['2026-11']).toBe(y);
        expect((await stored(page)).cushionBalance).toBe(before + y);
        await closeSheet(page, 'verteilen-sheet');
        // every row booked: „✓ Verteilt ›“
        await expect(chip).toHaveAttribute('data-kind', 'done');
        await expect(chip).toHaveText('Verteilt');

        // every bill paid: the progress bar is gone
        await tickAll(page, tap);
        await expect(card.getByTestId('dein-monat-progress')).toHaveCount(0);
        await expect(card.getByTestId('hero-confetti')).toHaveCount(0);
        // the fall is over (its Web Animations finished): the peas where they rest
        await expect
          .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.id === 'confetti-fall' && a.playState === 'running').length), { timeout: 15_000 })
          .toBe(0);
        await expect(page.getByTestId('feier-overlay')).toHaveCount(0, { timeout: 5000 });
        await shot(page, `${tag}-alles-bezahlt`, card);
      });
    });
  }
}
