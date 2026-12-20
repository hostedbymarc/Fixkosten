import { animationsDone, eur, expect, isTouchProject, openInfo, test } from './fixtures';
import { withMieteNotFromNet } from '../tests/fixtures/live';
import { importLive, OKT_TODAY } from './live';
import { expectClean } from './measure';

const SWITCH_LABEL = 'Von ‚Frei verfügbar‘ abziehen';
const HINT =
  "Aus, wenn das Geld nicht aus deinem Gehalt kommt. Zum Beispiel eine Mieteinnahme. Es zählt dann zum Vermögensaufbau, aber nicht gegen ‚Frei verfügbar‘.";

test.describe('Schalter „Von ‚Frei verfügbar‘ abziehen“ (Einmalige im Vermögensaufbau)', () => {
  test('Neue einmalige Zahlung: Schalter nur in Vermögensaufbau-Kategorien, Default an', async ({ page }) => {
    await importLive(page, OKT_TODAY);
    await page.getByTestId('add-once').click();
    await animationsDone(page, 'bottom-sheet');
    const sheet = page.getByRole('dialog');
    // a fixed-cost category: no switch
    await sheet.getByLabel('Kategorie').selectOption({ label: 'Sonstiges' });
    await expect(sheet.getByTestId('from-net')).toHaveCount(0);
    // Vermögensaufbau: switch, on by default, with the hint
    await sheet.getByLabel('Kategorie').selectOption({ label: 'Investieren (Vermögensaufbau)' });
    const sw = sheet.getByRole('switch', { name: SWITCH_LABEL });
    await expect(sw).toBeVisible();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    // the hint is in the ⓘ next to the switch label (Tooltips statt Erklärtexte)
    const info = await openInfo(page, sheet.getByTestId('from-net').getByRole('button', { name: `Erklärung: ${SWITCH_LABEL}` }));
    await expect(info).toContainText(HINT);
    await page.keyboard.press('Escape');
    await expect(info).toHaveCount(0);
    await expect(sheet).toBeVisible(); // Esc closes the tooltip, not the sheet
    const box = (await sw.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(32);
    await expectClean(page, '[role="dialog"]');
  });

  test('Oktober: „Miete Nord“ bearbeiten → aus → Frei € 499,50, Abzüge € 4.288,50, Sparquote 16,7 %, Chip; wieder an → wie vorher', async ({ page }) => {
    await importLive(page, OKT_TODAY);
    await expect(page.getByTestId('free-value')).toHaveText(eur('−€ 560,50'));
    const row = page.locator('[data-testid="position-row"][data-position="818b1e26-d2ca-45b1-ae6e-47ad9143b7fc"]');
    await expect(row.locator('[data-testid=position-note][data-not-from-net]')).toHaveCount(0);

    const toggleTo = async (on: boolean) => {
      await row.getByRole('button', { name: 'Miete Nord – Details' }).click();
      await animationsDone(page, 'bottom-sheet');
      await page.getByRole('dialog').getByRole('button', { name: 'Bearbeiten' }).click();
      await animationsDone(page, 'bottom-sheet');
      const sw = page.getByRole('dialog').getByRole('switch', { name: SWITCH_LABEL });
      await expect(sw).toHaveAttribute('aria-checked', String(!on));
      await (isTouchProject() ? sw.tap() : sw.click());
      await expect(sw).toHaveAttribute('aria-checked', String(on));
      await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    };

    await toggleTo(false);
    await expect(page.getByTestId('free-value')).toHaveText(eur('€ 499,50'));
    await expect(page.getByTestId('hero-deductions-value')).toHaveText(eur('€ 4.288,50'));
    await expect(page.getByTestId('hero-deductions-breakdown')).toHaveText(eur('€ 3.488,50 Fixkosten + € 800 Vermögensaufbau'));
    await expect(page.getByTestId('wealth-value')).toHaveText(eur('€ 1.860'));
    // two fixed lines, neither breaks inside
    await expect(page.getByTestId('wealth-rate')).toHaveText(eur('Sparquote 16,7 %'));
    await expect(page.getByTestId('wealth-not-from-net')).toHaveText(eur('€ 1.060 nicht vom Gehalt'));
    for (const id of ['wealth-rate', 'wealth-not-from-net']) {
      const [h, lh] = await page.getByTestId(id).evaluate((el) => [el.getBoundingClientRect().height, parseFloat(getComputedStyle(el).lineHeight)]);
      expect(Math.round(h / lh), id).toBe(1);
    }
    // aufraeumen-3 (Board 19): no chip, a part of the one subline
    await expect(row.locator('[data-testid=position-note][data-not-from-net]')).toContainText('nicht vom Gehalt');
    // unchanged: Fixkosten, im Ø-Monat, Investieren header
    await expect(page.getByTestId('hero-paid')).toHaveText(eur('€ 3.488,50')); // October done: the paid sum
    await expect(page.getByTestId('free-average')).toHaveText(eur('im Ø-Monat € 1.035,83'));
    await expect(page.getByRole('region', { name: 'Investieren' }).getByTestId('group-sum')).toHaveText(eur('€ 1.860'));
    // ⓘ names the part that is not deducted
    const icon = page.getByRole('button', { name: 'Erklärung: Abzüge vom Gehalt' });
    await (isTouchProject() ? icon.tap() : icon.hover());
    await expect(page.getByTestId('hero-deductions-not-from-net')).toHaveText(eur('€ 1.060 Vermögensaufbau nicht vom Gehalt, nicht abgezogen'));
    await page.keyboard.press('Escape');

    await toggleTo(true);
    await expect(page.getByTestId('free-value')).toHaveText(eur('−€ 560,50'));
    await expect(page.getByTestId('wealth-sub')).toHaveText(eur('Sparquote 38,8 %'));
    await expect(page.getByTestId('wealth-not-from-net')).toHaveCount(0);
    await expect(row.locator('[data-testid=position-note][data-not-from-net]')).toHaveCount(0);
  });
  test('VA-Kachel: „Sparquote 16,7 %“ und „€ 1.060 nicht vom Netto“ je eine Zeile, ohne Umbruch (auch iPhone SE)', async ({ page }, info) => {
    // test:voll runs every spec on the iPad Pro (1032 px) now; the old suite never did. On main the tile sublines wrap
    // there – a real bug, fixed by the look commit of redesign-1-grundlook (src/ may not change in the spec commit).
    test.fixme(info.project.name === 'ipad-pro', 'redesign-1-grundlook: auf main bricht die Kachel-Nebenzeile bei 1032 px (iPad Pro hochkant, WebKit) um – behoben mit dem Look-Commit');
    await importLive(page, OKT_TODAY, (b) => {
      b.data = withMieteNotFromNet(b.data);
    });
    // iPhone SE (375 × 667) alongside the iPhone 15 project
    const sizes = info.project.name === 'iphone-15' ? [page.viewportSize()!, { width: 375, height: 667 }] : [page.viewportSize()!];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.waitForTimeout(100);
      await expect(page.getByTestId('wealth-rate')).toHaveText(eur('Sparquote 16,7 %'));
      await expect(page.getByTestId('wealth-not-from-net')).toHaveText(eur('€ 1.060 nicht vom Gehalt'));
      const lines = await page.getByTestId('wealth-sub').evaluate((sub) =>
        [...sub.children].map((el) => {
          const r = el.getBoundingClientRect();
          return { h: r.height, lh: parseFloat(getComputedStyle(el).lineHeight), right: r.right, tile: sub.closest('button, div.glass')!.getBoundingClientRect().right, scroll: el.scrollWidth - el.clientWidth };
        }),
      );
      expect(lines).toHaveLength(2);
      for (const [i, l] of lines.entries()) {
        expect(Math.round(l.h / l.lh), `${size.width}: line ${i + 1} on one line`).toBe(1);
        expect(l.scroll, `${size.width}: line ${i + 1} not cut`).toBeLessThanOrEqual(0);
        expect(l.right, `${size.width}: line ${i + 1} inside the tile`).toBeLessThanOrEqual(l.tile);
      }
      await expectClean(page, '[data-testid="wealth-sub"]');
    }
  });
});
