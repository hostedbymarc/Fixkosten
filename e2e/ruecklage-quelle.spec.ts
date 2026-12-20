import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, bookRows, expect, row, settled, test } from './fixtures';
import { importQuelle } from './quelle';

// rücklage-quelle-und-ring (the December case, invented: tests/fixtures/quelle.ts, „Im Monat zahlen“, today 4.12.2026):
// - „Bezahlt aus“: Baurechtszins (€ 262, Rücklage) → Direkt: list „Direkt geplant · abweichend“, Hero ② +262,
//   Überschuss −262, Plan ② nötig −262; ticked: „✓ direkt bezahlt · abweichend“; back to Rücklage: start values
// - „Dezember-Überschuss verteilen“ → Rücklage 1.255,19 (vorbelegt) → Plan ① 0,00 → Rückgängig: start values
// - Jänner: GEPLANT with Vermögensaufbau, no progress arc; Ansicht A 0 % / 0 VON n
// - a segment by tap and by keyboard: middle, dimming, legend row open; back by the middle / Escape
// - „Nächster großer Monat“ Februar € 1.946,00: „✓ Kommt mit dem Jänner-Gehalt“, not red
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots (vorher/nachher)
// to docs/screenshots/ruecklage-quelle-und-ring/.

const DIR = 'docs/screenshots/ruecklage-quelle-und-ring';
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
const data = async (l: Locator) => Number(await l.getAttribute('data-cents'));
/** the pot covers everything up to the horizon: „Bis {Monat} alles da“ shows no amount (Board 20) */
const ALL = -1;
type Tap = (l: Locator) => Promise<void>;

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

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Rücklage-Quelle und Ring · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Bezahlt aus → Direkt; Rücklage +€ vorziehen; Jänner geplant; Segment per Tap und Tastatur; Februar nicht rot', async ({ page }) => {
        await importQuelle(page, 'due');
        const card = page.getByTestId('dein-monat');
        const donut = card.getByTestId('hero-donut');

        // the month card: ② Direkt (legend), Überschuss; the plan: ② nötig, ① of the next salary
        const legend = async () => {
          if ((await card.getByTestId('dein-monat-split').getAttribute('data-open')) === null) await tap(card.getByTestId('dein-monat-split-toggle'));
          await expect(card.getByTestId('dein-monat-split')).toHaveAttribute('data-open', 'true');
          return { direct: await centsOf(card.getByTestId('dein-monat-direct-value')), left: await centsOf(card.getByTestId('dein-monat-free-value')) };
        };
        const planValues = async () => {
          await tap(page.getByTestId('next-salary'));
          await sheetOpen(page, 'plan-sheet');
          const set = page.getByTestId('plan-set-amount');
          // aufraeumen-3 (Board 20): when the pot covers everything only „alles da“, no legend, no amount – ALL then
          await expect(page.locator('[data-testid=plan-legend], [data-testid=plan-have-state][data-state=all]').first()).toBeVisible();
          const all = (await page.locator('[data-testid=plan-have-state][data-state=all]').count()) > 0;
          const v = {
            set: (await set.count()) ? await data(set) : 0,
            have: all ? ALL : await data(page.locator('[data-testid=plan-legend-row][data-key=have]')),
            needed: all ? ALL : Number(await page.getByTestId('plan-legend').getAttribute('data-needed')),
          };
          await closeSheet(page, 'plan-sheet');
          return v;
        };
        const start = { ...(await legend()), ...(await planValues()) };
        // aufraeumen-1 F: ① Dezember = bestätigte 859,81 (Ist) → Übrig 3.508,70
        expect(start.left).toBe(350870);
        expect(start.needed).toBe(225700);

        // ── Punkt 6: „Nächster großer Monat“ Februar € 1.946,00 – with the planned salaries, not red
        const big = page.getByTestId('big-month');
        await expect(big).toHaveAttribute('data-period', '2027-02');
        await expect(big.getByTestId('big-month-head')).toContainText(/Februar\s*€\s1\.946/);
        await expect(big).not.toHaveAttribute('data-level', 'short');
        await expect(big).toHaveAttribute('data-cover', 'comes');
        await expect(big.getByTestId('big-month-status')).toHaveText('Kommt mit dem Jänner-Gehalt');

        // ── Punkt 4/5: the ring of December: bills + Vermögensaufbau; a segment by tap
        await expect(donut.getByTestId('hero-donut-basis')).toHaveCount(0);
        await shot(page, `${tag}-hero-dezember`, card);
        const hits = donut.getByTestId('hero-donut-hit');
        const first = hits.first();
        const key = (await first.getAttribute('data-segment'))!;
        await expect(first).toHaveAttribute('aria-label', /^.+, [\d.]+(,\d{2})? Euro, [\d,]+ Prozent\. Tippen zeigt Positionen\.$/);
        const box = (await first.boundingBox())!;
        expect(Math.max(box.width, box.height)).toBeGreaterThanOrEqual(44);
        await shot(page, `${tag}-segment-vorher`, card);
        await first.dispatchEvent('click');
        await expect(donut.getByTestId('hero-donut-view-segment')).toBeVisible();
        await expect(donut.getByTestId('hero-donut-chosen-share')).toHaveText(/ % vom Gehalt$/);
        await expect(donut.getByTestId('hero-donut-edge')).toHaveCount(1);
        await expect(card.getByTestId('dein-monat-split')).toHaveAttribute('data-open', 'true');
        await expect(card.locator(`li[data-key="${key}"]`)).toHaveAttribute('data-focused', 'true');
        await shot(page, `${tag}-segment`, card);
        // back: the same segment again
        await first.dispatchEvent('click');
        await expect(donut.getByTestId('hero-donut-view-segment')).toHaveCount(0);
        // by keyboard: Enter selects, Escape goes back
        await first.focus();
        await page.keyboard.press('Enter');
        await expect(donut.getByTestId('hero-donut-view-segment')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(donut.getByTestId('hero-donut-view-segment')).toHaveCount(0);
        await first.focus();
        await page.keyboard.press(' ');
        await expect(donut.getByTestId('hero-donut-view-segment')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(donut.getByTestId('hero-donut-view-segment')).toHaveCount(0);

        // ── Punkt 1: „Bezahlt aus“ – Baurechtszins (Rücklage) → Direkt, still open
        const baurecht = row(page, 'h-baurecht');
        await tap(baurecht.getByTestId('position-amount-edit'));
        await sheetOpen(page, 'amount-sheet');
        const field = page.getByTestId('paid-from');
        await expect(field).toHaveAttribute('data-standard', 'reserve');
        await expect(field.getByRole('radiogroup')).toBeVisible();
        await expect(page.getByTestId('paid-from-reserve')).toHaveAttribute('aria-checked', 'true');
        for (const id of ['paid-from-reserve', 'paid-from-direct']) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        // aufraeumen-1, G: no note; the effect line only once the choice differs
        await expect(page.getByTestId('paid-from-note')).toHaveCount(0);
        await expect(page.getByTestId('paid-from-effect')).toHaveCount(0);
        await shot(page, `${tag}-bearbeiten-vorher`, page.getByTestId('bottom-sheet'));
        await tap(page.getByTestId('paid-from-direct'));
        await expect(page.getByTestId('paid-from-direct')).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByTestId('paid-from-effect')).toHaveText(/^Dezember übrig €\s3\.508,70 → €\s3\.246,70$/);
        await shot(page, `${tag}-bearbeiten`, page.getByTestId('bottom-sheet'));
        await tap(page.getByTestId('amount-save'));
        await expect(page.getByTestId('amount-sheet')).toHaveCount(0);
        await expect(baurecht.locator('[data-testid=position-note][data-paid-from-off]')).toContainText('direkt geplant, abweichend');
        const direct = { ...(await legend()), ...(await planValues()) };
        expect(direct.direct - start.direct).toBe(26200);
        expect(direct.left).toBe(start.left - 26200);
        expect(direct.needed).toBe(start.needed - 26200);
        expect(direct.have).toBe(start.have);
        // ticked: „✓ direkt bezahlt · abweichend“ – still one tap
        await tap(baurecht.getByTestId('toggle-paid'));
        await expect(baurecht.locator('[data-testid=position-note][data-paid-from-off]')).toContainText('✓ direkt bezahlt, abweichend');
        await tap(baurecht.getByTestId('toggle-paid'));
        await expect(baurecht.locator('[data-testid=position-note][data-paid-from-off]')).toContainText('direkt geplant, abweichend');
        // back to the standard: no line, the start values
        await tap(baurecht.getByTestId('position-amount-edit'));
        await sheetOpen(page, 'amount-sheet');
        await tap(page.getByTestId('paid-from-reserve'));
        await tap(page.getByTestId('amount-save'));
        await expect(page.getByTestId('amount-sheet')).toHaveCount(0);
        await expect(baurecht.locator('[data-testid=position-note][data-paid-from-off]')).toHaveCount(0);
        expect({ ...(await legend()), ...(await planValues()) }).toEqual(start);

        // ── Punkt 2: „Überschuss verteilen“ → „Rücklage +€ 1.255,19“ → Plan ① 0,00 → Rückgängig
        await tap(card.getByTestId('dein-monat-chip'));
        await sheetOpen(page, 'verteilen-sheet');
        // verteilen-sheet, R: the row „Rücklage“ (no goal: no row „Polster“), nothing ticked
        await expect(page.getByTestId('verteilen-reserve')).toHaveAttribute('data-cents', '125519');
        await expect(page.getByTestId('verteilen-reserve-tick')).toHaveAttribute('aria-checked', 'false');
        await expect(page.getByTestId('verteilen-cushion')).toHaveCount(0);
        await expect(page.getByTestId('verteilen-reserve-input')).toHaveValue('1.255,19');
        await shot(page, `${tag}-ueberschuss-vorher`, page.getByTestId('bottom-sheet'));
        await bookRows(page, ['reserve'], tap);
        await expect(page.getByTestId('verteilen-reserve-amount')).toHaveText(/^€\s1\.255,19$/);
        await shot(page, `${tag}-ueberschuss`, page.getByTestId('bottom-sheet'));
        await closeSheet(page, 'verteilen-sheet');
        const pulled = { ...(await legend()), ...(await planValues()) };
        expect(pulled.set).toBe(0);
        expect(pulled.left).toBe(225351);
        expect(pulled.have).toBe(ALL); // € 2.257: covers everything
        await tap(card.getByTestId('dein-monat-chip'));
        await sheetOpen(page, 'verteilen-sheet');
        await tap(page.getByTestId('verteilen-reserve-undo'));
        await expect(page.getByTestId('verteilen-reserve')).not.toHaveAttribute('data-booked', '');
        await closeSheet(page, 'verteilen-sheet');
        expect({ ...(await legend()), ...(await planValues()) }).toEqual(start);

        // ── Punkt 4: Jänner – GEPLANT with Vermögensaufbau, no arc; A: 0 % · 0 VON n
        await tap(page.getByRole('button', { name: 'Nächster Monat' }));
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jänner 2027');
        const jan = page.getByTestId('dein-monat').getByTestId('hero-donut');
        await expect(jan.getByTestId('hero-donut-progress')).toHaveCount(0);
        const shownB = async () => (await jan.getByTestId('hero-donut-view-amounts').evaluate((el) => getComputedStyle(el).opacity)) === '1';
        await settled(page);
        if (!(await shownB())) await tap(jan.getByTestId('hero-donut-toggle'));
        await expect.poll(shownB).toBe(true);
        await expect(jan.getByTestId('hero-donut-paid-label')).toHaveText(/geplant/i);
        // aufraeumen-3 R1: one line „davon € X Vermögensaufbau“
        await expect(jan.getByTestId('hero-donut-wealth')).toHaveText(/^davon €\s[\d.]+(,\d{2})? Vermögensaufbau$/);
        // the milestone toast (pull undone) gone first: it would cover the legend
        await expect(page.locator('[role="status"][aria-live="polite"] > div')).toHaveCount(0, { timeout: 15000 });
        await shot(page, `${tag}-hero-jaenner`, page.getByTestId('dein-monat'));
        await tap(jan.getByTestId('hero-donut-toggle'));
        await expect(jan.getByTestId('hero-donut-view-percent')).toHaveCSS('opacity', '1');
        await expect(jan.getByTestId('hero-donut-percent')).toHaveText(/^0\s*%$/);
        await expect(jan.getByTestId('hero-donut-sub')).toHaveText(/^0 von \d+/i);
      });
    });
  }
}
