import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto, type KontoSettings } from '../src/db/settings';
import type { Dataset } from '../src/lib/types';
import { marcDataset, marcSettings } from '../tests/fixtures/marc-dez-2026';
import { janDataset, janSettings, J_START, J_TODAY } from '../tests/fixtures/marc-jan-2027';
import { animationsDone, appSettled, expect, openVerteilen, settled, test } from './fixtures';

// fix-ruecklage-vorschlag: „In die Rücklage“ zählt die Rate desselben Monats mit. Drei Fälle mit Beträgen, Screenshots
// nach docs/screenshots/fix-ruecklage-vorschlag/. VORSCHLAG=vorher: nur die Screenshots (alter Stand).

const DIR = 'docs/screenshots/fix-ruecklage-vorschlag';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.VORSCHLAG === 'vorher';
const tap = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page, ds: Dataset, settings: KontoSettings, today: string, period: string) {
  const backup: BackupFile = {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-27T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: J_START, fixkostenkonto: storedKonto(settings) },
  };
  await page.clock.setFixedTime(new Date(today));
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-period', period, { timeout: 20_000 });
  await appSettled(page);
}

/** Rücklage / Polster / Investiert as shown (cents); null: no row */
async function rows(page: Page) {
  const out: (number | null)[] = [];
  for (const k of ['reserve', 'cushion', 'invested']) {
    const row = page.getByTestId(`verteilen-${k}`);
    out.push((await row.count()) ? Number(await row.getAttribute('data-cents')) : null);
  }
  return out;
}

const CASES = [
  { name: 'jaenner-gleichmaessig', ds: janDataset, s: () => janSettings({ milestonesShown: ['firstPod'] }), today: J_TODAY, period: '2027-01', want: [null, 4101, 0] },
  { name: 'jaenner-bei-faelligkeit', ds: janDataset, s: () => janSettings({ milestonesShown: ['firstPod'], planMode: 'due' }), today: J_TODAY, period: '2027-01', want: [2519, 20381, 0] },
  { name: 'dezember', ds: marcDataset, s: () => marcSettings({ milestonesShown: ['firstPod'] }), today: '2026-12-20T10:00:00+01:00', period: '2026-12', want: [68600, 57700, 222919] },
];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`fix-ruecklage-vorschlag · ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.setTimeout(90_000);
    for (const c of CASES) {
      test(`${c.name}: ${c.want.map((x) => (x === null ? 'keine Zeile' : x / 100)).join(' / ')}`, async ({ page }) => {
        await start(page, c.ds(), c.s(), c.today, c.period);
        await openVerteilen(page, tap);
        await animationsDone(page, 'bottom-sheet');
        await settled(page);
        await page.screenshot({ path: `${DIR}/${test.info().project.name}-${scheme === 'light' ? 'hell' : 'dunkel'}-${c.name}-${BEFORE ? 'vorher' : 'nachher'}.jpg`, type: 'jpeg', quality: 80 });
        if (!BEFORE) expect(await rows(page)).toEqual(c.want);
      });
    }

    test('Jänner, Gleichmäßig: nach „€ 187,99 zur Seite gelegt“ weiter keine Zeile Rücklage', async ({ page }) => {
      test.skip(BEFORE, 'nur Screenshots');
      await start(page, janDataset(), janSettings({ milestonesShown: ['firstPod'] }), J_TODAY, '2027-01');
      await tap(page.getByTestId('dein-monat-confirm'));
      await expect(page.getByTestId('dein-monat-confirm')).toHaveCount(0);
      await openVerteilen(page, tap);
      expect(await rows(page)).toEqual([null, 4101, 0]);
    });
  });
}
