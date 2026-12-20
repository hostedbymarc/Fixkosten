import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, expect, setUpKonto, settled, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// hero-donut (data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active):
// - October, November, December: the card shows the ring (segments, the middle with the bills)
// - „So teilt sich dein Gehalt“ folded by default; open/closed kept over a restart (reload)
// - the legend adds up to the salary (to the cent), one line per segment, in the ring's order
// - the chip „€ Y in den Polster ›“ opens „Dein Polster“ at „{Monat}-Überschuss“; „€ Y eingezahlt“ books as before
// - every bill paid: „100 %“, „alles bezahlt“, the confetti in its strip, never over a text
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/hero-donut/.

const DIR = 'docs/screenshots/hero-donut';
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

/** where the peas rest: outside every text box of the card */
async function peasClearOfText(card: Locator) {
  const o = await card.evaluate((hero) => {
    const texts: DOMRect[] = [];
    const labels: string[] = [];
    const walk = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.textContent?.trim()) continue;
      const el = walk.currentNode.parentElement;
      // not on screen: for assistive technology only, or folded away („So teilt sich dein Gehalt“ closed: inert, clipped)
      if (el?.closest('.sr-only, [inert]')) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const r of range.getClientRects())
        if (r.width > 0 && r.height > 0) {
          texts.push(r);
          labels.push(walk.currentNode.textContent!.trim().slice(0, 24));
        }
    }
    const peas = [...hero.querySelectorAll('.confetti-pea')].map((p) => p.getBoundingClientRect());
    let n = 0;
    const hit = new Set<string>();
    for (const p of peas)
      for (const [i, t] of texts.entries())
        if (p.left < t.right && p.right > t.left && p.top < t.bottom && p.bottom > t.top) {
          n++;
          hit.add(`${labels[i]}@${Math.round(t.top)}`);
        }
    const strip = hero.querySelector('[data-testid=hero-confetti]')!.getBoundingClientRect();
    return { n, peas: peas.length, texts: texts.length, hit: [...hit], strip: [Math.round(strip.top), Math.round(strip.bottom)], card: Math.round(hero.getBoundingClientRect().bottom) };
  });
  expect(o.peas).toBeGreaterThan(0);
  expect(o.texts).toBeGreaterThan(3);
  expect(o.n, `peas over text ${JSON.stringify(o)}`).toBe(0);
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Hero-Donut · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Donut in Oktober/November/Dezember; Aufteilung zu, gemerkt über Neustart; Legende = Netto; Chip → Polster → „€ Y eingezahlt“; 100 % mit Konfetti', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');
        const donut = card.getByTestId('hero-donut');

        // Polster-Ziel € 20.000, Stand € 14.000
        await tap(page.getByTestId('polster-card-open'));
        await sheetOpen(page, 'polster-sheet');
        await enter(page.getByTestId('polster-goal-input'), '20000');
        await expect(page.getByTestId('polster-goal')).toHaveText('Ziel € 20.000');
        await enter(page.getByTestId('polster-balance-input'), '14000');
        await expect(page.getByTestId('polster-balance')).toHaveText('€ 14.000');
        await closeSheet(page, 'polster-sheet');

        // November: the ring, the middle „x %“ and „x VON y / BEZAHLT“
        await expect(donut).toBeVisible();
        const svg = donut.getByTestId('hero-donut-svg');
        await expect(svg).toHaveAttribute('role', 'img');
        await expect(svg).toHaveAttribute('aria-label', /^So teilt sich dein Gehalt: /);
        expect(await donut.getByTestId('hero-donut-segment').count()).toBeGreaterThan(1);
        const box = (await svg.boundingBox())!;
        // hero-ring-betraege: min(310 px, the card's inner width), square
        const inner = await card.evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
        expect(Math.abs(box.width - Math.min(310, inner))).toBeLessThanOrEqual(1);
        expect(Math.abs(box.height - box.width)).toBeLessThanOrEqual(1);
        await expect(donut.getByTestId('hero-donut-percent')).toHaveText(/^\d{1,2}\s?%$/);
        await expect(donut.getByTestId('hero-donut-sub')).toHaveText(/^\d+ von \d+bezahlt$/i);
        // the Überschuss at the bottom, not as the big number any more
        await expect(card.getByTestId('dein-monat-free')).toContainText('Überschuss');
        await shot(page, `${tag}-november-zu`, card);

        // folded by default
        const toggle = card.getByTestId('dein-monat-split-toggle');
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(card.getByTestId('dein-monat-split-sum')).toBeHidden();
        await tap(toggle);
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const rows = card.locator('#dein-monat-split li[data-key]');
        await expect(rows.first()).toBeVisible();
        // the legend in the ring's order, adding up to the salary to the cent
        const keys = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
        const arcs = (await donut.getAttribute('data-segments'))!.split(' ');
        expect(keys.filter((k) => k !== 'fehlbetrag')).toEqual(arcs.filter((k) => k !== 'fehlbetrag'));
        const values = await rows.evaluateAll((els) => els.map((e) => e.querySelector('[data-testid$="-value"]')!.textContent!));
        const net = await centsOf(card.getByTestId('dein-monat-split-sum-value'));
        expect(values.map(cents).reduce((a, v) => a + v, 0)).toBe(net);
        expect(net).toBe(await centsOf(card.getByTestId('dein-monat-salary-value')));
        await shot(page, `${tag}-november-auf`, card);

        // kept over a restart: open stays open, closed stays closed
        await page.reload();
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15_000 });
        await appSettled(page);
        await expect(card.getByTestId('dein-monat-split-toggle')).toHaveAttribute('aria-expanded', 'true');
        await tap(card.getByTestId('dein-monat-split-toggle'));
        await expect(card.getByTestId('dein-monat-split-toggle')).toHaveAttribute('aria-expanded', 'false');
        await page.reload();
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15_000 });
        await appSettled(page);
        await expect(card.getByTestId('dein-monat-split-toggle')).toHaveAttribute('aria-expanded', 'false');

        // October and December: the same ring
        for (const [button, monat] of [
          ['Vorheriger Monat', 'Oktober 2026'],
          ['Nächster Monat', 'November 2026'],
          ['Nächster Monat', 'Dezember 2026'],
          ['Vorheriger Monat', 'November 2026'],
        ] as const) {
          await tap(page.getByRole('button', { name: button }));
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(monat);
          await expect(page.getByTestId('dein-monat').getByTestId('hero-donut')).toBeVisible();
          if (monat === 'Dezember 2026') await shot(page, `${tag}-dezember`, page.getByTestId('dein-monat'));
        }

        // chip-verteilt / verteilen-sheet: the chip „Verteilen ›“ (no amount, the Überschuss stands left of it) →
        // „November-Überschuss“, nothing ticked; Polster € Y (and Investiert, if > 0) ticked and booked → the chip „✓ Verteilt ›“
        const chip = card.getByTestId('dein-monat-chip');
        await expect(chip).toHaveAttribute('data-kind', 'split');
        await expect(chip).toHaveText('Verteilen');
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

        // every bill paid: „100 %“, „alles bezahlt“; redesign-1-grundlook: no resting pea row any more
        await tickAll(page, tap);
        await expect(donut.getByTestId('hero-donut-percent')).toHaveText(/^100\s?%$/);
        await expect(donut.getByTestId('hero-donut-sub')).toHaveText(/^alles bezahlt$/i);
        await expect(card.getByTestId('hero-confetti')).toHaveCount(0);
        // the fall is over (its Web Animations finished): the peas where they rest
        await expect
          .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.id === 'confetti-fall' && a.playState === 'running').length), { timeout: 15_000 })
          .toBe(0);
        await peasClearOfText(card);
        await expect(page.getByTestId('feier-overlay')).toHaveCount(0, { timeout: 5000 });
        await shot(page, `${tag}-alles-bezahlt`, card);
      });
    });
  }
}
