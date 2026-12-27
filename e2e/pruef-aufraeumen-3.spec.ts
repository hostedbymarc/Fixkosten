import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import type { BackupFile } from '../src/db/backup';
import { SCHEMA_VERSION } from '../src/db/db';
import { storedKonto } from '../src/db/settings';
import { marcDataset, marcSettings, M_START } from '../tests/fixtures/marc-dez-2026';
import { animationsDone, appSettled, expect, goTo, settled, sheetSettled, test } from './fixtures';

// pruef-aufraeumen-3 · @kern: Marcs Dezember 2026, nachgebaut (tests/fixtures/marc-dez-2026.ts), nach #82 geprüft.
// a) ETF Sparplan im Monat, b) Plan, c) Überschuss der nächsten Monate, d) Polster. Screenshots für die drei Projekte
// von test:schnell nach docs/screenshots/pruef-aufraeumen-3/.
// PRUEF=vorher (nur auf dem Stand vor #82, a22e1c3): prüft, dass die Testdaten die drei Anzeigen von damals ergeben.

const DIR = 'docs/screenshots/pruef-aufraeumen-3';
mkdirSync(DIR, { recursive: true });
const BEFORE = process.env.PRUEF === 'vorher';
const SUFFIX = BEFORE ? 'vor-82' : 'nach-82';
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

const tapper = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());
const plain = (s: string | null) => (s ?? '').replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const row = (page: Page, name: string) => page.getByTestId('position-row').filter({ has: page.getByTestId('position-title').getByText(name, { exact: true }) });

async function start(page: Page) {
  await page.clock.setFixedTime(TODAY);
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

test.describe('pruef-aufraeumen-3 · marc-dez-2026', () => {
  test.setTimeout(120_000);

  test('a) Monat Dezember: Zeile ETF Sparplan @kern', async ({ page }) => {
    await start(page);
    const etf = row(page, 'ETF Sparplan');
    await etf.scrollIntoViewIfNeeded();
    await settled(page);
    await page.evaluate(() => window.scrollBy(0, -200));
    await shot(page, 'monat');
    await expect(etf.getByTestId('position-amount')).toHaveText(/^€\s415$/);
    if (BEFORE) {
      await expect(etf.getByTestId('next-change')).toHaveText(/^ab 01\.01\.2027 · €\s400(,00)?$/);
      expect(plain(await etf.getByTestId('month-deviation').textContent())).toMatch(/^in diesem Monat € 415(,00)? statt € 400(,00)?$/);
      return;
    }
    await expect(etf.getByTestId('position-note')).toHaveText('nur im Dezember, sonst € 400', { useInnerText: true });
  });

  test('Vorher-Daten: Positionen und Analyse zum ETF Sparplan @kern', async ({ page }) => {
    await start(page);
    await goTo(page, 'positionen');
    const etf = page.getByTestId('positions-group').locator('li', { hasText: 'ETF Sparplan' });
    await expect(etf).toHaveCount(1);
    expect(plain(await etf.textContent())).toContain('€ 415');
    if (BEFORE) await expect(etf.getByTestId('next-change')).toHaveText(/^ab 01\.01\.2027 · €\s400(,00)?$/);
    else expect(plain(await etf.textContent())).toContain('nur im Dezember, sonst € 400');
    await goTo(page, 'analyse');
    await expect(page.getByTestId('analyse')).toBeVisible();
    const opt = page.locator('#optimizations, [data-testid="optimizations"]');
    await expect(opt.first()).toBeAttached();
    await expect(opt.getByText('ETF Sparplan')).toHaveCount(0);
  });

  test('b) und c) Plan: Betrag, Satz, Legende, Fällig, Überschuss der nächsten Monate @kern', async ({ page }) => {
    await start(page);
    await tapper(page.getByTestId('next-salary'));
    await expect(page.getByTestId('plan-sheet')).toBeVisible();
    await animationsDone(page, 'bottom-sheet');
    await sheetSettled(page);
    await shot(page, 'plan');
    if (BEFORE) return;
    await expect(page.getByTestId('plan-set-amount')).toHaveText(/^€\s149,19$/);
    await expect(page.getByTestId('plan-set-state')).toHaveText('Deckt alles, was im Jänner fällig ist.');
    expect(await page.getByTestId('plan-legend-row').evaluateAll((els) => els.map((e) => [e.textContent!.replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim(), e.getAttribute('data-cents')]))).toEqual([
      ['Schon da € 739,81', '73981'],
      ['Vom Dezember-Gehalt € 149,19', '14919'],
      ['Vom Jänner-Gehalt € 686', '68600'],
    ]);
    await expect(page.getByTestId('plan-legend')).toHaveAttribute('data-needed', '157500');
    // „Fällig“ nach Monat
    const groups = page.getByTestId('plan-due-group');
    expect(await groups.evaluateAll((els) => els.map((g) => [
      g.querySelector('[data-testid="plan-due-month"]')!.textContent!.trim(),
      [...g.querySelectorAll('[data-testid="plan-next-row"]')].map((r) => r.textContent!.replace(/(\S)€/g, '$1 €').replace(/[\s\u00a0\u202f]+/g, ' ').trim()),
    ]))).toEqual([
      ['Jänner', ['Steuerberater € 739,81 schon da € 840', 'Entgelt Depot € 35', 'Entgelt Konto € 14']],
      ['Februar', ['Öffis € 686']],
      ['April', ['Entgelt Depot € 35']],
    ]);
    await expect(page.getByTestId('plan-due-paid')).toContainText('Bezahlt im Dezember (2)');
    // c) Überschuss der nächsten Monate
    const left = page.getByTestId('plan-left-row');
    expect(await left.evaluateAll((els) => els.map((e) => [e.getAttribute('data-period'), e.getAttribute('data-cents')]))).toEqual([
      ['2026-12', '349219'],
      ['2027-01', '1381'],
      ['2027-02', '67733'],
    ]);
    // redesign-2-grafiken: columns – amount and month; the salary line is gone (Board 28)
    expect((await left.allTextContents()).map(plain)).toEqual([
      expect.stringMatching(/^\+ ?€ 3\.492,19 ?Dezember$/),
      expect.stringMatching(/^\+ ?€ 13,81 ?Jänner$/),
      // haken-gruen-plan-klar: no salary entered → „mit € 6.500 geplant“ under the month
      expect.stringMatching(/^\+ ?€ 677,33 ?Februar ?mit € 6\.500 geplant$/),
    ]);
  });

  test('d) Polster: bis zum Ziel, Reicht für 5,7 Monate @kern', async ({ page }) => {
    await start(page);
    await tapper(page.getByTestId('polster-card-open'));
    await expect(page.getByTestId('polster-sheet')).toBeVisible();
    await sheetSettled(page);
    await animationsDone(page, 'bottom-sheet');
    await shot(page, 'polster');
    if (BEFORE) return;
    await expect(page.getByTestId('polster-progress')).toHaveText(/^€\s577 bis zum Ziel$/);
    await expect(page.getByTestId('polster-goal-card')).toHaveAttribute('data-goal', '2000000');
    await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.423$/);
    await expect(page.getByTestId('polster-pays-sentence')).toHaveText('Reicht für 5,7 Monate Fixkosten.');
  });
});
