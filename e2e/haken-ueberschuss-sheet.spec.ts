import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { janDataset, janSettings, J_ACTIVE, J_START, J_TODAY } from '../tests/fixtures/marc-jan-2027';
import { animationsDone, appSettled, expect, openVerteilen, settled, test } from './fixtures';

// haken-ueberschuss-sheet: Kästchen 26 × 26 px, Häkchen 14 × 14 px, Kontrast ≥ 3:1, Tippfläche ≥ 44 px – angehakt und
// gebucht, alle drei Zeilen, aktiver und vergangener Monat. Dazu jede Zeile einzeln buchen. Daten: marc-jan-2027 mit
// € 1.000 mehr Dezember-Gehalt und „Bei Fälligkeit“ (Überschuss Jänner 1.229), damit alle drei Zeilen einen Betrag
// haben (fix-ruecklage-vorschlag: mit „Gleichmäßig“ gibt es im Jänner keine Zeile Rücklage mehr).
// Screenshots nach docs/screenshots/haken-ueberschuss-sheet/. HAKEN=vorher: nur die Screenshots (alter Stand).

const DIR = 'docs/screenshots/haken-ueberschuss-sheet';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.HAKEN === 'vorher';
const tap = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());
type Key = 'reserve' | 'cushion' | 'invested';

async function start(page: Page) {
  const ds = janDataset();
  ds.monthClose = ds.monthClose.map((m) => (m.period === J_ACTIVE ? { ...m, netSalary: 6386 } : m));
  const backup: BackupFile = {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-27T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: J_START, fixkostenkonto: storedKonto(janSettings({ milestonesShown: ['firstPod'], planMode: 'due' })) },
  };
  await page.clock.setFixedTime(new Date(J_TODAY));
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', J_ACTIVE, { timeout: 20_000 });
  await appSettled(page);
}

async function open(page: Page, period: string) {
  if (period !== J_ACTIVE) {
    await tap(page.getByRole('button', { name: 'Vorheriger Monat' }).first());
    await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', period);
    await settled(page);
  }
  await openVerteilen(page, tap);
  await animationsDone(page, 'bottom-sheet');
}

const tickOf = (page: Page, key: Key) => page.getByTestId(`verteilen-${key}-tick`);

/** the box and the check as painted: size (px) and contrast of the check on the box */
async function checkMark(page: Page, key: Key) {
  const tick = tickOf(page, key);
  await expect(tick).toHaveAttribute('aria-checked', 'true');
  const m = await tick.evaluate((el) => {
    const box = el.firstElementChild!;
    const svg = box.querySelector('svg')!;
    const size = (e: Element) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height].map((v) => Math.round(v * 10) / 10);
    const lum = (css: string) => {
      const [r, g, b] = css.match(/[\d.]+/g)!.map(Number).map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(getComputedStyle(box).backgroundColor), lum(getComputedStyle(svg).color)].sort((a, b) => b - a) as [number, number];
    return { tap: size(el), box: size(box), svg: size(svg), contrast: (hi + 0.05) / (lo + 0.05) };
  });
  expect.soft(m.box, `${key}: Kästchen`).toEqual([26, 26]);
  expect.soft(m.svg, `${key}: Häkchen`).toEqual([14, 14]);
  expect.soft(Math.min(...m.tap), `${key}: Tippfläche`).toBeGreaterThanOrEqual(44);
  expect.soft(m.contrast, `${key}: Kontrast`).toBeGreaterThanOrEqual(3);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`haken-ueberschuss-sheet · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(120_000);

    for (const [period, name, keys] of [
      [J_ACTIVE, 'aktiv', ['reserve', 'cushion', 'invested']],
      ['2026-12', 'vergangen', ['cushion', 'invested']],
    ] as [string, string, Key[]][]) {
      test(`Kästchen und Häkchen, ${name}er Monat: angehakt und gebucht`, async ({ page }) => {
        const shot = async (screen: string) => {
          await settled(page);
          await page.screenshot({ path: `${DIR}/${test.info().project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${name}-${screen}-${BEFORE ? 'vorher' : 'nachher'}.jpg`, type: 'jpeg', quality: 80 });
        };
        await start(page);
        await open(page, period);
        for (const key of keys) await tap(tickOf(page, key));
        if (!BEFORE) for (const key of keys) await checkMark(page, key);
        await shot('angehakt');
        await tap(page.getByTestId('verteilen-confirm'));
        for (const key of keys) await expect(page.getByTestId(`verteilen-${key}`)).toHaveAttribute('data-booked', '');
        if (!BEFORE) for (const key of keys) await checkMark(page, key);
        await expect(page.locator('.confetti')).toHaveCount(0, { timeout: 15_000 });
        await shot('gebucht');
      });
    }

    for (const [key, cents, left, polster] of [
      ['reserve', 2519, /^€\s1\.203,81$/, /^€\s?19\.423$/],
      ['cushion', 57700, /^€\s1\.229$/, /^€\s?20\.000$/],
      ['invested', 62681, /^€\s1\.229$/, /^€\s?19\.423$/],
    ] as [Key, number, RegExp, RegExp][]) {
      test(`nur ${key} anhaken und buchen: nur diese Zeile, richtiger Betrag`, async ({ page }) => {
        test.skip(BEFORE, 'nur Screenshots');
        await start(page);
        await open(page, J_ACTIVE);
        await tap(tickOf(page, key));
        await expect(page.getByTestId('verteilen-confirm')).toHaveText('1 buchen');
        await tap(page.getByTestId('verteilen-confirm'));
        await expect(page.getByTestId(`verteilen-${key}`)).toHaveAttribute('data-booked', '');
        await expect(page.getByTestId(`verteilen-${key}`)).toHaveAttribute('data-cents', String(cents));
        for (const other of (['reserve', 'cushion', 'invested'] as Key[]).filter((k) => k !== key)) {
          await expect(page.getByTestId(`verteilen-${other}`)).not.toHaveAttribute('data-booked');
          await expect(tickOf(page, other)).toHaveAttribute('aria-checked', 'false');
        }
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('verteilen-sheet')).toHaveCount(0);
        await expect(page.getByTestId('hero-number')).toHaveText(left);
        await expect(page.getByTestId('polster-card-balance')).toHaveText(polster);
      });
    }
  });
}
