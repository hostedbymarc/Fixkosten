import { mkdirSync } from 'node:fs';
import type { Download, Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { a3Dataset, a3Settings, A3_START } from '../tests/fixtures/aufraeumen3';
import { animationsDone, appSettled, expect, goTo, openVerteilen, settled, sheetSettled, test } from './fixtures';
import { DEC_TODAY } from './quelle';

// aufraeumen-3 · @kern: one flow each for Monat (with ticking and the celebration), Plan, Polster, Überschuss-Sheet,
// Positionen, Analyse (loading), Einstellungen and Export/Import, plus a dark screenshot on the iPhone. The December
// of the device, rebuilt with invented data (tests/fixtures/aufraeumen3.ts). Runs in every project of
// `npm run test:schnell` (iphone-pro-max, ipad-pro, desktop); screenshots to docs/screenshots/aufraeumen-3/.
// A3_SHOTS=vorher: only the screenshots (the state before the sprint, on main), no assertions.

const DIR = 'docs/screenshots/aufraeumen-3';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.A3_SHOTS === 'vorher';
const SUFFIX = BEFORE ? 'vorher' : 'nachher';

function backup(): BackupFile {
  const ds = a3Dataset();
  return {
    format: 'fixkosten-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-04T09:00:00.000Z',
    data: { categories: ds.categories, positions: ds.positions, payments: ds.payments, oneOffs: ds.oneOffs, monthClose: ds.monthClose, changeLog: ds.changeLog, reminders: ds.reminders },
    settings: { monthStartDay: A3_START, fixkostenkonto: storedKonto(a3Settings()) },
  };
}

const tapper = (_page?: Page) => (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

async function start(page: Page) {
  await page.clock.setFixedTime(DEC_TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 20_000 });
  await appSettled(page);
}

async function shot(page: Page, name: string) {
  await settled(page);
  await page.screenshot({ path: `${DIR}/${test.info().project.name}-${name}-${SUFFIX}.jpg`, type: 'jpeg', quality: 78 });
}

const row = (page: Page, name: string) => page.getByTestId('position-row').filter({ has: page.getByTestId('position-title').getByText(name, { exact: true }) });
const plain = (s: string | null) => (s ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

test.describe('aufraeumen-3 · Kern', () => {
  test.setTimeout(120_000);

  test('Monat: eine Nebenzeile, kein Chip, kein „Kommt bald“; abhaken bis zur Feier @kern', async ({ page }) => {
    const tap = tapper(page);
    await start(page);
    const boots = row(page, 'Chelsea Boots');
    // a group with everything paid starts folded: open „Freizeit“
    if ((await boots.count()) === 0) await tap(page.getByRole('button', { name: /^Freizeit, / }));
    await boots.scrollIntoViewIfNeeded();
    await shot(page, 'monat');
    if (BEFORE) return;
    expect(plain(await boots.getByTestId('position-note').textContent())).toBe('einmalig am 1.12., statt € 600 geplant');
    expect(plain(await row(page, 'Miete 1220 & 1160').getByTestId('position-note').textContent())).toBe('einmalig am 2.12., nicht vom Gehalt');
    expect(plain(await row(page, 'Baurechtszins 1220').getByTestId('position-note').textContent())).toBe('halbjährlich, Juni und Dezember');
    await expect(row(page, 'Kredit 1220').getByTestId('position-note')).toHaveCount(0);
    await expect(row(page, 'ETF Sparplan').getByTestId('position-note')).toHaveCount(0);
    await expect(page.getByTestId('delta-chip')).toHaveCount(0);
    await expect(page.getByTestId('position-row').locator('.rounded-full.h-\\[22px\\]')).toHaveCount(0);
    await expect(page.getByText('Kommt bald')).toHaveCount(0);
    await expect(boots.getByTestId('position-amount')).toHaveText(/^€\s158$/);

    // tick every open bill: the month is done, the celebration runs once
    const expand = page.getByRole('button', { name: 'Alle ausklappen' });
    if (await expand.isVisible()) await tap(expand);
    const open = page.locator('[data-testid="position-row"][data-status="open"]:not([data-unplanned])').getByTestId('toggle-paid');
    for (let i = 0; i < 40 && (await open.count()) > 1; i++) {
      const next = open.first();
      await next.scrollIntoViewIfNeeded();
      await tap(next);
      await settled(page);
    }
    // the last one: the celebration runs at once (the overlay goes away after its fall)
    await open.first().scrollIntoViewIfNeeded();
    await tap(open.first());
    await expect(page.getByTestId('feier-overlay')).toHaveCount(1);
    await expect(page.getByTestId('toast')).toHaveText('Dezember erledigt ✓');
    await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-done', 'true');
  });

  test('Plan: Karte mit Legende, eine Liste „Fällig“, Überschuss der nächsten Monate @kern', async ({ page }) => {
    const tap = tapper(page);
    await start(page);
    await tap(page.getByTestId('next-salary'));
    await expect(page.getByTestId('plan-sheet')).toBeVisible();
    await animationsDone(page, 'bottom-sheet');
    await sheetSettled(page);
    await shot(page, 'plan');
    if (BEFORE) return;
    await expect(page.getByTestId('plan-set-title')).toHaveText('Vom Dezember-Gehalt zur Seite legen');
    await expect(page.getByTestId('plan-set-amount')).toHaveText(/^€\s149,19$/);
    await expect(page.getByTestId('plan-set-state')).toHaveText('Deckt alles, was im Jänner fällig ist.');
    const legend = page.getByTestId('plan-legend-row');
    expect(await legend.evaluateAll((els) => els.map((e) => [e.textContent!.replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim(), e.getAttribute('data-cents')]))).toEqual([
      ['Schon da € 739,81', '73981'],
      ['Vom Dezember-Gehalt € 149,19', '14919'],
      ['Vom Jänner-Gehalt € 686', '68600'],
    ]);
    await expect(page.getByTestId('plan-legend')).toHaveAttribute('data-needed', '157500');
    await expect(page.getByTestId('plan-have-split')).toHaveCount(0);
    await expect(page.getByText(/von € [\d.,]+ nötig/)).toHaveCount(0);
    // one list „Fällig“, by month
    await expect(page.getByText(/^Wofür\?/)).toHaveCount(0);
    await expect(page.getByText('Als Nächstes fällig')).toHaveCount(0);
    expect(await page.getByTestId('plan-due-month').allTextContents()).toEqual(['Jänner', 'Februar', 'April']);
    const steuer = page.getByTestId('plan-next-row').filter({ hasText: 'Steuerberater' });
    expect(plain(await steuer.textContent())).toMatch(/^Steuerberater ?€ 739,81 schon da ?€ 840$/);
    // „Übrig nach allem“ is gone; „Überschuss der nächsten Monate“ always open
    await expect(page.getByText('Übrig nach allem')).toHaveCount(0);
    const left = page.getByTestId('plan-card-left');
    await left.scrollIntoViewIfNeeded();
    await expect(left.getByRole('heading')).toHaveText('Überschuss der nächsten Monate');
    await expect(left.getByTestId('plan-left-row').first()).toBeVisible();
    // redesign-2-grafiken: columns – the amount with + / − under each, then the month
    await expect(left.getByTestId('plan-left-amount').first()).toHaveText(/^[+−]€\s[\d.,]+$/);
    await expect(page.getByTestId('plan-how-mode')).toBeVisible();
  });

  test('Polster: grüne Karte, Satz mit ⓘ, „Stand korrigieren“, Ziel und Regel, Verlauf @kern', async ({ page }) => {
    const tap = tapper(page);
    await start(page);
    await tap(page.getByTestId('polster-card-open'));
    await expect(page.getByTestId('polster-sheet')).toBeVisible();
    await sheetSettled(page);
    await animationsDone(page, 'bottom-sheet');
    await shot(page, 'polster');
    if (BEFORE) return;
    await expect(page.getByTestId('polster-progress')).toHaveText(/^€\s577 bis zum Ziel$/);
    await expect(page.getByTestId('polster-goal-card')).toHaveAttribute('data-goal', '1400000');
    await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s13\.423$/);
    await expect(page.getByTestId('polster-pays-sentence')).toHaveText(/^Reicht für \d+,\d Monate Fixkosten\.$/);
    await expect(page.getByText('Damit zahlst du')).toHaveCount(0);
    const correct = page.getByTestId('polster-correct');
    await expect(correct).toHaveText('Stand korrigieren');
    const box = (await correct.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await tap(page.getByTestId('polster-pays-info'));
    await expect(page.getByTestId('polster-pays-more').first()).toHaveText(/^Mit Spielgeld: \d+,\d Monate\. Am Ziel: \d+,\d Monate, mit Spielgeld \d+,\d\.$/);
    await page.keyboard.press('Escape');
    await tap(correct);
    await expect(page.getByTestId('polster-balance-input')).toBeVisible();
    await expect(page.getByTestId('polster-fold-summary')).toHaveText('Überschuss geht ganz in den Polster.');
    await expect(page.getByTestId('polster-fold-toggle')).toHaveText('Ändern');
    const dates = await page.getByTestId('polster-history-date').allTextContents();
    expect(dates.map(plain)).toEqual(['30.11., vom Gehalt', '1.10.']);
  });

  test('Überschuss-Sheet öffnet und zeigt den Überschuss @kern', async ({ page }) => {
    const tap = tapper(page);
    await start(page);
    await openVerteilen(page, tap);
    await shot(page, 'ueberschuss');
    if (BEFORE) return;
    await expect(page.getByTestId('verteilen-surplus')).toHaveText(/^−?€\s[\d.]+(,\d\d)?$/);
    expect(await page.getByTestId('verteilen-sheet').textContent()).not.toMatch(/,00\b/);
  });

  test('Positionen: Rhythmus ohne Punkt-Kette, leere Änderung ausgeblendet @kern', async ({ page }) => {
    await start(page);
    await goTo(page, 'positionen');
    await expect(page.getByTestId('positions-group').first()).toBeVisible();
    if (BEFORE) return;
    const text = (await page.getByTestId('positions-group').allTextContents()).join(' ');
    expect(text).not.toContain(' · ');
    expect(text).toContain('halbjährlich, Juni und Dezember');
    const etf = page.getByTestId('positions-group').locator('li', { hasText: 'ETF Sparplan' });
    await expect(etf.getByTestId('next-change')).toHaveCount(0);
  });

  test('Analyse lädt @kern', async ({ page }) => {
    await start(page);
    await goTo(page, 'analyse');
    await expect(page.getByTestId('analyse')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('Einstellungen; Export und wieder Import @kern', async ({ page }) => {
    const tap = tapper(page);
    await start(page);
    await goTo(page, 'einstellungen');
    await expect(page.getByTestId('backup-section')).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), tap(page.getByRole('button', { name: 'Sicherung exportieren' }))]);
    const json = await readDownload(download);
    expect(json).toMatchObject({ format: 'fixkosten-backup', schemaVersion: SCHEMA_VERSION });
    expect(download.suggestedFilename()).toMatch(/^(fixkosten|erbse)-.*\.json$/);
    // the same file back in: the import sheet names it and takes it
    await page.locator('input[type="file"]').last().setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
    await expect(page.getByTestId('bottom-sheet').last()).toBeVisible();
    await expect(page.getByTestId('bottom-sheet').last()).toContainText('Sicherung importieren');
  });

  test('Dunkel-Modus: Monat auf dem iPhone @kern', async ({ page }) => {
    test.skip(test.info().project.name !== 'iphone-pro-max', 'nur auf dem iPhone');
    await page.emulateMedia({ colorScheme: 'dark' });
    await start(page);
    await shot(page, 'monat-dunkel');
    if (BEFORE) return;
    expect(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);
  });
});

async function readDownload(d: Download): Promise<Record<string, unknown>> {
  const stream = await d.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
