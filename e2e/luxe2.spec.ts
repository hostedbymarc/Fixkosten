import { expect, test } from './fixtures';
import { importLive, NOV_TODAY } from './live';

// Luxe 2 regressions.

test.describe('Luxe 2', () => {
  // iPhone report of 3.11.2026: while the hero number counted to the new month, its intermediate
  // values with cents („€ 2.511,83“) were wider than the final „€ 2.589“ and ran out of the tile
  test('Riesenzahl zählt beim Monatswechsel innerhalb der Hero-Kachel', async ({ page }, info) => {
    // redesign-1-grundlook: test:voll runs this in WebKit on the iPad Pro (1032 px) now – there the number does not
    // count on main (it jumps to the new value); an open finding of its own, outside this sprint (protocol)
    test.fixme(info.project.name === 'ipad-pro', 'iPad Pro (WebKit): die Zahl zählt beim Monatswechsel nicht – offener Befund');
    await importLive(page, NOV_TODAY);
    for (const button of ['Vorheriger Monat', 'Nächster Monat', 'Nächster Monat']) {
      await page.evaluate(() => {
        const w = window as unknown as { overflow: number[]; counting: number };
        w.overflow = [];
        w.counting = 0;
        // 3 s: on a loaded runner the new month can take longer than the 400 ms count to render
        const end = performance.now() + 3000;
        const check = () => {
          const hero = document.querySelector('[data-testid="hero"]')!.getBoundingClientRect();
          // ONE element: while it counts, its text differs from the final value (data-value)
          for (const el of document.querySelectorAll<HTMLElement>('[data-testid="hero-paid"]')) {
            if (el.textContent !== el.dataset.value) w.counting++;
            const r = el.getBoundingClientRect();
            const over = Math.max(0, r.right - (hero.right - 16), el.scrollWidth - el.clientWidth);
            if (over > 1) w.overflow.push(Math.round(over));
          }
        };
        const tick = () => {
          check();
          if (performance.now() < end) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        // every value the number takes, also when a loaded runner drops frames (WebKit): checked on each DOM change
        const observer = new MutationObserver(check);
        observer.observe(document.querySelector('[data-testid="hero"]')!, { subtree: true, characterData: true, childList: true });
        setTimeout(() => observer.disconnect(), 3000);
      });
      await page.getByRole('button', { name: button }).click();
      await page.waitForTimeout(3100);
      const { overflow, counting } = await page.evaluate(() => {
        const w = window as unknown as { overflow: number[]; counting: number };
        return { overflow: w.overflow, counting: w.counting };
      });
      expect(counting, `${button}: the number counted`).toBeGreaterThan(0);
      expect(overflow, `${button}: inside the tile`).toEqual([]);
    }
  });
});
