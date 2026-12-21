import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { marcDataset, marcSettings, M_START } from '../tests/fixtures/marc-dez-2026';
import { appSettled, expect, settled, sheetSettled, test } from './fixtures';

// hero-umschalter-polster-fix: „Überschuss | Zu zahlen“ im Hero, der Polster-Verlauf mit Stufe am heutigen Tag.
// Marcs Dezember 2026, nachgebaut (tests/fixtures/marc-dez-2026.ts); dazu zwei Entnahmen am 21.12. (Stand € 18.102).
// Screenshots hell und dunkel nach docs/screenshots/hero-umschalter-polster-fix/.

const DIR = 'docs/screenshots/hero-umschalter-polster-fix';
mkdirSync(DIR, { recursive: true });
const TODAY = new Date('2026-12-21T10:00:00+01:00');

function backup(): BackupFile {
  const ds = marcDataset();
  const base = marcSettings();
  const settings = marcSettings({
    cushionBalance: 1810200,
    cushionBalanceDate: '2026-12-21',
    cushionMoves: [
      ...base.cushionMoves,
      { id: 'm-out-1', date: '2026-12-21', amount: -111100, source: 'manual' },
      { id: 'm-out-2', date: '2026-12-21', amount: -21000, source: 'manual' },
    ],
  });
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-21T09:00:00.000Z',
    data: {
      categories: ds.categories,
      positions: ds.positions,
      payments: ds.payments,
      oneOffs: ds.oneOffs,
      monthClose: ds.monthClose,
      changeLog: ds.changeLog,
      reminders: ds.reminders,
    },
    settings: { monthStartDay: M_START, fixkostenkonto: storedKonto(settings) },
  };
}

const plain = (s: string | null) =>
  (s ?? '')
    .replace(/(\S)€/g, '$1 €')
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .trim();
const tapper = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({
    name: 'erbse-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup())),
  });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 20_000 });
  await appSettled(page);
}

async function pale(hero: Locator) {
  return hero.getByTestId('hero-half-segment').evaluateAll((els) => els.filter((e) => e.hasAttribute('data-pale')).map((e) => e.getAttribute('data-key')));
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`hero-umschalter-polster-fix · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(150_000);

    test('Umschalter und Polster-Verlauf', async ({ page }, info) => {
      const file = (screen: string) => `${DIR}/${info.project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${screen}.jpg`;
      const shot = async (screen: string) => {
        await settled(page);
        await page.screenshot({
          path: file(screen),
          type: 'jpeg',
          quality: 80,
        });
      };
      await start(page);
      const hero = page.getByTestId('dein-monat');
      const surplus = hero.getByTestId('hero-mode-surplus');
      const pay = hero.getByTestId('hero-mode-pay');

      // Standard: Überschuss
      expect(plain(await hero.getByTestId('dein-monat-free-value').textContent())).toBe('€ 3.492,19');
      await expect(hero.getByTestId('hero-half-label')).toHaveText('bleibt nach allem übrig');
      await expect(surplus).toHaveAttribute('aria-pressed', 'true');
      await expect(pay).toHaveAttribute('aria-pressed', 'false');
      expect(await pale(hero)).toEqual([]);
      for (const b of [surplus, pay]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const before = await hero.boundingBox();
      await shot('1-hero-ueberschuss');

      // Knopf „Zu zahlen“
      await tapper(pay);
      await expect(pay).toHaveAttribute('aria-pressed', 'true');
      await expect(surplus).toHaveAttribute('aria-pressed', 'false');
      expect(plain(await hero.getByTestId('hero-pay-value').textContent())).toBe('€ 5.594');
      expect(plain(await hero.getByTestId('hero-half-label').textContent())).toBe('zu zahlen, davon € 815 Vermögensaufbau');
      expect(await pale(hero)).toEqual(['spielgeld', 'ueberschuss']);
      await expect(hero.getByTestId('hero-legend').locator(':scope > li')).toHaveCount(4);
      // kein Layout-Sprung: die Karte bleibt gleich hoch
      expect((await hero.boundingBox())!.height).toBeCloseTo(before!.height, 0);
      await shot('2-hero-zu-zahlen');

      // gemerkt nach dem Neuladen
      await page.reload();
      await expect(page.getByTestId('dein-monat')).toBeVisible({
        timeout: 20_000,
      });
      await appSettled(page);
      await expect(pay).toHaveAttribute('aria-pressed', 'true');
      expect(plain(await hero.getByTestId('hero-pay-value').textContent())).toBe('€ 5.594');
      expect(await page.evaluate(() => localStorage.getItem('erbse.heroModus'))).toBe('pay');

      // die Zahl antippen: zurück zum Überschuss
      await tapper(hero.getByTestId('hero-number'));
      await expect(surplus).toHaveAttribute('aria-pressed', 'true');
      expect(plain(await hero.getByTestId('dein-monat-free-value').textContent())).toBe('€ 3.492,19');
      // und wieder hin
      await tapper(hero.getByTestId('hero-number'));
      await expect(pay).toHaveAttribute('aria-pressed', 'true');

      // Jänner: € 4.826, davon € 800
      await tapper(page.getByRole('button', { name: 'Nächster Monat' }));
      await expect(hero).toHaveAttribute('data-period', '2027-01');
      expect(plain(await hero.getByTestId('hero-pay-value').textContent())).toBe('€ 4.826');
      expect(plain(await hero.getByTestId('hero-half-label').textContent())).toBe('zu zahlen, davon € 800 Vermögensaufbau');
      await tapper(surplus);
      expect(plain(await hero.getByTestId('dein-monat-free-value').textContent())).toBe('€ 13,81');
      await tapper(page.getByRole('button', { name: 'Vorheriger Monat' }));
      await expect(hero).toHaveAttribute('data-period', '2026-12');

      // Polster-Verlauf
      await tapper(page.getByTestId('polster-card-open'));
      await expect(page.getByTestId('polster-sheet')).toBeVisible();
      await sheetSettled(page);
      expect(plain(await page.getByTestId('polster-balance').textContent())).toBe('€ 18.102');
      const chart = page.getByTestId('polster-chart');
      await expect(chart).toHaveAttribute('data-start', '1900000');
      await expect(chart).toHaveAttribute('data-end', '1810200');
      // 30.11. und 21.12. (zwei Entnahmen = eine Stufe)
      await expect(chart).toHaveAttribute('data-steps', '2');
      expect(Number(await chart.getAttribute('data-lo'))).toBeGreaterThan(0);
      expect(plain(await page.getByTestId('polster-chart-start').textContent())).toBe('€ 19.000');
      // der Endpunkt liegt auf der Linie
      const ends = await chart.evaluate((svg) => {
        const pts = svg.querySelector('[data-testid="polster-chart-line"]')!.getAttribute('points')!.trim().split(' ');
        const [lx = 0, ly = 0] = pts.at(-1)!.split(',').map(Number);
        const [px = 0, py = 0] = pts.at(-2)!.split(',').map(Number);
        const c = svg.querySelector('[data-testid="polster-chart-end"]')!;
        return {
          lx,
          ly,
          px,
          py,
          cx: Number(c.getAttribute('cx')),
          cy: Number(c.getAttribute('cy')),
        };
      });
      expect(ends.cx).toBeCloseTo(ends.lx, 1);
      expect(ends.cy).toBeCloseTo(ends.ly, 1);
      // die Stufe heute: ein sichtbares Stück nach unten, dann waagrecht zum Endpunkt
      expect(ends.lx - ends.px).toBeGreaterThan(8);
      await page.getByTestId('polster-chart').scrollIntoViewIfNeeded();
      await shot('3-polster');
    });
  });
}
