import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { janDataset, janSettings, J_START, J_TODAY } from '../tests/fixtures/marc-jan-2027';
import { animationsDone, appSettled, expect, settled, sheetSettled, test } from './fixtures';

// haken-gruen-plan-klar: Marcs Jänner 2027, nachgebaut (tests/fixtures/marc-jan-2027.ts). Haken im Grün des Balkens,
// Plan „Gleichmäßig“ (Legende, Satz, 12 Säulen, „mit … geplant“), Statuszeile im vergangenen Monat. Screenshots hell
// und dunkel für die drei Projekte nach docs/screenshots/haken-gruen-plan-klar/. HAKEN=vorher: nur die Screenshots.

const DIR = 'docs/screenshots/haken-gruen-plan-klar';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.HAKEN === 'vorher';
const TICKED = ['j-haushalt', 'j-kredit', 'j-etf'];

function backup(): BackupFile {
  const ds = janDataset();
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-27T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: J_START, fixkostenkonto: storedKonto(janSettings({ milestonesShown: ['firstPod'] })) },
  };
}

const plain = (s: string | null) => (s ?? '').replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const tap = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  await page.clock.setFixedTime(new Date(J_TODAY));
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2027-01', { timeout: 20_000 });
  await appSettled(page);
}

/** the text does not leave its box, the box not the window */
async function nothingCut(l: Locator) {
  const box = await l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { over: el.scrollWidth - el.clientWidth, left: r.left, right: r.right, win: window.innerWidth };
  });
  expect(box.over).toBeLessThanOrEqual(1);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(box.win + 0.5);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`haken-gruen-plan-klar · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(120_000);
    const file = (screen: string) => `${DIR}/${test.info().project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}-${BEFORE ? 'vorher' : 'nachher'}.jpg`;

    test('Haken im Grün des Balkens, Statuszeile im vergangenen Monat', async ({ page }) => {
      await start(page);
      for (const id of TICKED) {
        const box = page.locator(`[data-testid="position-row"][data-position="${id}"]`).getByTestId('toggle-paid');
        await box.scrollIntoViewIfNeeded();
        await tap(box);
        await expect(box).toHaveAttribute('aria-pressed', 'true');
      }
      const first = page.locator('[data-testid="position-row"][data-position="j-kredit"]');
      await first.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await settled(page);
      await page.screenshot({ path: file('haken'), type: 'jpeg', quality: 80 });
      if (!BEFORE) {
        const colours = await page.evaluate(() => {
          const pea = document.querySelector<HTMLElement>('[data-testid="position-row"][data-position="j-kredit"] .pea[data-state="checked"]')!;
          const bar = document.querySelector<HTMLElement>('[data-testid="dein-monat-progress"] > div')!;
          const s = getComputedStyle(pea);
          return { pea: s.backgroundColor, bar: getComputedStyle(bar).backgroundColor, gradient: s.backgroundImage.startsWith('radial-gradient'), shadows: s.boxShadow.split('px').length > 12, size: pea.offsetWidth };
        });
        expect(colours.pea).toBe(colours.bar);
        expect(colours).toMatchObject({ gradient: true, shadows: true, size: 28 });
      }
      // the month before: everything paid, the Rücklage confirmed
      await page.evaluate(() => window.scrollTo(0, 0));
      await tap(page.getByRole('button', { name: 'Vorheriger Monat' }).first());
      await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', '2026-12');
      await settled(page);
      await page.screenshot({ path: file('dezember'), type: 'jpeg', quality: 80 });
      if (!BEFORE) {
        await expect(page.getByTestId('dein-monat-status-text')).toHaveText('Alle 8 bezahlt, Rücklage zur Seite gelegt');
        await nothingCut(page.getByTestId('dein-monat-status'));
      }
    });

    test('Plan ganz: Legende = Betrag, Satz, 12 Säulen, März mit € 4.000 geplant', async ({ page }) => {
      await start(page);
      if (!BEFORE) await expect(page.getByTestId('big-month-year').locator('rect')).toHaveCount(12);
      await tap(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await animationsDone(page, 'bottom-sheet');
      await sheetSettled(page);
      if (!BEFORE) {
        expect(plain(await page.getByTestId('plan-set-amount').textContent())).toBe('€ 187,99');
        await expect(page.getByTestId('plan-set-state')).toHaveText('Jeden Monat gleich viel, ein Zwölftel der nächsten 12 Monate.');
        expect((await page.getByTestId('plan-legend-row').allTextContents()).map(plain)).toEqual(['Schon da € 739,81', 'Vom Dezember-Gehalt € 187,99']);
        const bar = page.getByTestId('plan-have-bar');
        expect([await bar.getAttribute('data-have'), await bar.getAttribute('data-new'), await bar.getAttribute('data-open')]).toEqual(['80', '20', '0']);
        expect(await page.getByTestId('plan-year-bar').evaluateAll((els) => els.map((e) => [e.getAttribute('data-period'), Number(e.getAttribute('data-cents'))]))).toEqual([
          ['2027-02', 71600], ['2027-03', 0], ['2027-04', 4900], ['2027-05', 0], ['2027-06', 26200], ['2027-07', 4900],
          ['2027-08', 0], ['2027-09', 0], ['2027-10', 78180], ['2027-11', 0], ['2027-12', 34900], ['2028-01', 4900],
        ]);
        expect(plain(await page.getByTestId('plan-year-total').textContent())).toBe('€ 2.255,80');
        const rows = page.getByTestId('plan-left-row');
        expect((await rows.allTextContents()).map(plain)).toEqual([
          expect.stringMatching(/^\+ ?€ 41,01 ?Jänner$/),
          expect.stringMatching(/^\+ ?€ 1\.601,34 ?Februar$/),
          expect.stringMatching(/^− ?€ 1\.398,66 ?März ?mit € 4\.000 geplant$/),
        ]);
        for (const r of await rows.all()) await nothingCut(r);
        // the columns stand on one line although only one month has the extra row
        const tops = await rows.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(new Set(tops).size).toBe(1);
      }
      const size = page.viewportSize()!;
      const need = await page.getByTestId('bottom-sheet').last().evaluate((el) => {
        const scroller = el.querySelector<HTMLElement>('.overflow-y-auto')!;
        return Math.ceil(el.getBoundingClientRect().height + scroller.scrollHeight - scroller.clientHeight + 80);
      });
      if (need > size.height) await page.setViewportSize({ width: size.width, height: Math.min(need, 4000) });
      await settled(page);
      await page.screenshot({ path: file('plan'), type: 'jpeg', quality: 80 });
    });
  });
}
