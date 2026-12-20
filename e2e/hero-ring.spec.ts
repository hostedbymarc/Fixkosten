import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, expect, setUpKonto, settled, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// hero-ring-betraege (data like yours, rebuilt; „Neuer Monat beginnt am“ 25, today 10 November → November active).
// November gets a paid one-off of € 12.345,67 (and no other ticks): view B shows the longest amount of the task, and
// the month has a gap (Fehlbetrag).
// - the ring: min(310 px, the card's inner width)
// - a tap (or Enter / Space) switches the middle: A „x %“ ↔ B „€ … BEZAHLT / € … NOCH OFFEN“; kept over a restart
// - every text of the middle lies inside the inner ring (A and B)
// - the gap: coral with a hatching, clearly not the Spielgeld's amber (pixels); the legend's square hatched, „−“
// - every bill paid: „ALLES BEZAHLT“ instead of „NOCH OFFEN“
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/hero-ring/.

const DIR = 'docs/screenshots/hero-ring';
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

/** every text of the shown middle (and the line of view B) inside the inner ring's inner edge (r 61 of 236) */
async function middleInsideRing(donut: Locator, view: 'percent' | 'amounts') {
  const o = await donut.evaluate((el, which) => {
    const svg = el.querySelector('[data-testid=hero-donut-svg]')!.getBoundingClientRect();
    const cx = svg.left + svg.width / 2;
    const cy = svg.top + svg.height / 2;
    const r = (61 * svg.width) / 236;
    const layer = el.querySelector(`[data-testid=hero-donut-view-${which}]`)!;
    const boxes: { l: string; x: number; y: number; d: number }[] = [];
    const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const b of range.getClientRects())
        for (const x of [b.left, b.right]) for (const y of [b.top, b.bottom]) boxes.push({ l: walk.currentNode.textContent!.trim(), x, y, d: Math.hypot(x - cx, y - cy) });
    }
    const rule = layer.querySelector('[data-rule]')?.getBoundingClientRect();
    if (rule) for (const x of [rule.left, rule.right]) for (const y of [rule.top, rule.bottom]) boxes.push({ l: 'rule', x, y, d: Math.hypot(x - cx, y - cy) });
    const worst = boxes.reduce((a, b) => (b.d > a.d ? b : a), boxes[0]!);
    return { r, n: boxes.length, worst, size: layer.querySelector('[data-size]')?.getAttribute('data-size') ?? null };
  }, view);
  expect(o.n).toBeGreaterThan(4);
  expect(o.worst.d, `middle (${view}) touches the inner ring: ${JSON.stringify(o)}`).toBeLessThan(o.r);
  return o;
}

/** RGBA of the svg's pixels along the gap's arc (r 86 of 236), from a screenshot decoded in the page */
async function gapPixels(page: Page, donut: Locator) {
  const svg = donut.getByTestId('hero-donut-svg');
  const png = await svg.screenshot({ animations: 'disabled' });
  const gap = donut.locator('[data-key=fehlbetrag]');
  const arcs = await donut.locator('[data-testid=hero-donut-segment]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-key'), Number(e.getAttribute('data-part'))] as const));
  let start = 0;
  for (const [key, part] of arcs) {
    if (key === 'fehlbetrag') break;
    start += part;
  }
  const part = Number(await gap.getAttribute('data-part'));
  return page.evaluate(
    async ({ b64, start, part }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const out: number[][] = [];
      const k = img.naturalWidth / 236;
      // the middle half of the gap's arc, 24 points
      for (let i = 0; i < 24; i++) {
        const f = start + part * (0.25 + (0.5 * i) / 23);
        const a = f * 2 * Math.PI - Math.PI / 2;
        const x = Math.round((118 + 86 * Math.cos(a)) * k);
        const y = Math.round((118 + 86 * Math.sin(a)) * k);
        out.push(Array.from(ctx.getImageData(x, y, 1, 1).data));
      }
      return out;
    },
    { b64: png.toString('base64'), start, part },
  );
}

const token = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().split(/[\s,]+/).map(Number), name);

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Hero-Ring · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Ring min(310, Karte); Tippen/Enter/Leertaste A ↔ B; Beträge; gemerkt; Mitte im inneren Ring; Fehlbetrag Koralle mit Schraffur; alles bezahlt', async ({ page }) => {
        await importLive(page, NOV_TODAY, (b) => {
          b.settings = { ...(b.settings ?? {}), monthStartDay: 25 };
          // November: no ticks, but one paid one-off of € 12.345,67 – the longest amount of the task, and a gap
          b.data.payments = b.data.payments.filter((p) => p.period !== '2026-11');
          b.data.oneOffs = [...b.data.oneOffs, { id: 'ring-test', period: '2026-11', amount: BIG, label: 'Testrechnung', paidAt: '2026-11-02T09:00:00.000Z' }];
        });
        await page.getByTestId('konto-invite-enable').click();
        await setUpKonto(page, '0');
        const card = page.getByTestId('dein-monat');
        const donut = card.getByTestId('hero-donut');
        const toggle = donut.getByTestId('hero-donut-toggle');
        await expect(donut).toBeVisible();

        // the ring: min(310 px, the card's inner width), centred
        const inner = await card.evaluate((el) => {
          const s = getComputedStyle(el);
          return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        });
        const svgBox = (await donut.getByTestId('hero-donut-svg').boundingBox())!;
        expect(Math.abs(svgBox.width - Math.min(310, inner))).toBeLessThanOrEqual(1);
        expect(Math.abs(svgBox.height - svgBox.width)).toBeLessThanOrEqual(1);
        const cardBox = (await card.boundingBox())!;
        expect(Math.abs(svgBox.x + svgBox.width / 2 - (cardBox.x + cardBox.width / 2))).toBeLessThanOrEqual(2);
        // a 44 px target at least
        const tb = (await toggle.boundingBox())!;
        expect(Math.min(tb.width, tb.height)).toBeGreaterThanOrEqual(44);

        // view A (default): „x %“, „x VON n / BEZAHLT“, the first dot active
        await expect(donut).toHaveAttribute('data-view', 'percent');
        await expect(toggle).toHaveAttribute('aria-label', /^\d+ von \d+ Rechnungen bezahlt\. Tippen zeigt die Beträge\.$/);
        await expect(donut.getByTestId('hero-donut-percent')).toHaveText(/^\d{1,2}\s?%$/);
        await expect(donut.locator('[data-testid=hero-donut-dots] > [data-active]')).toHaveCount(1);
        await middleInsideRing(donut, 'percent');
        await shot(page, `${tag}-a-prozent`, card.getByTestId('hero-donut'));

        // a tap → view B: „€ 12.345,67 BEZAHLT“ · „€ … NOCH OFFEN“
        await tap(toggle);
        await expect(donut).toHaveAttribute('data-view', 'amounts');
        await expect(donut.getByTestId('hero-donut-view-amounts')).toHaveCSS('opacity', '1');
        const amounts = donut.getByTestId('hero-donut-amounts');
        await expect(amounts).toHaveAttribute('data-kind', 'open');
        expect(norm(await donut.getByTestId('hero-donut-paid').textContent())).toBe('€ 12.345,67');
        await expect(donut.getByTestId('hero-donut-paid-label')).toHaveText(/^bezahlt$/i);
        await expect(donut.getByTestId('hero-donut-paid-label')).toHaveCSS('text-transform', 'none'); // aufraeumen-3 (R1): no capitals
        const open = norm(await donut.getByTestId('hero-donut-open').textContent());
        expect(open).toMatch(/^€ \d{1,3}(\.\d{3})*(,\d{2})?$/);
        await expect(donut.getByTestId('hero-donut-open-label')).toHaveText(/^noch offen$/i);
        expect(norm(await toggle.getAttribute('aria-label'))).toBe(`€ 12.345,67 bezahlt, ${open} noch offen. Tippen zeigt den Anteil.`);
        // the longest amount: inside the inner ring, maybe a step smaller, never wrapped
        const fit = await middleInsideRing(donut, 'amounts');
        expect(['24', '20', '18']).toContain(fit.size);
        const paidBox = (await donut.getByTestId('hero-donut-paid').boundingBox())!;
        expect(paidBox.height).toBeLessThan(40);
        await expect(donut.locator('[data-testid=hero-donut-dots] > span').nth(1)).toHaveAttribute('data-active', 'true');
        await shot(page, `${tag}-b-betraege`, card.getByTestId('hero-donut'));

        // again → A; Enter and Space switch as well
        await tap(toggle);
        await expect(donut).toHaveAttribute('data-view', 'percent');
        await toggle.focus();
        await page.keyboard.press('Enter');
        await expect(donut).toHaveAttribute('data-view', 'amounts');
        await page.keyboard.press(' ');
        await expect(donut).toHaveAttribute('data-view', 'percent');
        await page.keyboard.press('Enter');
        await expect(donut).toHaveAttribute('data-view', 'amounts');

        // kept over a restart
        await page.reload();
        await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15_000 });
        await appSettled(page);
        await expect(donut).toHaveAttribute('data-view', 'amounts');
        expect(norm(await donut.getByTestId('hero-donut-paid').textContent())).toBe('€ 12.345,67');

        // the gap: coral with a hatching, clearly apart from the Spielgeld's amber
        const gap = donut.locator('[data-testid=hero-donut-segment][data-key=fehlbetrag]');
        await expect(gap).toHaveCount(1);
        await expect(gap).toHaveAttribute('data-pattern', 'hatch');
        await expect(gap).toHaveAttribute('style', /url\("?#gap-/);
        await expect(donut.getByTestId('hero-donut-minus')).toHaveCount(1);
        await animationsDone(page, 'hero-donut');
        const [coral, amber] = [await token(page, '--donut-fehlbetrag'), await token(page, '--donut-spielgeld')];
        const px = await gapPixels(page, donut);
        const dist = (p: number[], c: number[]) => Math.hypot(p[0]! - c[0]!, p[1]! - c[1]!, p[2]! - c[2]!);
        // coral where there is no line; darker where the hatching runs – never the amber of the Spielgeld
        expect(px.filter((p) => dist(p, coral) < 30).length, JSON.stringify(px)).toBeGreaterThan(3);
        expect(px.filter((p) => dist(p, coral) >= 30).length, `no hatching ${JSON.stringify(px)}`).toBeGreaterThan(1);
        expect(px.filter((p) => dist(p, amber) < 25).length, `amber in the gap ${JSON.stringify(px)}`).toBe(0);
        // the legend: the hatched square, the amount with „−“
        await tap(card.getByTestId('dein-monat-split-toggle'));
        const row = card.getByTestId('dein-monat-shortfall-row');
        await expect(row).toBeVisible();
        await expect(row.getByTestId('dein-monat-shortfall-row-swatch')).toHaveAttribute('data-pattern', 'hatch');
        await expect(row.getByTestId('dein-monat-shortfall-row-name')).toHaveText('Fehlbetrag');
        expect(norm(await row.getByTestId('dein-monat-shortfall-row-value').textContent())).toMatch(/^−\s?€/);
        await shot(page, `${tag}-fehlbetrag`, card);
        await tap(card.getByTestId('dein-monat-split-toggle'));

        // every bill paid: „ALLES BEZAHLT“ instead of „NOCH OFFEN“
        await tickAll(page, tap);
        await expect(amounts).toHaveAttribute('data-kind', 'all');
        await expect(donut.getByTestId('hero-donut-all')).toHaveText(/^alles bezahlt$/i);
        await expect(donut.getByTestId('hero-donut-open-label')).toHaveCount(0);
        await middleInsideRing(donut, 'amounts');
      });
    });
  }
}
