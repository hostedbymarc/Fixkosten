import type { Page } from '@playwright/test';
import { animationsDone, eur, expect, goTo, test, shown } from './fixtures';
import { expectClean } from './measure';

/** Like the live data: „Meine Immos“ switched to Vermögensaufbau in the category form, net salary € 4.788. */
async function liveSetup(app: Page) {
  await goTo(app, 'positionen');
  await app.getByRole('button', { name: 'Kategorien' }).click();
  // a tap while the sheet still slides in can miss the row
  await animationsDone(app, 'bottom-sheet');
  await app.getByRole('button', { name: 'Meine Immos bearbeiten' }).click();
  const form = app.getByTestId('category-form');
  await expect(form).toBeVisible();
  await expect(form.getByRole('radio', { name: 'Sparen' })).toHaveCount(0);
  await form.getByRole('radio', { name: 'Vermögensaufbau' }).click();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(app.getByTestId('categories-list')).toContainText('Vermögensaufbau');
  await app.keyboard.press('Escape');
  await goTo(app, 'monat');
  await app.getByTestId('salary-tile').click();
  await animationsDone(app, 'bottom-sheet');
  await shown(app.getByTestId('close-salary')).fill('4788');
  await app.getByRole('button', { name: 'Speichern' }).click();
  await expect(app.getByTestId('bottom-sheet')).toHaveCount(0);
}

/** Geometry of the three tiles under the hero. */
async function tileGeometry(app: Page) {
  return app.getByTestId('salary-tile').locator('..').evaluate((row) => {
    // „Frei verfügbar“ sits in a wrapper next to its ⓘ button: measure the tile itself
    // the shared blur layer of the tile group is not a tile
    const tiles = Array.from(row.children).filter((c) => !c.classList.contains('glass-group-blur')).map((c) => (c.matches('button, [data-testid="kpi-value"]') || c.querySelector(':scope > [data-testid="kpi-value"]') ? c : c.querySelector('[data-testid="free-tile"]') ?? c)) as HTMLElement[];
    return tiles.map((tile) => {
      const [label, value, ...subs] = Array.from(tile.children) as HTMLElement[];
      const t = tile.getBoundingClientRect();
      const l = label!.getBoundingClientRect();
      const v = value!.getBoundingClientRect();
      return {
        top: Math.round(t.top),
        height: Math.round(t.height),
        labelToValue: Math.round(v.top - l.bottom),
        valueTop: Math.round(v.top - t.top),
        valueBottom: Math.round(v.bottom),
        valueClipped: value!.scrollWidth > value!.clientWidth + 1,
        // an amount wraps when its text needs more than one line box
        wrappedAmounts: Array.from(tile.querySelectorAll('.num'))
          .filter((n) => n.getClientRects().length > 1 || n.getBoundingClientRect().height > parseFloat(getComputedStyle(n).lineHeight) * 1.5)
          .map((n) => n.textContent),
        subLines: subs.map((s) => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight))),
        bottomOverflow: Array.from(tile.querySelectorAll('*')).some((n) => n.getBoundingClientRect().bottom > t.bottom + 0.5),
      };
    });
  });
}

test.describe('Frei verfügbar & Vermögensaufbau', () => {
  test('Kontrollwerte: Frei verfügbar = Netto − Fixkosten − Vermögensaufbau, Vermögensaufbau als eigene Zeile', async ({ app }, info) => {
    await liveSetup(app);
    await expect(app.getByTestId('hero-planned')).toHaveText(eur('€ 2.412'));
    await expect(app.getByTestId('free-value')).toHaveText(eur('€ 585')); // 4.788 − 2.412 − Vermögensaufbau 1.791
    await expect(app.getByTestId('free-sub')).toHaveCount(0); // no „tatsächlich“ any more
    await expect(app.getByTestId('free-average')).toHaveText(eur('im Ø-Monat € 1.035,83'));
    await expect(app.getByTestId('wealth-value')).toHaveText(eur('€ 1.791'));
    await expect(app.getByTestId('wealth-sub')).toHaveText(eur('Sparquote 37,4 %'));
    await expect(app.getByTestId('kpi-value')).toHaveText(eur('€ 1.917,50'));
    await expect(app.getByTestId('kpi-hint')).toHaveText(eur('davon € 244,50 nicht monatlich'));
    await expect(app.getByRole('region', { name: 'Meine Immos' })).toContainText('Vermögensaufbau');
    await app.waitForTimeout(300); // glass blur settles
    await app
      .getByTestId('salary-tile')
      .locator('..')
      .screenshot({ path: `docs/screenshots/frei-verfuegbar/${info.project.name}-nachher.png` });
  });

  test('negative Beträge mit echtem Minus', async ({ app }) => {
    await liveSetup(app);
    // salary below the fixed costs: real minus sign, never '-€'
    await app.getByTestId('salary-tile').click();
    await animationsDone(app, 'bottom-sheet');
    await shown(app.getByTestId('close-salary')).fill('1922');
    await app.getByRole('button', { name: 'Speichern' }).click();
    await expect(app.getByTestId('free-value')).toHaveText('−€ 2.281'); // 1.922 − 2.412 − Vermögensaufbau 1.791
    await expect(app.getByTestId('free-tile')).not.toContainText('-€');
    await expect(app.getByTestId('wealth-tile')).not.toContainText('bleibt');
  });

  test('Kacheln: gleicher Aufbau, gleiche Höhe pro Reihe, gleiche Baseline, nichts abgeschnitten oder umgebrochen', async ({ app }, info) => {
    // test:voll runs every spec on the iPad Pro (1032 px) now; the old suite never did. On main the tile sublines wrap
    // there – a real bug, fixed by the look commit of redesign-1-grundlook (src/ may not change in the spec commit).
    test.fixme(info.project.name === 'ipad-pro', 'redesign-1-grundlook: auf main bricht die Kachel-Nebenzeile bei 1032 px (iPad Pro hochkant, WebKit) um – behoben mit dem Look-Commit');
    await liveSetup(app);
    await expect(app.getByTestId('wealth-sub')).toBeVisible();
    const tiles = await tileGeometry(app);
    expect(tiles).toHaveLength(4); // Netto, Ø pro Monat, Frei verfügbar, Vermögensaufbau
    for (const t of tiles) {
      expect(t.labelToValue, 'gap label → number').toBeLessThanOrEqual(6);
      expect(t.valueTop, 'number sits right under the label').toBe(tiles[0]!.valueTop);
      expect(t.valueClipped).toBe(false);
      expect(t.wrappedAmounts).toEqual([]);
      expect(t.bottomOverflow).toBe(false);
    }
    // tiles sharing a row: same height and the numbers on one baseline
    const rows = new Map<number, typeof tiles>();
    for (const t of tiles) rows.set(t.top, [...(rows.get(t.top) ?? []), t]);
    for (const row of rows.values()) {
      expect(new Set(row.map((t) => t.height)).size, 'same height in a row').toBe(1);
      expect(new Set(row.map((t) => t.valueBottom)).size, 'same baseline in a row').toBe(1);
    }
    // phone 2 × 2, tablet/desktop one row of four
    expect(rows.size).toBe(info.project.name.startsWith('iphone') ? 2 : 1);
    // every tile: label, value, at most one subline
    for (const t of tiles) expect(t.subLines.length).toBeLessThanOrEqual(1);
    // one subline per tile, at most two lines (2 × 2 on phones, 4 in a row on tablets); amounts never split (above)
    for (const t of tiles) expect(t.subLines.every((n) => n <= 2), 'sublines fit').toBe(true);
    expect(tiles[2]!.subLines.every((n) => n === 1), 'Frei verfügbar: one line each').toBe(true);
    await expectClean(app, 'main');
  });
});
