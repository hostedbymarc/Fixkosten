import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { animationsDone, appSettled, bookRows, expect, openVerteilen, settled, test } from './fixtures';
import { DEC_TODAY, polsterBackup } from './quelle';

// verteilen-sheet (Screens 17 and 18). The December case (tests/fixtures/quelle.ts, „Gleichmäßig“, invented) with
// salary 7.715,00 and a Polster of 19.423,12 of 20.000,00 (rule „Alles“):
// - chip „Verteilen ›“ → own sheet „Dezember-Überschuss“, nothing ticked, „Haken setzen, was du überwiesen hast“ disabled (R; redesign-1-grundlook C4)
// - Rücklage field 500 → row ticked → „1 buchen“ → Topf +500, Polster unchanged, Investiert 2.515,31 (R, golden; fix-investiert-rest)
// - Rücklage 1.255,19 (typed; the proposal is 627,59 since fix-ruecklage-vorschlag) + Polster 576,88 → Topf 2.257,00,
//   Polster 20.000,00, Übrig 2.337,00 (golden); Rückgängig per row (S)
// - „Dein Polster“: no Verteilen block, the order, „Korrigieren“ opens the Stand (V, W)
// - Verlauf: „Eintrag löschen“ with question and toast; start can't be deleted (X); „− Entnehmen“ not vom Gehalt (Y)
// - all rows booked → chip „✓ Verteilt“ (T); desktop: Space on the tick, Tab order, visible focus ring
//   (feinschliff-verteilen-konfetti: no ⓘ at the Rücklage any more)
// iPhone SE, iPhone 15, iPhone Pro Max, iPad portrait/landscape, desktop 1440 × light/dark; screenshots to
// docs/screenshots/verteilen-sheet/.

const DIR = 'docs/screenshots/verteilen-sheet';
mkdirSync(DIR, { recursive: true });

const VIEWPORTS = {
  'iphone-se': { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  'iphone-15': { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'iphone-pro-max': { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  'ipad-portrait': { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'ipad-landscape': { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: false, hasTouch: true },
  'desktop-1440': { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

const data = async (l: Locator) => Number(await l.getAttribute('data-cents'));
/** the pot covers everything up to the horizon: „Bis {Monat} alles da“ shows no amount (Board 20) */
const ALL = -1;
const cents = (text: string) => Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);
const centsOf = async (l: Locator) => cents((await l.textContent())!);
type Tap = (l: Locator) => Promise<void>;

async function importPolster(page: Page) {
  await page.clock.setFixedTime(DEC_TODAY);
  await page.goto('/');
  await expect(page.getByTestId('setup-dialog')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(polsterBackup())) });
  await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
  await appSettled(page);
}

async function shot(page: Page, name: string, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await settled(page);
  await target.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 78 });
}

async function sheetOpen(page: Page, testId: string) {
  await expect(page.getByTestId(testId)).toBeVisible();
  await animationsDone(page, 'bottom-sheet');
}

async function closeSheet(page: Page, testId: string) {
  await expect(async () => {
    if ((await page.getByTestId(testId).count()) > 0) await page.keyboard.press('Escape');
    await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ intervals: [200, 500], timeout: 10000 });
}

for (const [vp, use] of Object.entries(VIEWPORTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    const tag = `${vp}-${scheme === 'light' ? 'hell' : 'dunkel'}`;
    test.describe(`Verteilen-Sheet · ${vp} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'eigene Viewports, läuft im Projekt desktop'));
      test.setTimeout(300_000);
      const tap: Tap = (l) => (use.hasTouch ? l.tap() : l.click());

      test('Überschuss-Sheet: nichts angehakt, 1 buchen, Rückgängig je Zeile; Polster ohne Verteilen; Korrigieren; Eintrag löschen', async ({ page }) => {
        await importPolster(page);
        const card = page.getByTestId('dein-monat');
        const chip = card.getByTestId('dein-monat-chip');
        // redesign-2-grafiken: the Überschuss stands in the middle of the half circle
        const left = () => centsOf(card.getByTestId('dein-monat-free-value'));
        const topf = async () => {
          await tap(page.getByTestId('next-salary'));
          await sheetOpen(page, 'plan-sheet');
          // aufraeumen-3 (Board 20): the pot as „vorhanden“ in the legend; when it covers everything, only „alles da“
          // (no amount any more) – ALL then
          await expect(page.locator('[data-testid=plan-legend-row][data-key=have], [data-testid=plan-have-state][data-state=all]').first()).toBeVisible();
          const v = (await page.locator('[data-testid=plan-have-state][data-state=all]').count()) ? ALL : await data(page.locator('[data-testid=plan-legend-row][data-key=have]'));
          await closeSheet(page, 'plan-sheet');
          return v;
        };
        const polster = () => centsOf(page.getByTestId('polster-card-balance'));
        const look = async () => ({ left: await left(), topf: await topf(), polster: await polster() });
        const row = (k: string) => page.getByTestId(`verteilen-${k}`);
        const tick = (k: string) => page.getByTestId(`verteilen-${k}-tick`);
        const confirm = page.getByTestId('verteilen-confirm');

        // ── Golden start: Übrig 3.592,19 · Topf 1.001,81 · Polster 19.423,12
        expect(await look()).toEqual({ left: 359219, topf: 100181, polster: 1942312 });
        await expect(chip).toHaveAttribute('data-kind', 'split');
        await expect(chip).toHaveText('Überschuss verteilen');

        // ── Q/R: chip → own sheet; nothing ticked, the button disabled
        await openVerteilen(page, tap);
        await expect(page.getByTestId('bottom-sheet').getByRole('heading', { level: 2 })).toHaveText('Dezember-Überschuss');
        await expect(page.getByTestId('verteilen-surplus')).toHaveText(/^€\s3\.592,19$/);
        await expect(page.getByTestId('verteilen-bar')).toBeVisible();
        expect(await data(row('reserve'))).toBe(62759);
        expect(await data(row('cushion'))).toBe(57688);
        // fix-investiert-rest: Investiert is the rest of the proposal, ticks aside
        expect(await data(row('invested'))).toBe(238772);
        for (const k of ['reserve', 'cushion', 'invested']) {
          await expect(tick(k)).toHaveAttribute('aria-checked', 'false');
          const box = (await tick(k).boundingBox())!;
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
        await expect(page.getByTestId('verteilen-invested-input')).toHaveCount(0);
        await expect(confirm).toBeDisabled();
        await expect(confirm).toHaveText('Haken setzen, was du überwiesen hast');
        await shot(page, `${tag}-1-leer`, page.getByTestId('bottom-sheet'));

        // Desktop: Space on the tick, Tab order tick → field → next row → button, visible focus ring
        if (!use.hasTouch) {
          await tick('reserve').focus();
          await page.keyboard.press('Space');
          await expect(tick('reserve')).toHaveAttribute('aria-checked', 'true');
          await expect(confirm).toHaveText('1 buchen');
          await page.keyboard.press('Space');
          await expect(tick('reserve')).toHaveAttribute('aria-checked', 'false');
          const ring = await tick('reserve').evaluate((el) => {
            const s = getComputedStyle(el);
            return s.outlineStyle !== 'none' || (s.boxShadow !== 'none' && s.boxShadow !== '');
          });
          expect(ring).toBe(true);
          // ticked again, so „1 buchen“ is reachable by Tab
          await page.keyboard.press('Space');
          await expect(confirm).toBeEnabled();
          const order: string[] = [];
          for (let i = 0; i < 12 && !order.includes('verteilen-confirm'); i++) {
            await page.keyboard.press('Tab');
            order.push((await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName)) ?? '');
          }
          const at = (id: string) => order.indexOf(id);
          expect(at('verteilen-reserve-input')).toBeGreaterThanOrEqual(0);
          expect(at('verteilen-reserve-input')).toBeLessThan(at('verteilen-cushion-tick'));
          expect(at('verteilen-cushion-tick')).toBeLessThan(at('verteilen-cushion-input'));
          expect(at('verteilen-cushion-input')).toBeLessThan(at('verteilen-invested-tick'));
          expect(at('verteilen-invested-tick')).toBeLessThan(at('verteilen-confirm'));
        }

        // ── R: Rücklage field 500 → row ticked → „1 buchen“; Investiert 2.515,31 (3.592,19 − 500,00 − 576,88)
        await page.getByTestId('verteilen-reserve-input').fill('500');
        await expect(tick('reserve')).toHaveAttribute('aria-checked', 'true');
        await expect(confirm).toHaveText('1 buchen');
        await expect(confirm).toBeEnabled();
        await expect(row('invested')).toHaveAttribute('data-cents', '251531');
        await shot(page, `${tag}-2-angehakt`, page.getByTestId('bottom-sheet'));
        await tap(confirm);
        await expect(row('reserve')).toHaveAttribute('data-booked', '');
        await expect(page.getByTestId('verteilen-reserve-amount')).toHaveText(/^€\s500$/);
        await expect(page.getByTestId('verteilen-reserve-booked')).toHaveText('Gebucht');
        await expect(tick('reserve')).toBeDisabled();
        await expect(row('cushion')).not.toHaveAttribute('data-booked', '');
        await expect(row('invested')).toHaveAttribute('data-cents', '251531');
        await expect(confirm).toHaveText('Haken setzen, was du überwiesen hast');
        await shot(page, `${tag}-3-gebucht`, page.getByTestId('bottom-sheet'));
        await closeSheet(page, 'verteilen-sheet');
        // golden: Topf 1.501,81 · Polster unchanged · Übrig 3.092,19
        expect(await look()).toEqual({ left: 309219, topf: 150181, polster: 1942312 });
        await expect(chip).toHaveAttribute('data-kind', 'split');

        // ── S: undo the Rücklage, then Rücklage 1.255,19 + Polster 576,88
        await openVerteilen(page, tap);
        await tap(page.getByTestId('verteilen-reserve-undo'));
        await expect(row('reserve')).not.toHaveAttribute('data-booked', '');
        // the proposal again (627,59); the golden booking below with 1.255,19 typed
        await expect(row('reserve')).toHaveAttribute('data-cents', '62759');
        await page.getByTestId('verteilen-reserve-input').fill('1255,19');
        await bookRows(page, ['reserve', 'cushion'], tap);
        await expect(page.getByTestId('verteilen-cushion-amount')).toHaveText(/^€\s576,88$/);
        await expect(row('invested')).toHaveAttribute('data-cents', '176012');
        await closeSheet(page, 'verteilen-sheet');
        // golden: Topf 2.257,00 (the sheet: „alles da“) · Polster 20.000,00 · Übrig 2.337,00
        expect(await look()).toEqual({ left: 233700, topf: ALL, polster: 2000000 });

        // only the Polster back: Polster 19.423,12, Topf stays 2.257,00
        await openVerteilen(page, tap);
        await tap(page.getByTestId('verteilen-cushion-undo'));
        await expect(row('cushion')).not.toHaveAttribute('data-booked', '');
        await expect(row('reserve')).toHaveAttribute('data-booked', '');
        await closeSheet(page, 'verteilen-sheet');
        const undone = await look();
        expect(undone.polster).toBe(1942312);
        expect(undone.topf).toBe(ALL);

        // ── V/W: „Dein Polster“ – no Verteilen block; the order; „Korrigieren“ opens the Stand
        await tap(page.getByTestId('polster-card-open'));
        await sheetOpen(page, 'polster-sheet');
        const sheet = page.getByTestId('bottom-sheet');
        await expect(page.getByTestId('verteilen')).toHaveCount(0);
        // aufraeumen-3 (Board 21): the rule line names the Überschuss; no way to distribute it here
        await expect(sheet.getByRole('button', { name: /Überschuss|Verteilen/ })).toHaveCount(0);
        const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
        // aufraeumen-3 (Board 21): „Reicht für …“ sits in the goal card
        const ids = ['polster-goal-card', 'polster-pays', 'polster-moves', 'polster-fold', 'polster-history'];
        const ys = [];
        for (const id of ids) ys.push(await y(id));
        expect(ys).toEqual([...ys].sort((a, b) => a - b));
        await expect(page.getByTestId('polster-fold-summary')).toHaveText('Überschuss geht ganz in den Polster.');
        const correct = page.getByTestId('polster-correct');
        await expect(correct).toHaveText('Stand korrigieren');
        await expect(correct).toHaveAttribute('aria-expanded', 'false');
        await expect(page.getByTestId('polster-balance-input')).toHaveCount(0);
        await tap(correct);
        await expect(correct).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByTestId('polster-balance-input')).toBeVisible();
        await tap(correct);
        await expect(page.getByTestId('polster-balance-input')).toHaveCount(0);
        await page.getByTestId('polster-goal-card').scrollIntoViewIfNeeded();
        await shot(page, `${tag}-4-polster`, sheet);

        // ── Y: „− Entnehmen“ starts with „Vom Gehalt“ off, „+ Einzahlen“ on
        const move = async (dir: 'in' | 'out', amount: string, note: string, salary: 'true' | 'false') => {
          await tap(page.getByTestId(`polster-${dir}`));
          await expect(page.getByTestId('polster-move-form')).toBeVisible();
          await expect(page.getByTestId('polster-move-salary-switch')).toHaveAttribute('aria-checked', salary);
          await page.getByTestId('polster-move-amount').fill(amount);
          await page.getByTestId('polster-move-note').fill(note);
          await tap(page.getByTestId('polster-move-save'));
          await expect(page.getByTestId('polster-move-form')).toHaveCount(0);
        };
        await move('in', '100', 'test', 'true');
        await move('out', '100', 'Entnommen', 'false');
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.423,12$/);

        // ── X: delete „test“ with a question → 19.323,12, toast with „Rückgängig“
        const history = (note: string) => page.getByTestId('polster-history-row').filter({ hasText: note });
        const openEntry = async (r: Locator) => {
          await r.scrollIntoViewIfNeeded();
          await tap(r.getByTestId('polster-history-open'));
          await expect(page.getByTestId('polster-entry')).toBeVisible();
          await page.getByTestId('bottom-sheet').last().evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        };
        const remove = async (note: string, after: RegExp, picture?: string) => {
          await openEntry(history(note));
          const del = page.getByTestId('polster-entry-delete');
          await expect(del).toHaveText('Eintrag löschen');
          await tap(del);
          await expect(page.getByTestId('polster-entry-confirm')).toBeVisible();
          await expect(page.getByTestId('polster-entry-after')).toHaveText(after);
          if (picture) await shot(page, picture, page.getByTestId('bottom-sheet').last());
          await tap(page.getByTestId('polster-entry-delete-confirm'));
          await expect(page.getByTestId('polster-entry')).toHaveCount(0);
        };
        await remove('test', /^Polster danach €\s19\.323,12\.$/, `${tag}-5-loeschen-frage`);
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.323,12$/);
        const toast = page.getByTestId('toast');
        await expect(toast).toContainText('Eintrag gelöscht');
        await tap(toast.getByRole('button', { name: 'Rückgängig' }));
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.423,12$/);
        await expect(history('test')).toHaveCount(1);
        await remove('test', /^Polster danach €\s19\.323,12\.$/);
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.323,12$/);
        await remove('Entnommen', /^Polster danach €\s19\.423,12\.$/);
        await expect(page.getByTestId('polster-balance')).toHaveText(/^€\s19\.423,12$/);
        // the start entry: no delete, an ⓘ instead
        await openEntry(page.getByTestId('polster-history-row').and(page.locator('[data-source="start"]')));
        await expect(page.getByTestId('polster-entry-delete')).toHaveCount(0);
        await expect(page.getByTestId('polster-entry-locked')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('polster-entry')).toHaveCount(0);
        await closeSheet(page, 'polster-sheet');

        // ── T: Polster and Investiert booked → chip „✓ Verteilt ›“, opens the sheet to look at
        await openVerteilen(page, tap);
        await bookRows(page, ['cushion', 'invested'], tap);
        await expect(confirm).toHaveCount(0);
        await closeSheet(page, 'verteilen-sheet');
        await expect(chip).toHaveAttribute('data-kind', 'done');
        await expect(chip).toHaveText(/Verteilt/);
        expect(await look()).toEqual({ left: 233700, topf: ALL, polster: 2000000 });
        await openVerteilen(page, tap);
        for (const k of ['reserve', 'cushion', 'invested']) await expect(row(k)).toHaveAttribute('data-booked', '');
        await closeSheet(page, 'verteilen-sheet');
      });
    });
  }
}
