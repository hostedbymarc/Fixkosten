import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { appSettled, expect, setUpKonto, settled, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// redesign-2-grafiken, Hero als Halbkreis mit Fehlbetrag (was hero-ring: the ring and its middle are gone).
// Data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active. November gets a paid
// one-off of € 12.345,67 (and no other ticks): the month has a gap.
// - the segments share the costs, no Überschuss segment; the middle „−€ X“ and „fehlt“
// - the button „€ X aus dem Polster“; the fold „Bezahlt und offen“ stays and is kept over a restart
// - every bill paid: only „Bezahlt“ in the fold, the status with a check, no progress bar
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

const BIG = 12345.67;
const norm = (s: string | null) => (s ?? '').replace(/\s/g, ' ').trim();
type Tap = (l: Locator) => Promise<void>;

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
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
    test.describe(`Hero-Halbkreis Fehlbetrag · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Fehlbetrag: kein Überschuss-Segment, „−€ X“ und „fehlt“, Knopf aus dem Polster; Bezahlt und offen gemerkt; alles bezahlt', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
          // November: no ticks, but one paid one-off of € 12.345,67 – a gap
          b.data.payments = b.data.payments.filter((p) => p.period !== '2026-11');
          b.data.oneOffs = [...b.data.oneOffs, { id: 'ring-test', period: '2026-11', amount: BIG, label: 'Testrechnung', paidAt: '2026-11-02T09:00:00.000Z' }];
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');
        const half = card.getByTestId('hero-half');
        await expect(half).toBeVisible();

        // the half circle: centred in the card, the middle negative
        const svgBox = (await half.getByTestId('hero-half-svg').boundingBox())!;
        const cardBox = (await card.boundingBox())!;
        expect(Math.abs(svgBox.x + svgBox.width / 2 - (cardBox.x + cardBox.width / 2))).toBeLessThanOrEqual(2);
        const value = half.getByTestId('dein-monat-free-value');
        await expect(value).toHaveAttribute('data-negative', 'true');
        expect(norm(await value.textContent())).toMatch(/^−\s?€\s?\d/);
        await expect(half.getByTestId('hero-half-label')).toHaveText('fehlt');
        const keys = await half.getByTestId('hero-half-segment').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
        expect(keys.length).toBeGreaterThan(1);
        expect(keys).not.toContain('ueberschuss');
        // the button: „€ X aus dem Polster“, full width – the Polster needs money first (€ 20.000 deposited)
        const chip = card.getByTestId('dein-monat-chip');
        await expect(chip).toHaveCount(0);
        const polster = page.getByTestId('polster-card-open');
        await polster.scrollIntoViewIfNeeded();
        await tap(polster);
        await expect(page.getByTestId('polster-sheet')).toBeVisible();
        await expect(page.getByTestId('bottom-sheet').last()).not.toHaveAttribute('data-animating', '');
        await tap(page.getByTestId('polster-in'));
        await page.getByTestId('polster-move-amount').fill('20000');
        await tap(page.getByTestId('polster-move-save'));
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 20.000');
        await expect(async () => {
          if ((await page.getByTestId('polster-sheet').count()) > 0) await page.keyboard.press('Escape');
          await expect(page.getByTestId('polster-sheet')).toHaveCount(0, { timeout: 1000 });
        }).toPass({ intervals: [200, 500], timeout: 10000 });
        await expect(chip).toHaveText(/^€\s?[\d.,]+ aus dem Polster$/);
        const chipBox = (await chip.boundingBox())!;
        const legendBox = (await card.getByTestId('hero-legend').boundingBox())!;
        expect(chipBox.width).toBeGreaterThanOrEqual(legendBox.width - 2);
        await shot(page, `${tag}-fehlt`, card);

        // what page 2 showed: in a fold under the ring, closed by default – „Bezahlt € 12.345,67“, „Noch offen € …“
        const fold = card.getByTestId('dein-monat-amounts-toggle');
        await expect(fold).toHaveAttribute('aria-expanded', 'false');
        expect((await fold.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await tap(fold);
        await expect(fold).toHaveAttribute('aria-expanded', 'true');
        const rows = card.getByTestId('dein-monat-amounts-row');
        await expect(rows).toHaveCount(2);
        expect(norm(await rows.first().textContent())).toBe('Bezahlt€ 12.345,67');
        expect(norm(await rows.last().textContent())).toMatch(/^Noch offen€ \d{1,3}(\.\d{3})*(,\d{2})?$/);
        await shot(page, `${tag}-b-betraege`, card);

        // kept over a restart
        await page.reload();
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15_000 });
        await appSettled(page);
        await expect(fold).toHaveAttribute('aria-expanded', 'true');
        expect(norm(await rows.first().textContent())).toBe('Bezahlt€ 12.345,67');

        // every bill paid: only „Bezahlt“ in the fold, the status line with a check
        await tickAll(page, tap);
        await expect(rows).toHaveCount(1);
        await expect(rows.first()).toContainText('Bezahlt');
        await expect(card.getByTestId('dein-monat-status-text')).toHaveText(/^(Alle \d+ bezahlt|Alles bezahlt)/);
        await expect(card.getByTestId('dein-monat-progress')).toHaveCount(0);
      });
    });
  }
}
