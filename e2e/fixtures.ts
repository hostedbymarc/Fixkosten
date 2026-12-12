import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test as base, expect, type Browser, type BrowserType, type Locator, type Page } from '@playwright/test';
import { ImportWatchdog, instrumentIndexedDB, WATCHDOG_MS } from './import-watchdog';

/**
 * A fresh browser process for every spec file (not only a fresh context): the worker's `browser`
 * is a stand-in that launches a new browser the first time a test of another file asks for a
 * context, and closes the one before. Launch options, tracing and the context options of the
 * config apply as with Playwright's own `browser` fixture (same `playwright` instance).
 */
class BrowserPerFile {
  private current: Browser | null = null;
  private file: string | null = null;
  readonly launches: string[] = [];
  readonly proxy: Browser;

  constructor(private readonly type: BrowserType) {
    const forFile = async () => {
      const file = base.info().file;
      if (!this.current || this.file !== file) {
        const old = this.current;
        this.current = null;
        if (old) await old.close({ reason: 'next spec file: fresh browser' });
        this.current = await this.type.launch();
        this.file = file;
        this.launches.push(file);
      }
      return this.current;
    };
    this.proxy = new Proxy({} as Browser, {
      get: (_, prop) => {
        if (prop === 'newContext' || prop === 'newPage') {
          return async (...args: unknown[]) => {
            const b = await forFile();
            return (b[prop] as (...a: unknown[]) => unknown).apply(b, args);
          };
        }
        if (!this.current) {
          // before the first context of a test (e.g. browserType(), version()): launch for this file
          if (prop === 'browserType') return () => this.type;
          if (prop === 'then') return undefined;
          // Playwright's context fixture looks for connect headers first (none: launched locally)
          if (prop === '_connection') return { headers: undefined };
        }
        const target = this.current as unknown as Record<string | symbol, unknown> | null;
        if (!target) throw new Error(`browser.${String(prop)} before the first context of this spec file`);
        const value = target[prop];
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    });
  }

  async close() {
    await this.current?.close({ reason: 'Test ended.' });
    this.current = null;
  }
}

/** Seed state is October 2026; freeze "today" to 05.10.2026. */
export const TODAY = new Date('2026-10-05T10:00:00+02:00');
export const FIXTURE = 'tests/fixtures/seed.json';

/**
 * Lade-Animation over: the splash is gone and the entrance of the current screen has finished
 * (a lazy screen first replaces its skeleton). Nothing is moving or fading any more afterwards.
 */
export async function appSettled(page: Page) {
  await expect(page.locator('#splash')).toHaveCount(0);
  // the current screen has come in (a lazy screen only after its skeleton)
  const [route, supported] = await page.evaluate(() => [location.hash.replace(/^#\/?/, '') || 'monat', document.documentElement.hasAttribute('data-entrance')] as const);
  if (supported) await expect(page.locator(`main[data-screen="${route}"]`)).toHaveCount(1);
  await expect(page.locator('main [data-testid="skeleton"]')).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            void Promise.all(
              document
                .getAnimations()
                .filter((a) => a.id === 'entrance')
                .map((a) => a.finished),
            )
              // Analyse: the bars grow once the cards have arrived
              .then(() => Promise.all(document.getAnimations().filter((a) => a.id === 'bar-grow').map((a) => a.finished)))
              .then(() => resolve()),
          ),
        ),
      ),
  );
}

/**
 * „heute“ moves on (local clock) and the app is opened again: it shows that month. Used where a month
 * has to be over, e.g. for the banner „Offen aus …“ (only months before today).
 */
export async function setToday(page: Page, date: Date) {
  await page.clock.setFixedTime(date);
  await page.reload();
  await appSettled(page);
  await expandAll(page);
}

/**
 * Opens every collapsed category of the shown month (fully paid ones start collapsed). Tests that
 * work with single rows call it; collapse by status itself is tested in aktiver-monat.spec.ts.
 */
export async function expandAll(page: Page) {
  // the shown tab only (tabs visited before stay in main, hidden)
  const collapsed = page.locator('main > :not([data-tab-hidden]) [data-testid="category-group"][data-collapsed="true"] [data-testid="group-toggle"]');
  // one card per attempt; a click lost during the entrance animation is simply repeated
  await expect(async () => {
    if ((await collapsed.count()) > 0) await collapsed.first().click({ timeout: 2000 });
    await expect(collapsed).toHaveCount(0, { timeout: 500 });
  }).toPass({ intervals: [100, 250], timeout: 20000 });
  // the blur budget (src/lib/glassBudget.ts) follows the scroll in the frame after the scroll event,
  // which WebKit dispatches later than Chromium (or not at all when the page already was at the top):
  // a scroll event of our own makes the budget catch up now, then two frames
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  // leave no hover behind (it would show up in later screenshots)
  await page.mouse.move(0, 0);
}

/** 05.11.2026: October is over. */
export const NOV_5 = new Date('2026-11-05T10:00:00+01:00');

/** First start on an empty database → import the fixture through the setup dialog. */
export async function importFixture(page: Page) {
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles(FIXTURE);
  await expect(page.getByTestId('hero')).toBeVisible();
  await appSettled(page);
}

interface RetryClaim {
  testId: string;
  title: string;
  project: string;
  signature: unknown;
  docsCopy: string | null;
  at: string;
}

/** One file per run (Playwright empties the output folder at the start of a run). */
const claimFile = (outputDir: string) => join(outputDir, 'env-hang-retry.json');

/** Claims the run's one retry (atomic across workers: the file is created exclusively). */
function claimRetry(outputDir: string, claim: RetryClaim): boolean {
  try {
    const fd = openSync(claimFile(outputDir), 'wx');
    writeSync(fd, JSON.stringify(claim, null, 2));
    closeSync(fd);
    return true;
  } catch {
    return false;
  }
}

function readClaim(outputDir: string): RetryClaim | null {
  try {
    return JSON.parse(readFileSync(claimFile(outputDir), 'utf8')) as RetryClaim;
  } catch {
    return null;
  }
}

export const test = base.extend<
  {
    app: Page;
    fresh: Page;
    importWatchdog: ImportWatchdog;
    importWatchdogEnabled: boolean;
    importWatchdogDocsDir: string | null;
    envHangRetry: boolean;
    envHangRetryGate: void;
  },
  { freshBrowserPerFile: boolean }
>({
  /** playwright.config.ts: a fresh browser process per spec file (FRESH_BROWSER=0 switches it off for measuring) */
  freshBrowserPerFile: [process.env.FRESH_BROWSER !== '0', { option: true, scope: 'worker' }],
  browser: [
    async ({ playwright, browserName, freshBrowserPerFile }, use) => {
      const type = playwright[browserName];
      if (!freshBrowserPerFile) {
        const browser = await type.launch();
        await use(browser);
        await browser.close({ reason: 'Test ended.' });
        return;
      }
      const perFile = new BrowserPerFile(type);
      await use(perFile.proxy);
      await perFile.close();
    },
    { scope: 'worker', timeout: 0 },
  ],
  /** The harness switches the watchdog off: it records each iteration itself. */
  importWatchdogEnabled: [true, { option: true }],
  /** where a real hang is copied to (the watchdog test points it into its own output folder) */
  importWatchdogDocsDir: [resolve('docs/diagnose/import-hang'), { option: true }],
  /** The watchdog's own tests provoke hangs with the signature on purpose: they never claim the retry. */
  envHangRetry: [true, { option: true }],
  /**
   * The one retry of a run (playwright.config.ts: retries 1) is only for the hang whose signature
   * environmentHangSignature() confirmed by machine (Chromium stuck inside itself, not our code):
   * any other retry fails at once, so every other failure stays red. The retry runs in a new
   * worker, i.e. a fresh browser process.
   */
  envHangRetryGate: [
    async ({}, use, testInfo) => {
      const passedMark = join(testInfo.project.outputDir, 'env-hang-passed', createHash('sha1').update(testInfo.testId).digest('hex'));
      if (testInfo.retry > 0) {
        const claim = readClaim(testInfo.project.outputDir);
        // a serial group is retried as a whole: a test that already passed may run again (it hides nothing)
        if (claim?.testId !== testInfo.testId && !existsSync(passedMark)) {
          throw new Error(
            `kein Retry: nur ein Import-Hänger mit der Umgebungs-Signatur (committed, Debugger.pause-Timeout, 0 Renderer-Trace-Events) wird einmal je Lauf wiederholt${claim ? ` (das Kontingent dieses Laufs hat ${claim.title} [${claim.project}])` : ''}`,
          );
        }
        if (claim?.testId === testInfo.testId) console.log(`[env-hang-retry] Wiederholung im frischen Browser: ${claim.title} [${claim.project}]`);
      }
      await use();
      if (testInfo.retry === 0 && testInfo.status === 'passed') {
        mkdirSync(dirname(passedMark), { recursive: true });
        writeFileSync(passedMark, testInfo.titlePath.join(' › '));
      }
    },
    { auto: true },
  ],
  /**
   * Every import in every test (e2e/import-watchdog.ts): hero not there WATCHDOG_MS after the start
   * → dumps under `import-hang/` in the test's output folder, then the test fails.
   */
  importWatchdog: [
    async ({ page, context, browser, importWatchdogEnabled, importWatchdogDocsDir, envHangRetry }, use, testInfo) => {
      if (!importWatchdogEnabled) {
        await use(null as unknown as ImportWatchdog);
        return;
      }
      await context.addInitScript(instrumentIndexedDB);
      const watchdog = new ImportWatchdog(page, context, browser, testInfo.outputPath('import-hang'), {
        mapsDir: 'dist-e2e',
        docsDir: importWatchdogDocsDir,
        project: testInfo.project.name,
      });
      await watchdog.start();
      await use(watchdog);
      const hangs = await watchdog.finish();
      for (const hang of hangs) {
        await testInfo.attach('import-hang', { path: join(hang.dir, 'report.json'), contentType: 'application/json' });
      }
      if (hangs.length) {
        const r = (hangs[0]?.report ?? {}) as { lastStep?: string; mainThread?: { answered: boolean }; signature?: { matches: boolean }; docsCopy?: string };
        let retry = '';
        if (r.signature?.matches) {
          if (!envHangRetry) retry = ' [Umgebungs-Signatur; Watchdog-Test: kein Retry]';
          else if (testInfo.retry > 0) retry = ' [Umgebungs-Signatur, schon die Wiederholung: rot]';
          else if (claimRetry(testInfo.project.outputDir, { testId: testInfo.testId, title: testInfo.titlePath.join(' › '), project: testInfo.project.name, signature: r.signature, docsCopy: r.docsCopy ?? null, at: new Date().toISOString() })) {
            retry = ' [Umgebungs-Signatur maschinell bestätigt: einmaliger Retry im frischen Browser freigegeben]';
            console.log(`[env-hang-retry] Signatur bestätigt, Retry freigegeben: ${testInfo.titlePath.join(' › ')} [${testInfo.project.name}] ${JSON.stringify(r.signature)}`);
          } else retry = ' [Umgebungs-Signatur, aber das Retry-Kontingent dieses Laufs ist verbraucht: rot]';
        }
        throw new Error(
          `Import-Hänger: Hero ${WATCHDOG_MS / 1000} s nach dem Import nicht sichtbar (letzter Schritt: ${r.lastStep}, Haupt-Thread antwortet: ${r.mainThread?.answered ?? 'unbekannt'}).${retry} Dumps: ${hangs.map((h) => h.dir).join(', ')}`,
        );
      }
    },
    // the dumps take up to ~25 s (CDP, trace) plus up to 35 s (CPU sample, gdb), on top of the
    // 10 s an unfinished import still gets
    { auto: true, timeout: 120_000 },
  ],
  /** App with the fixture imported (October 2026). */
  app: async ({ page }, use) => {
    await page.clock.setFixedTime(TODAY);
    await page.goto('/');
    await importFixture(page);
    await expandAll(page);
    await use(page);
  },
  /** App on an empty database, before any setup. */
  fresh: async ({ page }, use) => {
    await page.clock.setFixedTime(TODAY);
    await page.goto('/');
    await expect(page.locator('#splash')).toHaveCount(0);
    await use(page);
  },
});

export { expect };

/** Normalises Intl's no-break spaces for text assertions. */
export function eur(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s\\u00a0]'));
}

export function isSidebarLayout(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

/** Outside the tabs visited before (they stay in main, hidden); sheets and toasts sit outside main and count. */
export const SHOWN = ':not([data-tab-hidden] *)';

/** Narrows a page-wide locator to what the shown tab (plus sheets, toasts, navigation) contains. */
export function shown(locator: Locator): Locator {
  return locator.and(locator.page().locator(SHOWN));
}

export function row(page: Page, positionId: string) {
  return page.locator(`[data-position="${positionId}"]${SHOWN}`);
}

/**
 * tests-stabil: the top bottom sheet stands still – it has slid in (no `data-animating`) and has taken the focus
 * (BottomSheet focuses its panel in an effect after the first paint). A fill() or click before that can lose its
 * text to the panel or hit the backdrop of a sheet still moving.
 */
export async function sheetSettled(page: Page) {
  const sheet = page.getByTestId('bottom-sheet').last();
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toHaveAttribute('data-animating', '');
  await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
}

/** Opens the details sheet of a position row and waits until it stands still. */
export async function openDetails(page: Page, positionId: string) {
  await row(page, positionId).getByRole('button', { name: /Details/ }).click();
  await sheetSettled(page);
}

/**
 * tests-stabil: the page stands still – instead of a fixed wait. Fonts are loaded, every finite animation and
 * transition (not the slow ambient drift, nothing endless) has finished – also ones a finished one starts – and
 * two frames have been painted after that.
 */
export async function settled(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (let round = 0; round < 20; round++) {
      const moving = document
        .getAnimations()
        .filter((a) => a.id !== 'ambient' && (a.pending || a.playState === 'running') && a.effect?.getComputedTiming().iterations !== Infinity);
      if (!moving.length) break;
      await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
    }
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

/** Resolves once all CSS animations inside the element have finished. */
export async function animationsDone(page: Page, testId: string) {
  await page
    .getByTestId(testId)
    .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
}

export async function goTo(page: Page, route: 'monat' | 'positionen' | 'analyse' | 'einstellungen') {
  await page.goto(`/#/${route}`);
  await appSettled(page);
}

/** Touch swipe made of real PointerEvents (Chromium has no native touch-move API in Playwright). */
export async function touchSwipe(page: Page, target: ReturnType<Page['locator']>, dx: number, dy = 0) {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width * 0.8;
  const y = box.y + box.height / 2;
  const base = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0 };
  await target.dispatchEvent('pointerdown', { ...base, clientX: x, clientY: y, buttons: 1 });
  for (let i = 1; i <= 10; i++) {
    await target.dispatchEvent('pointermove', { ...base, clientX: x + (dx * i) / 10, clientY: y + (dy * i) / 10, buttons: 1 });
  }
  await target.dispatchEvent('pointerup', { ...base, clientX: x + dx, clientY: y + dy, buttons: 0 });
  await settled(page);
}

/**
 * Opens an ⓘ (InfoTip): tap on touch projects, hover on desktop. Returns the open popover.
 * Explanations live in these tooltips, not as visible text below a field.
 */
export async function openInfo(page: Page, button: Locator): Promise<Locator> {
  const pop = page.getByRole('tooltip');
  // a tap or hover during a sheet's slide-in can miss the moving button: trigger again only if nothing opened
  await expect(async () => {
    if (!(await pop.isVisible())) {
      if (isTouchProject()) await button.tap();
      else {
        // a second hover on the same spot fires no pointerenter: leave first, then come back
        await page.mouse.move(0, 0);
        await button.hover();
      }
    }
    await expect(pop).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 8000 });
  return pop;
}

/** Touch projects (iPhone, iPad) archive by swiping; desktop uses the ⋯ menu. */
export function isTouchProject(): boolean {
  return base.info().project.name !== 'desktop';
}

/**
 * Checks a radio by tapping it. WebKit on mobile now and then drops a synthesized tap
 * (“did not change its state”): tap again until it is checked – a radio that never checks still fails.
 */
export async function checkRadio(radio: Locator) {
  await expect(async () => {
    if (!(await radio.isChecked())) await radio.click();
    await expect(radio).toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
}

/**
 * Right after the first setup „So funktioniert Erbse“ opens by itself (walkthrough): close it, so a test
 * about something else goes on. A later setup does not open it: then nothing happens (waits up to 3 s).
 */
export async function closeWalkthrough(page: Page) {
  const walk = page.getByTestId('walkthrough');
  try {
    await walk.waitFor({ state: 'visible', timeout: 3000 });
  } catch {
    return;
  }
  await expect(page.getByTestId('bottom-sheet').last()).not.toHaveAttribute('data-animating', '');
  await page.keyboard.press('Escape');
  await expect(walk).toHaveCount(0);
}

/**
 * Closes „Dein Plan“ with Esc. An Esc right while the sheet takes the focus can get lost (WebKit): it is
 * pressed again until the sheet is gone.
 */
export async function closePlan(page: Page) {
  await expect(async () => {
    if ((await page.getByTestId('plan-sheet').count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId('plan-sheet')).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

/**
 * plan-drei-antworten: „Wie wird angespart?“ is folded – opens it (the mode segments and „Einzelne Zahlungen
 * anpassen ›“). With `editor`, the editor of the single payments too.
 */
export async function openPlanHow(page: Page, { editor = false } = {}) {
  const how = page.getByTestId('plan-how-toggle');
  if ((await how.getAttribute('aria-expanded')) !== 'true') await how.click();
  await expect(how).toHaveAttribute('aria-expanded', 'true');
  if (!editor) return;
  const open = page.getByTestId('plan-payments-open');
  if ((await open.getAttribute('aria-expanded')) !== 'true') await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
}

/**
 * „Fixkosten einplanen“ (monat-verdichtet): after „Aktivieren“ the card „Dein Monat“ asks for the setup
 * first. This answers every question (own account, € 10.000 set aside, standing order running); the setup
 * closes and „Dein Plan“ opens with the recommendation – closed here, so the card shows the month.
 */
export async function setUpKonto(page: Page, balance = '10000') {
  await expect(page.getByTestId('dein-monat')).toHaveAttribute('data-state', 'setup');
  await page.getByTestId('dein-monat-setup').click();
  // a tap while the sheet slides in can land on the scrim and close it: wait until it rests
  await expect(page.getByTestId('bottom-sheet')).toBeVisible();
  await expect(page.getByTestId('bottom-sheet')).not.toHaveAttribute('data-animating', '');
  await page.getByTestId('konto-setup-account-yes').click();
  await page.getByTestId('konto-setup-balance').fill(balance);
  await page.getByTestId('konto-setup-next').click();
  await page.getByTestId('konto-setup-order-yes').click();
  await expect(page.getByTestId('konto-setup')).toHaveCount(0);
  await expect(page.getByTestId('plan-sheet')).toBeVisible();
  await expect(page.getByTestId('bottom-sheet').last()).not.toHaveAttribute('data-animating', '');
  // an Esc right while the sheet takes the focus can get lost (WebKit): pressed again until it is closed
  await expect(async () => {
    if ((await page.getByTestId('plan-sheet').count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId('plan-sheet')).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
  await expect(page.getByTestId('dein-monat')).not.toHaveAttribute('data-state', 'setup');
}

/**
 * aufraeumen-1, D: the Spielgeld lives in the settings only („Spielgeld pro Monat“) – „Dein Plan“ has no field for it
 * any more. Closes „Dein Plan“ if open, sets the amount there ('' = off) and comes back to the screen it came from.
 */
export async function setSpielgeldSetting(page: Page, amount: string) {
  if ((await page.getByTestId('plan-sheet').count()) > 0) await closePlan(page);
  const back = await page.evaluate(() => location.hash || '#/');
  await page.evaluate(() => {
    location.hash = '#/einstellungen';
  });
  const field = page.getByTestId('konto-spielgeld');
  await field.scrollIntoViewIfNeeded();
  await field.fill(amount);
  await settled(page);
  await page.evaluate((hash) => {
    location.hash = hash;
  }, back);
  await appSettled(page);
}

/**
 * aufraeumen-2, P / verteilen-sheet, W: opens „Ziel & Regel“ (goal and rule) and „Korrigieren“ (the field „Aktueller
 * Stand“) in „Dein Polster“, if closed.
 */
export async function openPolsterFold(page: Page) {
  const fold = page.getByTestId('polster-fold');
  if ((await fold.getAttribute('data-open')) === null) await page.getByTestId('polster-fold-toggle').click();
  await expect(fold).toHaveAttribute('data-open', '');
  const correct = page.getByTestId('polster-correct');
  if ((await correct.getAttribute('aria-expanded')) !== 'true') await correct.click();
  await expect(page.getByTestId('polster-balance-input')).toBeVisible();
}

/** verteilen-sheet: the chip of the month card opens „{Monat}-Überschuss“. */
export async function openVerteilen(page: Page, tap?: (l: Locator) => Promise<void>) {
  const chip = page.getByTestId('dein-monat-chip');
  await (tap ? tap(chip) : chip.click());
  await expect(page.getByTestId('verteilen-sheet')).toBeVisible();
  await sheetSettled(page);
}

/** verteilen-sheet, R: ticks the rows (if not ticked), „{n} buchen“, then each shows „✓ Gebucht“. */
export async function bookRows(page: Page, keys: ('reserve' | 'cushion' | 'invested')[], tap?: (l: Locator) => Promise<void>) {
  const press = (l: Locator) => (tap ? tap(l) : l.click());
  for (const key of keys) {
    const tick = page.getByTestId(`verteilen-${key}-tick`);
    if ((await tick.getAttribute('aria-checked')) !== 'true') await press(tick);
    await expect(tick).toHaveAttribute('aria-checked', 'true');
  }
  await press(page.getByTestId('verteilen-confirm'));
  for (const key of keys) await expect(page.getByTestId(`verteilen-${key}`)).toHaveAttribute('data-booked', '');
}

/** aufraeumen-2, K: the row „Rücklage“ of „{Monat}-Überschuss“ set to 0 (if it is there) – the Polster then takes its rule's amount */
export async function zeroReserve(page: Page) {
  const row = page.getByTestId('verteilen-reserve');
  if ((await row.count()) === 0) return;
  await page.getByTestId('verteilen-reserve-input').fill('0');
  await expect(row).toHaveAttribute('data-cents', '0');
}
