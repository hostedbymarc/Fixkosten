import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, closePlan, expect, setUpKonto, settled, test, setSpielgeldSetting, openPolsterFold, zeroReserve, bookRows } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// polster-ziel (Design-Canvas „Erbse – Polster-Ziel Mockups“, Screens 1–5; data like yours, rebuilt; „Neuer Monat
// beginnt am“ 25, today 10 November → November active):
// - Ziel € 20.000 and Stand € 14.000 in „Dein Polster“ → the card of the month, the sheet and „Dein Plan“ show the same
// - „Polster aufgefüllt“ → Stand, bar, the celebration at 75 % (once); „Rückgängig“; a second confirmation celebrates
//   nothing
// - a weak month (Spielgeld above the Überschuss): „Aus Polster genommen“
// - goal reached → „Polster voll · …“; a later month: a muted preview without a button
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots of the five
// screens to docs/screenshots/polster-ziel/.

const DIR = 'docs/screenshots/polster-ziel';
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

async function start(page: Page) {
  await importLive(page, NOV_TODAY, (b) => {
    b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
  });
  await page.getByTestId('konto-invite-enable').click();
  await setUpKonto(page, '0');
}

async function sheetOpen(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toBeVisible();
  await animationsDone(page, 'bottom-sheet');
}

async function closeSheet(page: Page, testId: string) {
  // an Esc right while the sheet takes the focus can get lost (WebKit): pressed again until it is closed
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

async function enter(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}

async function shot(page: Page, name: string, target?: Locator) {
  if (target) await target.scrollIntoViewIfNeeded();
  await settled(page);
  if (target) await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
  else await page.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Polster-Ziel · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(180_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Ziel und Stand → Karte, Screen und Plan gleich; auffüllen mit Feier, Rückgängig; schwacher Monat; Ziel erreicht; Vorschau', async ({ page }) => {
        await start(page);
        const card = page.getByTestId('polster-card-open');
        // without a goal: „Leg dein Polster-Ziel fest ›“
        await expect(page.getByTestId('polster-card-set-goal')).toHaveText('Leg dein Polster-Ziel fest ›');
        await expect(page.getByTestId('cushion-split')).toHaveCount(0);

        // Screen 1: „Dein Polster“
        await tap(card);
        await sheetOpen(page, 'polster-sheet');
        await enter(page.getByTestId('polster-goal-input'), '20000');
        await expect(page.getByTestId('polster-goal-card')).toHaveAttribute('data-goal', '2000000');
        await enter(page.getByTestId('polster-balance-input'), '14000');
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 14.000');
        await expect(page.getByTestId('polster-progress')).toHaveText('€ 6.000 bis zum Ziel');
        // redesign-2-grafiken (Board 28): no bar in the sheet – the step line with the goal as a dashed line
        await expect(page.getByTestId('polster-chart-goal')).toHaveCount(1);
        // aufraeumen-2, J: no hint box „Noch € X bis …“ – „{p} % · fehlt € X“ stays
        await expect(page.getByTestId('polster-nudge')).toHaveCount(0);
        // aufraeumen-3 (Board 21): one sentence „Reicht für {n} Monate Fixkosten.“; n as on the card
        const months = Number(await page.getByTestId('polster-pays-sentence').getAttribute('data-months')).toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        expect(months).toMatch(/^\d+,\d$/);
        await shot(page, `${tag}-1-polster`, page.getByTestId('bottom-sheet'));
        await closeSheet(page, 'polster-sheet');

        // Screen 5: the card shows the same
        await expect(page.getByTestId('polster-card-balance')).toHaveText('€ 14.000');
        // redesign-2-grafiken: the short card – Stand, bar, „€ X bis zum Ziel“ (the months only in the sheet)
        await expect(page.getByTestId('polster-card-bar')).toHaveAttribute('data-percent', '70');
        await expect(page.getByTestId('polster-card-progress')).toHaveText('€ 6.000 bis zum Ziel');
        await shot(page, `${tag}-5-monat-polster`);

        // Screen 4 (plan-drei-antworten): the Polster is not in „Dein Plan“ any more – only „aus dem Polster“ in ③
        await tap(page.getByTestId('next-salary'));
        await sheetOpen(page, 'plan-sheet');
        const planText = await page.getByTestId('plan-sheet').innerText();
        expect(planText.replace(/aus dem Polster/g, '')).not.toMatch(/Polster/);
        expect(planText).not.toMatch(/Polster deckt|Polster reicht|fehlen nur noch/);
        await shot(page, `${tag}-4-plan`, page.getByTestId('bottom-sheet'));
        await closePlan(page);

        // Screen 2: the Überschuss of November goes into the Polster (verteilen-sheet: „November-Überschuss“, the chip)
        const surplus = await centsOf(page.getByTestId('dein-monat-free-value'));
        expect(surplus).toBeGreaterThan(100000);
        await expect(page.getByTestId('dein-monat').getByTestId('cushion-split')).toHaveCount(0);
        await expect(page.getByTestId('dein-monat-chip')).toHaveAttribute('data-kind', 'split');
        await tap(page.getByTestId('dein-monat-chip'));
        await sheetOpen(page, 'verteilen-sheet');
        const month = page.getByTestId('bottom-sheet');
        // the Rücklage at 0, the Polster by the rule „Alles“; nothing ticked yet
        const block = page.getByTestId('verteilen');
        // redesign-1-grundlook, C4: nothing ticked – the button says what to do, greyed out
        await expect(page.getByTestId('verteilen-confirm')).toHaveText('Haken setzen, was du überwiesen hast');
        await expect(page.getByTestId('verteilen-confirm')).toBeDisabled();
        await zeroReserve(page);
        await expect(page.getByTestId('verteilen-cushion')).toHaveAttribute('data-cents', String(Math.min(surplus, 600000)));
        const after = 1400000 + Math.min(surplus, 600000);
        const pct = Math.floor((after * 100) / 2000000);
        // N: no „Danach ist dein Polster …“
        await expect(page.getByText(/^Danach ist dein Polster/)).toHaveCount(0);
        await shot(page, `${tag}-2-ueberschuss-verteilen`, month);
        await bookRows(page, ['cushion'], tap);
        await expect.poll(() => centsOf(page.getByTestId('polster-card-balance'))).toBe(after);
        await expect(page.getByTestId('polster-card-bar')).toHaveAttribute('data-percent', String(pct));
        // 75 % crossed: the confetti falls once
        await expect(block.locator('[data-testid=hero-confetti][data-falling]')).toHaveCount(1);
        await expect(page.getByRole('button', { name: 'Rückgängig' }).first()).toBeVisible();
        // no second booking of the same row
        await expect(page.getByTestId('verteilen-cushion-tick')).toBeDisabled();

        // „Rückgängig“: back to € 14.000, the proposal again; booking once more celebrates nothing
        await tap(page.getByTestId('verteilen-cushion-undo'));
        await expect(page.getByTestId('polster-card-balance')).toHaveText('€ 14.000');
        await expect(page.getByTestId('verteilen-cushion')).not.toHaveAttribute('data-booked', '');
        await zeroReserve(page);
        await bookRows(page, ['cushion'], tap);
        await expect(block.locator('[data-testid=hero-confetti][data-falling]')).toHaveCount(0);
        await tap(page.getByTestId('verteilen-cushion-undo'));
        await expect(page.getByTestId('verteilen-cushion')).not.toHaveAttribute('data-booked', '');
        await closeSheet(page, 'verteilen-sheet');

        // Screen 3: a weak month – the Spielgeld above the Überschuss
        await setSpielgeldSetting(page, String(Math.ceil(surplus / 100) + 500));
        // the card follows at once: wait for the negative Überschuss (no fixed time)
        await expect.poll(() => centsOf(page.getByTestId('dein-monat-free-value'))).toBeLessThan(0);
        const gap = -(await centsOf(page.getByTestId('dein-monat-free-value')));
        await expect(page.getByTestId('dein-monat-chip')).toHaveAttribute('data-kind', 'out');
        await tap(page.getByTestId('dein-monat-chip'));
        await sheetOpen(page, 'verteilen-sheet');
        const split = page.getByTestId('cushion-split');
        await expect(split).toHaveAttribute('data-kind', 'take');
        await expect.poll(() => centsOf(page.getByTestId('cushion-split-amount'))).toBe(Math.min(gap, 1400000));
        await expect(page.getByTestId('cushion-split-salary')).toContainText('Gehalt brauchst du den Polster nicht.');
        await shot(page, `${tag}-3-schwacher-monat`, month);
        await tap(page.getByTestId('cushion-split-confirm'));
        await expect(page.getByTestId('cushion-split-confirmed')).toContainText('aus dem Polster genommen.');
        await expect.poll(() => centsOf(page.getByTestId('polster-card-balance'))).toBe(1400000 - Math.min(gap, 1400000));
        await tap(page.getByTestId('cushion-split-undo'));
        await expect(page.getByTestId('polster-card-balance')).toHaveText('€ 14.000');
        await closeSheet(page, 'verteilen-sheet');

        // goal reached (Spielgeld back off)
        await setSpielgeldSetting(page, '');
        await tap(card);
        await sheetOpen(page, 'polster-sheet');
        await openPolsterFold(page);
        await enter(page.getByTestId('polster-balance-input'), '20000');
        // aufraeumen-3 (Board 21): the head of the card says it
        await expect(page.getByTestId('polster-progress')).toHaveText('Ziel erreicht');
        await expect(page.getByTestId('polster-goal-card')).toHaveAttribute('data-reached', 'true');
        // verteilen-sheet, V: no Überschuss block in „Dein Polster“
        await expect(page.getByTestId('verteilen')).toHaveCount(0);
        await closeSheet(page, 'polster-sheet');
        // the goal reached, the Überschuss still there – „Verteilen ›“: no row „Polster“, Investiert open
        await expect(page.getByTestId('dein-monat-chip')).toHaveAttribute('data-kind', 'split');
        await tap(page.getByTestId('dein-monat-chip'));
        await sheetOpen(page, 'verteilen-sheet');
        await expect(page.getByTestId('verteilen-cushion')).toHaveCount(0);
        await expect(page.getByTestId('verteilen-invested')).toBeVisible();
        await closeSheet(page, 'verteilen-sheet');

        // a later month: a muted preview, no button
        await tap(card);
        await sheetOpen(page, 'polster-sheet');
        await openPolsterFold(page);
        await enter(page.getByTestId('polster-balance-input'), '14000');
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 14.000');
        await closeSheet(page, 'polster-sheet');
        await tap(page.getByRole('button', { name: 'Nächster Monat' }));
        await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-when', 'future');
        await expect(page.getByTestId('polster-card')).toHaveCount(0);
        const chip = page.getByTestId('dein-monat-chip');
        if ((await chip.count()) > 0) {
          await tap(chip);
          await sheetOpen(page, 'verteilen-sheet');
          await expect(page.getByTestId('cushion-split')).toHaveAttribute('data-preview', '');
          await expect(page.getByTestId('cushion-split-confirm')).toHaveCount(0);
          await closeSheet(page, 'verteilen-sheet');
        }
      });
    });
  }
}
