import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, expect, setUpKonto, settled, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// plan-drei-antworten (data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active):
// - „Dein Plan“: exactly three cards (① Zur Seite legen, ② Schon vorhanden, ③ Übrig nach allem) and „Wie wird angespart?“
// - ① = „Rücklage“ of the month card; ③ = its Überschuss
// - no Polster texts („Polster deckt“, „Polster reicht“); „aus dem Polster“ only in ③
// - a tick in the month tab (Hotel Lissabon, € 504 planned, € 524 paid): ✓ under „Als Nächstes fällig“, „+ € 20,00
//   teurer · aus dem Oktober-Gehalt“, ② changes; the tick taken back: the values as before
// - the folds open by tap and by keyboard
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/plan-drei-antworten/.

const DIR = 'docs/screenshots/plan-drei-antworten';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

const PAYMENT = 'Hotel Lissabon';
const cents = (text: string) => {
  const negative = /−|-/.test(text);
  const v = Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);
  return negative ? -v : v;
};
const centsOf = async (l: Locator) => cents((await l.textContent())!);
const data = async (l: Locator) => Number(await l.getAttribute('data-cents'));
const norm = (s: string | null) => (s ?? '').replace(/\s/g, ' ').trim();
type Tap = (l: Locator) => Promise<void>;

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

async function openPlan(page: Page, tap: Tap) {
  await tap(page.getByTestId('next-salary'));
  await expect(page.getByTestId('plan-sheet')).toBeVisible();
  await animationsDone(page, 'bottom-sheet');
}

async function closeSheet(page: Page, testId: string) {
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

/** the values of the three cards */
async function values(page: Page) {
  const set = page.getByTestId('plan-set-amount');
  return {
    set: (await set.count()) ? await data(set) : 0,
    have: await data(page.getByTestId('plan-have-amount')),
    needed: await data(page.getByTestId('plan-have-needed')),
    left: await data(page.getByTestId('plan-left-amount')),
  };
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Dein Plan: drei Antworten · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('drei Karten; ① = Rücklage der Monatskarte; kein Polster; Abhaken/Ist/Hakerl weg live; Aufklappen per Tap und Tastatur', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');
        // the month card: the Überschuss of this month
        await tap(card.getByTestId('dein-monat-split-toggle'));
        const surplus = await centsOf(card.getByTestId('dein-monat-free-value'));

        await openPlan(page, tap);
        const sheet = page.getByTestId('plan-sheet');
        await expect(page.getByTestId('plan-sub')).toHaveText(/^Für unregelmäßige Zahlungen\. Ab \S+-Gehalt\.$/);
        // exactly three cards, in this order, then „Ansparen“
        const order = await sheet.evaluate((el) => [...el.children].map((c) => c.getAttribute('data-testid')));
        expect(order).toEqual(['plan-card-set', 'plan-card-have', 'plan-card-left', 'plan-mode']);
        await expect(sheet.locator('[data-testid^="plan-card-"]')).toHaveCount(3);
        const before = await values(page);
        expect(before.left).toBe(surplus);
        // ① = „Rücklage“ of the month card of the salary being planned (its month: data-period)
        const salaryPeriod = (await page.getByTestId('plan-card-set').getAttribute('data-period'))!;
        await closeSheet(page, 'plan-sheet');
        const label = (p: string) => new Date(Number(p.slice(0, 4)), Number(p.slice(5, 7)) - 1, 1).toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });
        const heading = page.getByRole('heading', { level: 1 });
        const activeLabel = (await heading.textContent())!;
        if (activeLabel !== label(salaryPeriod)) {
          await tap(page.getByRole('button', { name: 'Nächster Monat' }));
          await expect(heading).toHaveText(label(salaryPeriod));
        }
        expect(before.set).toBe(await centsOf(page.getByTestId('dein-monat').getByTestId('dein-monat-transfer-value')));
        if (activeLabel !== label(salaryPeriod)) {
          await tap(page.getByRole('button', { name: 'Vorheriger Monat' }));
          await expect(heading).toHaveText(activeLabel);
        }
        await openPlan(page, tap);
        // no Polster in „Dein Plan“; „aus dem Polster“ only in ③
        const text = norm(await sheet.innerText());
        expect(text).not.toMatch(/Polster deckt|Polster reicht/);
        const inSheet = (text.match(/aus dem Polster/g) ?? []).length;
        const inLeft = (norm(await page.getByTestId('plan-card-left').innerText()).match(/aus dem Polster/g) ?? []).length;
        expect(inSheet).toBe(inLeft);
        await shot(page, `${tag}-zu`, page.getByTestId('bottom-sheet'));

        // the folds: by tap …
        const what = page.getByTestId('plan-set-what-toggle');
        if (await what.count()) {
          await tap(what);
          await expect(what).toHaveAttribute('aria-expanded', 'true');
          await expect(page.getByTestId('plan-set-sum')).toBeVisible();
          // plan-horizont: the lines (and the rounding) add up to ①
          const lines = await page.getByTestId('plan-set-row').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-cents') ?? 0)));
          const round = page.getByTestId('plan-set-round');
          const rounding = (await round.count()) ? cents((await round.locator('span').last().textContent())!) : 0;
          expect(lines.reduce((a, c) => a + c, 0) + rounding).toBe(before.set);
          await expect(what).toHaveText(new RegExp(`^Wofür\\? ${lines.length === 1 ? '1 Zahlung' : `${lines.length} Zahlungen`}$`));
        }
        // plan-horizont: the bar in three parts, their percent add up to 100; aufraeumen-1, B: one line, no legend
        const bar = page.getByTestId('plan-have-bar');
        const pct = await bar.evaluate((e) => ['data-have', 'data-new', 'data-open'].map((k) => Number(e.getAttribute(k))));
        expect(pct.reduce((a, c) => a + c, 0)).toBe(100);
        await expect(page.getByTestId('plan-have-legend')).toHaveCount(0);
        await expect(page.getByTestId('plan-have-split')).toHaveAttribute('data-pct', [pct[0], ...pct.slice(1).filter((p) => p > 0)].join(' '));
        expect(norm(await page.getByTestId('plan-have-split').textContent())).toMatch(new RegExp(`^${pct[0]} % da( · \\d+ % \\S+){0,2}$`));
        const next = page.getByTestId('plan-have-next-toggle');
        await tap(next);
        await expect(next).toHaveAttribute('aria-expanded', 'true');
        const row = page.locator(`[data-testid=plan-next-row][data-name="${PAYMENT}"]`);
        await expect(row).toHaveCount(1);
        const planned = await data(row);
        expect(planned).toBe(50400);
        // … and by keyboard (Enter opens, Space closes)
        const how = page.getByTestId('plan-how-toggle');
        await how.focus();
        await page.keyboard.press('Enter');
        await expect(how).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByTestId('plan-mode-even')).toBeVisible();
        await expect(page.getByTestId('plan-recommended-even')).toHaveText('empfohlen');
        await expect(page.getByTestId('plan-payments-open')).toHaveText('Einzelne Zahlungen anpassen ›');
        await shot(page, `${tag}-auf`, page.getByTestId('bottom-sheet'));
        // plan-horizont: „Gleichmäßig“ – „Wofür?“ lists every payment of the rate with its share, Σ = ①
        await tap(page.getByTestId('plan-mode-even'));
        await expect(page.getByTestId('plan-mode-even')).toHaveAttribute('aria-checked', 'true');
        const evenSet = await data(page.getByTestId('plan-set-amount'));
        const whatEven = page.getByTestId('plan-set-what-toggle');
        if ((await whatEven.getAttribute('aria-expanded')) !== 'true') await tap(whatEven);
        const shares = await page.getByTestId('plan-set-row').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-cents'))));
        expect(shares.length).toBeGreaterThan(1);
        expect(shares.every((c) => c > 0)).toBe(true);
        expect(shares.reduce((a, c) => a + c, 0)).toBe(evenSet);
        await expect(page.getByTestId('plan-set-sum')).toContainText('Gleichmäßig pro Monat');
        await page.getByTestId('plan-card-set').evaluate((e) => e.scrollIntoView({ block: 'start' }));
        await settled(page);
        await page.getByTestId('bottom-sheet').screenshot({ path: `${DIR}/${tag}-gleichmaessig.jpg`, type: 'jpeg', quality: 78 });
        await tap(page.getByTestId('plan-mode-due'));
        await expect(page.getByTestId('plan-mode-due')).toHaveAttribute('aria-checked', 'true');
        await expect.poll(() => values(page)).toEqual(before);
        await how.focus();
        await page.keyboard.press(' ');
        await expect(how).toHaveAttribute('aria-expanded', 'false');
        await closeSheet(page, 'plan-sheet');

        // the month tab: Hotel Lissabon paid with € 524 (planned € 504)
        await tap(page.getByRole('button', { name: `${PAYMENT} – Details` }));
        const details = page.getByRole('dialog', { name: PAYMENT });
        await expect(details).toBeVisible();
        // the sheet at rest first; then the amount must have arrived (its delta shows) before it is saved
        await animationsDone(page, 'bottom-sheet');
        const actual = details.getByLabel('Tatsächlich abgebucht');
        await expect(async () => {
          await actual.fill('524');
          await expect(details).toContainText(/\+€\s?20(,00)?\s+gegenüber Plan/, { timeout: 1000 });
        }).toPass({ intervals: [200, 500], timeout: 10000 });
        await tap(details.getByRole('button', { name: 'Als bezahlt speichern' }));
        await expect(details).toBeHidden();

        // „Dein Plan“ at once: ✓ with the actual amount, „+ € 20,00 teurer“, ② changes
        await openPlan(page, tap);
        await tap(page.getByTestId('plan-have-next-toggle'));
        const paid = page.locator(`[data-testid=plan-paid-row][data-name="${PAYMENT}"]`);
        await expect(paid).toHaveCount(1);
        expect(await data(paid)).toBe(52400);
        // plan-mehrkosten-hinweis: the € 20 raise ① of the running period (paid from the Oktober-Gehalt), not the pot
        await expect(paid.getByTestId('plan-paid-extra')).toHaveAttribute('data-where', 'salary');
        expect(norm(await paid.getByTestId('plan-paid-extra').textContent())).toBe('+ € 20,00 teurer · aus dem Oktober-Gehalt');
        await expect(page.locator(`[data-testid=plan-next-row][data-name="${PAYMENT}"]`)).toHaveCount(0);
        // aufraeumen-1, C: no „Seit …“ line
        await expect(page.getByTestId('plan-have-since')).toHaveCount(0);
        // plan-horizont: open payments of the running month always count in „nötig“ – ticked, Hotel Lissabon leaves it
        const after = await values(page);
        expect(after.needed).toBe(before.needed - planned);
        // ③ is the month card's Überschuss, whatever the tick did to it
        await closeSheet(page, 'plan-sheet');
        const surplusAfter = await centsOf(card.getByTestId('dein-monat-free-value'));
        await openPlan(page, tap);
        expect((await values(page)).left).toBe(surplusAfter);
        await tap(page.getByTestId('plan-have-next-toggle'));
        await shot(page, `${tag}-abgehakt`, page.getByTestId('plan-card-have'));
        await closeSheet(page, 'plan-sheet');

        // the tick taken back: exactly the values from before
        await tap(page.getByRole('button', { name: `${PAYMENT} – Details` }));
        await expect(details).toBeVisible();
        await animationsDone(page, 'bottom-sheet');
        await tap(details.getByRole('button', { name: 'Haken entfernen' }));
        await expect(details).toBeHidden();
        await openPlan(page, tap);
        expect(await values(page)).toEqual(before);
        await expect(page.getByTestId('plan-have-since')).toHaveCount(0);
      });
    });
  }
}
