import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { marcDataset, marcSettings, M_START } from '../tests/fixtures/marc-dez-2026';
import { appSettled, expect, goTo, openVerteilen, settled, sheetSettled, test } from './fixtures';

// redesign-2-grafiken: Grafiken nach Board 28/29 (Canvas „Erbse – Polster-Ziel Mockups“, Look 20.12.).
// Marcs Dezember 2026, nachgebaut (tests/fixtures/marc-dez-2026.ts). Screenshots hell und dunkel für
// iphone-pro-max, ipad-pro und desktop nach docs/screenshots/redesign-2-grafiken/.

const DIR = 'docs/screenshots/redesign-2-grafiken';
mkdirSync(DIR, { recursive: true });
const TODAY = new Date('2026-12-20T10:00:00+01:00');

function backup(): BackupFile {
  const ds = marcDataset();
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-20T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: M_START, fixkostenkonto: storedKonto(marcSettings()) },
  };
}

const plain = (s: string | null) => (s ?? '').replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const tapper = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 20_000 });
  await appSettled(page);
}

/** the whole sheet: the viewport grows to the sheet's content for one screenshot */
async function shotWholeSheet(page: Page, path: string) {
  const size = page.viewportSize()!;
  const need = await page.getByTestId('bottom-sheet').last().evaluate((el) => {
    const scroller = el.querySelector<HTMLElement>('.overflow-y-auto')!;
    return Math.ceil(el.getBoundingClientRect().height + scroller.scrollHeight - scroller.clientHeight + 80);
  });
  if (need > size.height) await page.setViewportSize({ width: size.width, height: Math.min(need, 4000) });
  await settled(page);
  await page.screenshot({ path, type: 'jpeg', quality: 80 });
  await page.setViewportSize(size);
}

async function closeSheet(page: Page, testId: string) {
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`redesign-2-grafiken · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(180_000);

    test('Bildschirme und Werte', async ({ page }, info) => {
      const file = (screen: string) => `${DIR}/${info.project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}.jpg`;
      const shot = async (screen: string) => {
        await settled(page);
        await page.screenshot({ path: file(screen), type: 'jpeg', quality: 80 });
      };
      await start(page);

      // 1 · Hero: half circle, legend of four, the button
      const hero = page.getByTestId('dein-monat');
      expect(plain(await hero.getByTestId('dein-monat-free-value').textContent())).toBe('€ 3.492,19');
      await expect(hero.getByTestId('hero-half-label')).toHaveText('bleibt nach allem übrig');
      const legend = hero.getByTestId('hero-legend');
      await expect(legend.locator(':scope > li')).toHaveCount(4);
      for (const [id, v] of [['direct', '€ 4.430'], ['unplanned', '€ 1.200'], ['wealth', '€ 815'], ['transfer', '€ 946,81']] as const) {
        expect(plain(await page.getByTestId(`dein-monat-${id}-value`).textContent())).toBe(v);
      }
      await expect(page.getByTestId('dein-monat-chip')).toHaveText('Überschuss verteilen');
      await shot('1-monat-oben');

      // 2 · short cards
      expect(plain(await page.getByTestId('polster-card-balance').textContent())).toBe('€ 19.423');
      await expect(page.getByTestId('polster-card-progress')).toHaveText(/577 bis zum Ziel/);
      const big = page.getByTestId('big-month');
      expect(plain(await big.getByTestId('big-month-head').textContent())).toBe('Jänner€ 889'.replace('€', ' €'));
      await expect(big.getByTestId('big-month-status')).toHaveText('kommt mit dem Dezember-Gehalt');
      await expect(big.getByTestId('big-month-year').locator('rect')).toHaveCount(12);
      await big.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await shot('2-kurzkarten');
      await page.evaluate(() => window.scrollTo(0, 0));

      // 3 · Plan, whole
      await tapper(page.getByTestId('next-salary'));
      await expect(page.getByTestId('plan-sheet')).toBeVisible();
      await sheetSettled(page);
      await expect(page.getByTestId('bottom-sheet')).toHaveAttribute('data-flat', '');
      expect(plain(await page.getByTestId('plan-set-amount').textContent())).toBe('€ 149,19');
      expect(plain(await page.getByTestId('plan-year-total').textContent())).toBe('€ 3.065,80');
      const bars = await page.getByTestId('plan-year-bar').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-cents'))));
      expect(bars).toEqual([88900, 68600, 0, 4900, 0, 26200, 4900, 0, 0, 78180, 0, 34900]);
      await expect(page.getByTestId('plan-year-bar').first()).toHaveAttribute('data-next', 'true');
      const cols = page.getByTestId('plan-left-row');
      expect(await cols.evaluateAll((els) => els.map((e) => [e.getAttribute('data-period'), e.getAttribute('data-cents'), Number(e.getAttribute('data-hue'))]))).toEqual([
        ['2026-12', '349219', 112],
        ['2027-01', '1381', 11],
        ['2027-02', '67733', 74],
      ]);
      await shotWholeSheet(page, file('3-plan'));
      await closeSheet(page, 'plan-sheet');

      // 4 · Polster
      await tapper(page.getByTestId('polster-card-open'));
      await expect(page.getByTestId('polster-sheet')).toBeVisible();
      await sheetSettled(page);
      expect(plain(await page.getByTestId('polster-balance').textContent())).toBe('€ 19.423');
      await expect(page.getByTestId('polster-chart')).toHaveAttribute('data-end', '1942300');
      await expect(page.getByTestId('polster-in')).toHaveText('Einzahlen');
      await expect(page.getByTestId('polster-out')).toHaveText('Entnehmen');
      await shot('4-polster');
      await closeSheet(page, 'polster-sheet');

      // 5 · Überschuss
      await openVerteilen(page, tapper);
      expect(plain(await page.getByTestId('verteilen-surplus').textContent())).toBe('€ 3.492,19');
      const parts = await page.getByTestId('verteilen-bar-part').evaluateAll((els) => els.map((e) => [e.getAttribute('data-key'), Number(e.getAttribute('data-cents'))]));
      expect(parts).toEqual([
        ['reserve', 83519],
        ['cushion', 57700],
        ['invested', 208000],
      ]);
      await expect(page.getByTestId('verteilen-invested-note')).toHaveText('der Rest');
      await shot('5-ueberschuss');
      await closeSheet(page, 'verteilen-sheet');

      // 6 · Analyse, Geplante Änderungen
      await goTo(page, 'analyse');
      const opt = page.getByTestId('optimizations');
      const only = opt.locator('[data-testid="optimization-line"][data-kind="only"]');
      await expect(only).toHaveCount(1);
      expect(plain(await only.getByTestId('optimization-text').textContent())).toBe('Haushalt, nur im Februar: € 2.402 → € 2.401,67');
      expect((await only.getByTestId('optimization-delta').textContent())!.replace(/[\s\u00a0\u202f]+/g, ' ').trim()).toBe('einmalig −€ 0,33');
      await opt.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await shot('6-analyse');
    });
  });
}
