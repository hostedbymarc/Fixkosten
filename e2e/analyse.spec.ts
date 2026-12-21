import type { Locator, Page } from '@playwright/test';
import {
  burdenTrend,
  historyPeriods,
  optimizationTimeline,
  planVsActual,
  type Range,
} from '../src/lib/analytics';
import { formatDelta, formatEUR, formatEURSet, needsCents } from '../src/lib/format';
import { periodLabel } from '../src/lib/period';
import { historyDataset, importHistory, openAnalyse, watchConsole } from './analyse-helpers';
import { eur, expect, goTo, isTouchProject, test } from './fixtures';
import { expectClean } from './measure';

const OCT = '2026-10';
const text = (s: string) => s.replace(/ /g, ' ');

/** Table alternative of a chart (always in the DOM, visually hidden until toggled). */
async function tableRows(section: Locator): Promise<string[][]> {
  return section.locator('tbody tr').evaluateAll((rows) =>
    rows.map((r) => Array.from(r.children).map((c) => (c.textContent ?? '').replace(/ /g, ' ').trim())),
  );
}

/** Axis tick labels and labels above bars must not overlap and must stay inside the chart. */
async function expectChartLabelsClean(page: Page) {
  const problems = await page.locator('[data-testid="analyse"]').evaluate((root) => {
    const out: string[] = [];
    const intersects = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    for (const wrapper of Array.from(root.querySelectorAll('.recharts-wrapper'))) {
      const box = wrapper.getBoundingClientRect();
      const card = wrapper.closest('.glass')!.getBoundingClientRect();
      if (box.width > card.width) out.push(`chart wider than card ${box.width} > ${card.width}`);
      const groups = [
        ...Array.from(wrapper.querySelectorAll('.recharts-xAxis-tick-labels, .recharts-yAxis-tick-labels')),
        ...Array.from(wrapper.querySelectorAll('[data-testid="group-labels"]')),
      ];
      for (const g of groups) {
        const texts = Array.from(g.querySelectorAll('text')).map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }));
        // a value axis needs a scale (≥ 2 ticks), a time axis at least its one month
        if (g.classList.contains('recharts-yAxis-tick-labels') && texts.length < 2) out.push(`y axis with ${texts.length} ticks`);
        if (g.classList.contains('recharts-xAxis-tick-labels') && texts.length < 1) out.push('x axis without ticks');
        texts.forEach((a, i) => {
          if (a.r.left < box.left - 0.5 || a.r.right > box.right + 0.5) out.push(`label outside chart: ${a.t}`);
          texts.slice(i + 1).forEach((b) => {
            if (intersects(a.r, b.r)) out.push(`overlap: "${a.t}" / "${b.t}"`);
          });
        });
      }
    }
    return out;
  });
  expect(problems).toEqual([]);
}

test.describe('Analyse mit 1 Monat Daten (Seed)', () => {
  test('empty states, no empty axes, no console errors', async ({ app }) => {
    const logs = watchConsole(app);
    await openAnalyse(app);

    await expect(app.getByTestId('forecast-headline-label')).toHaveText('Teuerster Monat');
    await expect(app.getByTestId('forecast-headline-value')).toHaveText(eur('Feb 2027: € 4.610'));
    await expect(app.getByTestId('forecast-headline-sub')).toHaveText(eur('€ 1.658 über Ø'));
    // Verteilung: no second head line, only the sum on top (spread amounts always with cents)
    await expect(app.getByTestId('distribution-headline')).toHaveCount(0);
    await expect(app.getByTestId('distribution-total')).toHaveText(eur('Summe € 2.952,17 Ø pro Monat'));
    await expect(app.getByTestId('monthclose')).toHaveCount(0); // „Frei verfügbar & Sparquote“ removed
    // the data hint lives in the empty states (no „Verlauf / Bisher 1 Monat Daten“ heading)
    await expect(app.getByTestId('trend-empty')).toHaveText(
      eur('Ab 3 Monaten siehst du hier die Entwicklung.Bisher 1 Monat Daten: € 2.952,17 Ø pro Monat seit Okt 2026.'),
    );
    await expect(app.getByTestId('planactual-empty')).toHaveText(
      eur('Oktober 2026 ist noch nicht abgeschlossen. Ist € 3.368, Plan € 3.403.Der Vergleich startet nach dem ersten Monatsabschluss.'),
    );
    await expect(app.getByText('Bisher 1 Monat Daten', { exact: true })).toHaveCount(0);
    await expect(app.getByTestId('optimizations-empty')).toHaveText(
      'Noch keine Änderungen. Wenn du einen Vertrag günstiger machst, siehst du hier, was es bringt.',
    );
    // only the forecast is a chart – empty sections never render empty axes
    await expect(app.locator('[data-testid="analyse"] .recharts-wrapper')).toHaveCount(1);
    await expect(app.getByTestId('forecast').locator('.recharts-bar-rectangle')).toHaveCount(12);
    await expectChartLabelsClean(app);
    await expectClean(app, 'main');
    expect(logs).toEqual([]);
  });

  test('forecast table: 12 months with control values', async ({ app }) => {
    await openAnalyse(app);
    const rows = await tableRows(app.getByTestId('forecast'));
    // current month + 11: the first bar is the Gesamt of the month screen
    expect(rows.map((r) => r.slice(0, 2))).toEqual([
      ['Okt 2026', '€ 3.403'],
      ['Nov 2026', '€ 2.664'],
      ['Dez 2026', '€ 3.013,02'],
      ['Jän 2027', '€ 2.713'],
      ['Feb 2027', '€ 4.610'],
      ['Mär 2027', '€ 2.664'],
      ['Apr 2027', '€ 2.713'],
      ['Mai 2027', '€ 2.664'],
      ['Jun 2027', '€ 2.926,02'],
      ['Jul 2027', '€ 2.713'],
      ['Aug 2027', '€ 2.664'],
      ['Sep 2027', '€ 2.679'],
    ]);
    expect(rows[4]![2]).toBe('Steuerberater€ 1.260Offi (Jahreskarte)€ 686');
    // „Details anzeigen“ makes them visible
    const toggle = app.getByTestId('forecast').getByRole('button', { name: 'Details anzeigen' });
    await toggle.click();
    await expect(app.getByTestId('forecast-details')).toBeVisible();
    await expect(app.getByTestId('forecast').getByRole('button', { name: 'Details ausblenden' })).toHaveAttribute('aria-expanded', 'true');
    await expect(app.getByTestId('forecast-footer')).toHaveText(eur('12 Monate € 35.426,04'));
  });

  test('distribution: sorted bars, tap expands the positions', async ({ app }) => {
    await openAnalyse(app);
    const d = app.getByTestId('distribution');
    const names = await d.locator('li[data-category] > button span.truncate').allTextContents();
    expect(names).toEqual(['Wohnen & Leben', 'Meine Immos', 'Banking & Finanzen', 'Abos & Freizeit', 'Mobilität']);
    const banking = d.locator('li[data-category="cat-banking"] > button');
    await expect(banking).toContainText(eur('€ 180,08'));
    await expect(banking).toHaveAttribute('aria-expanded', 'false');
    await (isTouchProject() ? banking.tap() : banking.click());
    await expect(banking).toHaveAttribute('aria-expanded', 'true');
    const positions = d.getByTestId('distribution-positions');
    await expect(positions.locator('li > span:first-child > span:first-child')).toHaveText([
      'Steuerberater',
      'Amex Gebühr',
      'Depotentgelt',
      'Entgelt Kontoführung',
      'Amex Membership Rewards Turbo',
    ]);
    await expect(positions).toContainText(eur('€ 105'));
    await expectClean(app, 'main');
  });

  test('optimisation Handy € 10 → € 8 from November', async ({ app }) => {
    await goTo(app, 'positionen');
    await app.getByRole('button', { name: 'Handy – Details' }).click();
    await app.getByRole('button', { name: 'Bearbeiten' }).click();
    await app.getByTestId('position-form').getByLabel('Betrag').fill('8');
    await app.getByTestId('change-mode').getByLabel('Gilt ab').selectOption({ label: 'November 2026' });
    await app.getByTestId('position-form').getByRole('button', { name: 'Speichern' }).click();
    // the detail sheet of Handy stays open after saving: close it
    await expect(app.getByTestId('position-form')).toHaveCount(0);
    await app.getByRole('dialog', { name: 'Handy' }).getByRole('button', { name: 'Schließen' }).click();
    await expect(app.getByRole('dialog')).toHaveCount(0);
    await openAnalyse(app);
    // November lies after "today" (October): a planned change
    await expect(app.getByTestId('optimizations-planned-head')).toHaveCount(0); // exactly one change: no „Geplant“ label
    const planned = app.getByTestId('optimizations-planned');
    await expect(planned.locator('> li')).toHaveCount(1);
    await expect(planned).toContainText(eur('Handy € 10 → € 8'));
    await expect(planned).not.toContainText('geplant'); // no chip: the section head says it once
    await expect(planned).toContainText(eur('ab 01.11.2026'));
    await expect(planned).toContainText(eur('−€ 24 / Jahr'));
    await expect(app.getByTestId('optimizations-list')).toHaveCount(0);
    // the forecast follows the change: November € 2.662
    expect((await tableRows(app.getByTestId('forecast')))[1]!.slice(0, 2)).toEqual(['Nov 2026', '€ 2.662']);
  });
});

test.describe('Analyse mit 24-Monats-Fixture', () => {
  test('range filter 6M / 12M / Alles changes the data', async ({ page }) => {
    const logs = watchConsole(page);
    await importHistory(page);
    await openAnalyse(page);
    const ds = historyDataset();
    const range = page.getByTestId('range');
    await expect(range.getByRole('radio', { name: 'Letzte 12 Monate' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByText('Bisher 24 Monate Daten')).toHaveCount(0); // no separate „Verlauf“ heading any more

    for (const [r, name] of [
      ['12m', 'Letzte 12 Monate'],
      ['6m', 'Letzte 6 Monate'],
      ['all', 'Gesamter Zeitraum'],
    ] as [Range, string][]) {
      await range.getByRole('radio', { name }).click();
      await expect(range.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
      const periods = historyPeriods(ds, OCT, r);

      const trend = burdenTrend(ds, periods);
      const trendRows = await tableRows(page.getByTestId('trend'));
      expect(trendRows.map((row) => [row[0], row[row.length - 1]])).toEqual(
        trend.points.map((p) => [periodLabel(p.period), text(formatEUR(p.total))]),
      );

      const pva = planVsActual(ds, periods, OCT);
      expect(await tableRows(page.getByTestId('planactual'))).toEqual(
        // Plan and Ist of a row share one precision (cents in one → cents in both)
        pva.rows.map((x) => [
          periodLabel(x.period),
          ...formatEURSet(x.planned, x.actual).map(text),
          x.running ? 'läuft' : text(formatDelta(x.delta!, { fixed: needsCents(x.planned, x.actual) })),
        ]),
      );
      await expect(page.getByTestId('top-deviations').locator('li')).toHaveCount(5);
      await expect(page.getByTestId('top-deviations').locator('li').first()).toContainText(
        eur(formatDelta(pva.topDeviations[0]!.delta).replace(/ /g, ' ')),
      );

      await expect(page.getByTestId('monthclose')).toHaveCount(0); // „Frei verfügbar & Sparquote“ removed
      // chart data points = months in range
      await expect(page.getByTestId('planactual').locator('.recharts-bar-rectangle')).toHaveCount(periods.length * 2);
    }
    expect(historyPeriods(ds, OCT, '6m')).toHaveLength(6);
    expect(historyPeriods(ds, OCT, 'all')).toHaveLength(24);
    expect(logs).toEqual([]);
  });

  test('running month marked „läuft“, never a deviation', async ({ page }) => {
    await importHistory(page);
    await openAnalyse(page);
    await page.getByTestId('range').getByRole('radio', { name: 'Letzte 6 Monate' }).click();
    const labels = page.getByTestId('planactual').locator('[data-testid="group-labels"] text');
    await expect(labels.last()).toHaveText('läuft');
    const rows = await tableRows(page.getByTestId('planactual'));
    expect(rows[rows.length - 1]).toEqual(['Oktober 2026', expect.any(String), expect.any(String), 'läuft']);
    for (const li of await page.getByTestId('top-deviations').locator('li').allTextContents()) expect(li).not.toContain('Okt 2026');
  });

  test('optimisations from the history: planned on top, implemented below, typo correction excluded', async ({ page }) => {
    await importHistory(page);
    await openAnalyse(page);
    const t = optimizationTimeline(historyDataset(), OCT);
    const plain = (v: number) => formatDelta(v).replace(/ /g, ' ');
    // the sum line only from two changes on
    const head = (title: string, n: number, total: number) => (n >= 2 ? eur(`${title}, ${plain(total)} / Jahr`) : title);
    await expect(page.getByTestId('optimizations-planned-head')).toHaveText(head('Geplant', t.entries.filter((e) => e.planned).length, t.plannedAnnual));
    await expect(page.getByTestId('optimizations-list-head')).toHaveText(head('Umgesetzt', t.entries.filter((e) => !e.planned).length, t.implementedAnnual));
    await expect(page.getByTestId('optimizations-planned').locator('> li')).toHaveCount(t.entries.filter((e) => e.planned).length);
    await expect(page.getByTestId('optimizations-planned')).toContainText(eur('Kredit Nord € 735 → € 760'));
    await expect(page.getByTestId('optimizations-planned')).toContainText('Zinsanpassung');
    const list = page.getByTestId('optimizations-list');
    await expect(list.locator('> li')).toHaveCount(t.entries.filter((e) => !e.planned).length);
    await expect(list).toContainText('Tarifwechsel');
    await expect(list).toContainText(eur('Handy € 15 → € 10'));
    await expect(list).toContainText(eur('−€ 60 / Jahr'));
    await expect(list).toContainText(eur('Gym € 32 → € 35'));
    await expect(list).toContainText(eur('+€ 36 / Jahr'));
    await expect(list).not.toContainText(eur('€ 85')); // the typo entry
  });

  test('layout: no clipped text, no overflow, tap targets, labels never overlap (all ranges)', async ({ page }) => {
    await importHistory(page);
    await openAnalyse(page);
    for (const name of ['Letzte 6 Monate', 'Letzte 12 Monate', 'Gesamter Zeitraum']) {
      await page.getByTestId('range').getByRole('radio', { name }).click();
      await expectChartLabelsClean(page);
      await expectClean(page, 'main');
    }
    // charts use the full card width on every viewport
    for (const id of ['forecast', 'trend', 'planactual']) {
      const card = (await page.getByTestId(id).locator('.glass').boundingBox())!;
      const chart = (await page.getByTestId(id).locator('.recharts-wrapper').first().boundingBox())!;
      expect(chart.width).toBeGreaterThan(card.width - 40);
      expect(chart.width).toBeLessThanOrEqual(card.width);
    }
    const width = await page.getByTestId('analyse').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(1100);
  });
});

test.describe('Tooltips', () => {
  async function tooltipOf(section: Locator) {
    return section.getByTestId('chart-tooltip');
  }

  /** Bounding box once layout has settled (web font swap, chart measuring, scrolling). */
  async function stableBox(locator: Locator) {
    let previous = await locator.boundingBox();
    for (let i = 0; i < 20; i++) {
      await locator.page().evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const next = await locator.boundingBox();
      if (previous && next && previous.x === next.x && previous.y === next.y && previous.width === next.width && previous.height === next.height) return next;
      previous = next;
    }
    return previous!;
  }

  /**
   * Taps and checks the tooltip in one go: visible, expected text, above the finger.
   * A retry (a few pixels further) only covers a tap lost under full-suite load;
   * the test still requires a tap to open the right tooltip.
   */
  async function tapAndCheck(page: Page, point: { x: number; y: number }, tip: Locator, texts: (string | RegExp)[]) {
    let attempt = 0;
    await expect(async () => {
      // each retry a few pixels further: Chromium sends no mouse move for a tap on the same spot
      const dx = attempt++ * 3;
      await page.touchscreen.tap(point.x + dx, point.y);
      await expect(tip).toBeVisible({ timeout: 1500 });
      for (const t of texts) await expect(tip).toContainText(t, { timeout: 500 });
      const box = (await tip.boundingBox())!;
      expect(box.y + box.height, 'tooltip ends above the finger').toBeLessThan(point.y);
    }).toPass({ intervals: [300, 600], timeout: 10000 });
  }

  test('tap on iPhone/iPad, never under the finger', async ({ page }) => {
    test.skip(!isTouchProject(), 'touch only');
    await importHistory(page);
    await openAnalyse(page);
    await page.evaluate(() => document.fonts.ready);
    const forecast = page.getByTestId('forecast');
    const feb = forecast.locator('.recharts-bar-rectangle').nth(4); // Okt 2026 is the first bar
    const box = await stableBox(feb);
    const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // fixture: Kredit +€ 25 from Jan 2027
    await tapAndCheck(page, finger, await tooltipOf(forecast), ['Februar 2027', eur('Summe€ 4.635'), eur('davon einmalig€ 0')]);

    // a different spot per chart: centred charts end up at the same screen position, and a
    // second tap on identical coordinates sends no mouse move, so no tooltip (flaky before)
    for (const [id, fx] of [['trend', 0.7], ['planactual', 0.8]] as const) {
      const section = page.getByTestId(id);
      // centred, so the tap never lands under the fixed tab bar
      await section.locator('.recharts-wrapper').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const chart = await stableBox(section.locator('.recharts-wrapper').first());
      const point = { x: chart.x + chart.width * fx, y: chart.y + chart.height * 0.75 };
      await tapAndCheck(page, point, (await tooltipOf(section)).first(), [/20(25|26)/]);
    }
  });

  test('keyboard on desktop: Tab reaches the chart, arrows move the tooltip', async ({ page }) => {
    test.skip(isTouchProject(), 'desktop only');
    await importHistory(page);
    await openAnalyse(page);
    await page.locator('h1', { hasText: 'Analyse' }).click();
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="forecast"] .recharts-wrapper'));
    }
    expect(reached, 'forecast chart is reachable with Tab').toBe(true);
    await page.keyboard.press('ArrowRight');
    const tip = page.getByTestId('forecast').getByTestId('chart-tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(/2026|2027/);
    // walk to February with the arrow keys
    for (let i = 0; i < 12 && !/Februar 2027/.test(text((await tip.textContent()) ?? '')); i++) await page.keyboard.press('ArrowRight');
    await expect(tip).toContainText(eur('Summe€ 4.635')); // fixture: Kredit +€ 25 from Jan 2027
    await expect(tip).toContainText('davon einmalig');

    // hover works too
    const bar = page.getByTestId('planactual').locator('.recharts-bar-rectangle').first();
    await bar.hover();
    await expect(page.getByTestId('planactual').getByTestId('chart-tooltip')).toContainText('Plan');
  });
});

test.describe('Lazy loading', () => {
  test('the month screen starts without the analysis chunk; it is fetched once when the app is idle', async ({ app, page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.reload();
    await expect(page.getByTestId('hero')).toBeVisible();
    await expect(page.getByTestId('category-group').first()).toBeVisible();
    expect(requests.filter((u) => /AnalyseScreen/.test(u))).toEqual([]);
    // idle after the start: fetched (and compiled) once, so the first visit of the tab is smooth
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-analyse-ready'));
    expect(requests.filter((u) => /AnalyseScreen/.test(u))).toHaveLength(1);
    await openAnalyse(app);
    expect(requests.filter((u) => /AnalyseScreen/.test(u))).toHaveLength(1);
  });
});
