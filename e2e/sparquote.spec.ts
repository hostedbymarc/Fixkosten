import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, bookRows, expect, setUpKonto, settled, test, zeroReserve } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// sparquote (data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active):
// - „So teilt sich dein Gehalt“ open → under „Summe = dein Gehalt“ „Sparquote November q1 %“
// - „+ Einzahlen“ vom Gehalt → „· mit Polster und Investiert q2 %“
// - the row „Investiert“ in „November-Überschuss“ booked → q2 rises; „Rückgängig“ takes it back
// - „Verlauf“: an entry „Vom Gehalt“ off → „nicht vom Gehalt“, q2 falls
// - a restart keeps everything
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/sparquote/.

const DIR = 'docs/screenshots/sparquote';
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
/** as the app: tenths of a percent, rounded half up */
const permille = (part: number, whole: number) => Math.floor((2 * part * 1000 + whole) / (2 * whole));
const pct = (tenths: number) => `${(tenths / 10).toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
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

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Sparquote · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Sparquote: q1; Einzahlung vom Gehalt → q2; investiert → q2 steigt, Rückgängig; nicht vom Gehalt → q2 sinkt; Neustart', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');

        // Polster-Ziel € 20.000, Stand € 14.000 (the Stand is no money from the salary)
        await tap(page.getByTestId('polster-card-open'));
        await sheetOpen(page, 'polster-sheet');
        await enter(page.getByTestId('polster-goal-input'), '20000');
        await expect(page.getByTestId('polster-goal')).toHaveText('Ziel € 20.000');
        await enter(page.getByTestId('polster-balance-input'), '14000');
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 14.000');
        await closeSheet(page, 'polster-sheet');

        // the legend open: „Sparquote November q1 %“ under the sum, nothing more yet
        const toggle = card.getByTestId('dein-monat-split-toggle');
        await tap(toggle);
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const line = card.getByTestId('dein-monat-sparquote');
        await expect(line).toBeVisible();
        const net = await centsOf(card.getByTestId('dein-monat-split-sum-value'));
        const wealthRow = card.getByTestId('dein-monat-wealth-value');
        const wealth = (await wealthRow.count()) ? await centsOf(wealthRow) : 0;
        const q1 = permille(wealth, net);
        await expect(card.getByTestId('dein-monat-sparquote-q1')).toHaveText(`Sparquote November ${pct(q1)}`);
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveCount(0);
        // under the sum, in the same muted 13 px
        const [sum, row] = await Promise.all([card.getByTestId('dein-monat-split-sum').boundingBox(), line.boundingBox()]);
        expect(row!.y).toBeGreaterThanOrEqual(sum!.y + sum!.height - 1);
        expect(await line.evaluate((el) => getComputedStyle(el).fontSize)).toBe('13px');
        // the ⓘ opens its explanation
        await tap(card.getByTestId('dein-monat-sparquote-info'));
        await expect(page.getByRole('tooltip')).toContainText('Vermögensaufbau plus, was du aus dem Gehalt in den Polster legst und investierst.');
        await page.keyboard.press('Escape');
        await shot(page, `${tag}-1-sparquote`, card);

        // „+ Einzahlen“ € 1.000, „Vom Gehalt“ on by default → q2
        await tap(page.getByTestId('polster-card-in'));
        await sheetOpen(page, 'polster-sheet');
        await expect(page.getByTestId('polster-move-salary-switch')).toHaveAttribute('aria-checked', 'true');
        await page.getByTestId('polster-move-amount').fill('1000');
        await page.getByTestId('polster-move-note').fill('Bonus');
        await tap(page.getByTestId('polster-move-save'));
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 15.000');
        await closeSheet(page, 'polster-sheet');
        let extra = 100000;
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveText(`mit Polster und Investiert ${pct(permille(wealth + extra, net))}`);

        // „November-Überschuss“: € 500 into the Polster (vom Gehalt), then the rest „Investiert“
        const chip = card.getByTestId('dein-monat-chip');
        await expect(chip).toHaveAttribute('data-kind', 'split');
        const surplus = await centsOf(card.getByTestId('dein-monat-free-value'));
        await tap(chip);
        await sheetOpen(page, 'verteilen-sheet');
        // verteilen-sheet, R: Rücklage 0, Polster € 500 (typing ticks the row), „1 buchen“
        await zeroReserve(page);
        await page.getByTestId('verteilen-cushion-input').fill('500');
        await expect(page.getByTestId('verteilen-cushion')).toHaveAttribute('data-cents', '50000');
        await expect(page.getByTestId('verteilen-cushion-tick')).toHaveAttribute('aria-checked', 'true');
        await bookRows(page, ['cushion'], tap);
        extra += 50000;
        const free = surplus - 50000;
        // fix-investiert-rest: after booking the field shows the proposal again – Investiert is the rest after it
        await zeroReserve(page);
        const inv = page.getByTestId('verteilen-invested');
        await expect(inv).toHaveAttribute('data-cents', String(free));
        expect(await centsOf(page.getByTestId('verteilen-invested-amount'))).toBe(free);
        // T: no switch „investiert“ any more – the row „Investiert“ is ticked and booked
        await expect(page.getByTestId('invested-switch')).toHaveCount(0);
        await expect(page.getByTestId('verteilen-invested-tick')).toHaveAttribute('aria-checked', 'false');
        await shot(page, `${tag}-2-investiert-frage`, page.getByTestId('bottom-sheet'));
        await bookRows(page, ['invested'], tap);
        await expect.poll(async () => ((await stored(page)).investedConfirmed as Record<string, number>)?.['2026-11']).toBe(free);
        await shot(page, `${tag}-3-investiert`, page.getByTestId('bottom-sheet'));
        await closeSheet(page, 'verteilen-sheet');
        const withInvest = pct(permille(wealth + extra + free, net));
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveText(`mit Polster und Investiert ${withInvest}`);

        // S: „Rückgängig“ on the row „Investiert“: back to the Polster only; booked again
        await tap(chip);
        await sheetOpen(page, 'verteilen-sheet');
        await tap(page.getByTestId('verteilen-invested-undo'));
        await expect(inv).not.toHaveAttribute('data-booked', '');
        await expect.poll(async () => ((await stored(page)).investedConfirmed as Record<string, number> | undefined)?.['2026-11']).toBeUndefined();
        await closeSheet(page, 'verteilen-sheet');
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveText(`mit Polster und Investiert ${pct(permille(wealth + extra, net))}`);
        await tap(chip);
        await sheetOpen(page, 'verteilen-sheet');
        await zeroReserve(page);
        await bookRows(page, ['invested'], tap);
        await expect.poll(async () => ((await stored(page)).investedConfirmed as Record<string, number>)?.['2026-11']).toBe(free);
        await closeSheet(page, 'verteilen-sheet');
        await tap(page.getByTestId('polster-card-open'));
        await sheetOpen(page, 'polster-sheet');

        // „Verlauf“: „Bonus“ → „Vom Gehalt“ off → „nicht vom Gehalt“
        const bonus = page.getByTestId('polster-history-row').filter({ hasText: 'Bonus' });
        await bonus.scrollIntoViewIfNeeded();
        await tap(bonus.getByTestId('polster-history-open'));
        const entry = page.getByTestId('polster-entry');
        await expect(entry).toBeVisible();
        // the entry sheet on top of „Dein Polster“
        await page.getByTestId('bottom-sheet').last().evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        await expect(entry.getByTestId('polster-entry-amount')).toHaveText('+€ 1.000');
        await expect(entry.getByTestId('polster-entry-note')).toHaveText('Bonus');
        const sw = entry.getByTestId('polster-entry-salary-switch');
        await expect(sw).toHaveAttribute('aria-checked', 'true');
        await tap(sw);
        await expect(sw).toHaveAttribute('aria-checked', 'false');
        await shot(page, `${tag}-4-verlauf-eintrag`, page.getByTestId('bottom-sheet').last());
        // Esc closes only the entry; „Dein Polster“ stays
        await page.keyboard.press('Escape');
        await expect(entry).toHaveCount(0);
        await expect(page.getByTestId('polster-sheet')).toBeVisible();
        // aufraeumen-3 (Board 21): „vom Gehalt“ only for entries from the salary – switched off, it is gone
        await expect(bonus.getByTestId('polster-history-salary')).toHaveCount(0);
        await closeSheet(page, 'polster-sheet');
        extra -= 100000;
        const after = pct(permille(wealth + extra + free, net));
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveText(`mit Polster und Investiert ${after}`);
        await shot(page, `${tag}-5-nicht-vom-gehalt`, card);

        // a restart keeps everything
        await page.reload();
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15_000 });
        await appSettled(page);
        await expect(card.getByTestId('dein-monat-split-toggle')).toHaveAttribute('aria-expanded', 'true');
        await expect(card.getByTestId('dein-monat-sparquote-q1')).toHaveText(`Sparquote November ${pct(q1)}`);
        await expect(card.getByTestId('dein-monat-sparquote-q2')).toHaveText(`mit Polster und Investiert ${after}`);
        const s = await stored(page);
        expect((s.investedConfirmed as Record<string, number>)['2026-11']).toBe(free);
        expect((s.cushionMoves as { note?: string; fromSalary?: boolean }[]).find((m) => m.note === 'Bonus')!.fromSalary).toBe(false);
      });
    });
  }
}
