import { readFileSync } from 'node:fs';
import { FIXTURE, eur, expect, goTo, isSidebarLayout, test } from './fixtures';

const seed = readFileSync(FIXTURE);

test.describe('Rebrand „Erbse“: Daten bleiben', () => {
  for (const name of ['fixkosten-2026-10-01.json', 'fixkosten-export-2026-09-30.json', 'erbse-backup-2026-10-08.json']) {
    test(`import of ${name} works (file name does not matter, format stays)`, async ({ fresh }) => {
      await fresh.getByTestId('import-file').setInputFiles({ name, mimeType: 'application/json', buffer: seed });
      await expect(fresh.getByTestId('hero-paid')).toHaveText(eur('€ 3.368'));
      // same IndexedDB as before the rename
      const names = await fresh.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
      expect(names).toContain('fixkosten');
      expect(names).not.toContain('erbse');
    });
  }

  test('export keeps the backup format, only the file name is new', async ({ app }) => {
    await goTo(app, 'einstellungen');
    const [download] = await Promise.all([
      app.waitForEvent('download'),
      app.getByRole('button', { name: 'Sicherung exportieren' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^erbse-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const json = JSON.parse(readFileSync((await download.path())!, 'utf8'));
    expect(json).toMatchObject({ format: 'fixkosten-backup', schemaVersion: 6 });
  });
});

test.describe('Rebrand „Erbse“: Name und Icons', () => {
  test('title, home-screen title, manifest and theme colour', async ({ app }) => {
    await expect(app).toHaveTitle('Erbse');
    await expect(app.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Erbse');
    // status bar = page top (sprint top-fade): theme-color is the base colour of the active theme
    const base = await app.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nebel-base').trim());
    await expect(app.locator('meta[name="theme-color"]')).toHaveCount(2);
    for (const meta of await app.locator('meta[name="theme-color"]').all()) await expect(meta).toHaveAttribute('content', base);
    const manifest = await (await app.request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ name: 'Erbse', short_name: 'Erbse', start_url: '/', theme_color: '#5A7A2E', background_color: '#F4F5F1' });
    for (const icon of [...manifest.icons.map((i: { src: string }) => i.src), '/apple-touch-icon.png', '/favicon.svg']) {
      expect((await app.request.get(icon)).status(), icon).toBe(200);
    }
  });

  test('sidebar head: the three overlapping peas of the app icon, flat, labelled „Erbse“, no square, no word mark', async ({ app }) => {
    test.skip(!isSidebarLayout(app), 'sidebar only from 1024 px');
    const mark = app.getByTestId('sidebar').getByTestId('logo');
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveAttribute('aria-label', 'Erbse');
    await expect(mark.locator('rect')).toHaveCount(0);
    await expect(app.getByTestId('sidebar').getByText('Erbse', { exact: true })).toHaveCount(0);
    // the icon's geometry: r 3.4 at cx 9 / 14 / 19 (they overlap: 5 < 2 × 3.4), opacity 100 / 85 / 70 %
    const circles = await mark.locator('circle').evaluateAll((els) =>
      els.map((e) => ({ cx: e.getAttribute('cx'), r: e.getAttribute('r'), opacity: getComputedStyle(e).opacity, fill: getComputedStyle(e).fill, filter: getComputedStyle(e).filter })),
    );
    expect(circles.map((c) => [c.cx, c.r, c.opacity])).toEqual([
      ['9', '3.4', '1'],
      ['14', '3.4', '0.85'],
      ['19', '3.4', '0.7'],
    ]);
    // flat: one colour, no gradient, no filter or shadow; the colour is the token --c-mark (brand, lighter in dark mode)
    const mk = await app.evaluate(() => `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--c-mark').trim().replace(/ /g, ', ')})`);
    for (const c of circles) {
      expect(c.filter).toBe('none');
      expect(c.fill).toBe(mk);
    }
    expect(await mark.evaluate((el) => getComputedStyle(el).filter + getComputedStyle(el).boxShadow)).toBe('nonenone');
  });

  test('glass surfaces fall back to opaque with reduced transparency', async ({ app, browserName }) => {
    // redesign-1-grundlook: test:voll runs every spec in WebKit too; the emulation needs CDP (Chromium only)
    test.skip(browserName !== 'chromium', 'prefers-reduced-transparency nur per CDP (Chromium)');
    const cdp = await app.context().newCDPSession(app);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    // Luxe 2: the cards are the glass (the hero is an opaque gradient tile)
    const card = app.locator('[data-testid="category-group"]').first();
    await expect(card).toHaveCSS('backdrop-filter', 'none');
    await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  });
});
