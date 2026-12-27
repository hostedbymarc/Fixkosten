import type { Locator, Page } from '@playwright/test';
import { storedKonto } from '../src/db/settings';
import { quelleSettings } from '../tests/fixtures/quelle';
import { appSettled, bookRows, expect, openVerteilen, test } from './fixtures';
import { quelleBackup } from './quelle';

// ruecklage-gekoppelt: „✓ Gebucht“ der Rücklage ⇔ Wirkung in Monatskarte, Plan und Topf (src/db/ruecklage-gekoppelt.test.ts
// mit demselben nachgebauten Fall: Dezember bestätigt 946,81 ≠ Plan, Jänner-Gehalt eingetragen, Parqet 87 bezahlt).

const cents = (text: string) => Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);

function backup() {
  const b = quelleBackup('even');
  b.data.positions.push({
    id: 'h-parqet',
    name: 'Parqet',
    categoryId: 'g-ruecklage',
    history: [{ validFrom: '2026-01', amount: 87, frequency: 'annual', dueMonths: [12], dueDay: 5 }],
    createdAt: '2026-01-01T08:00:00.000Z',
    sortOrder: 81,
    account: 'fixkostenkonto',
  });
  b.data.payments.push({ id: 'p-parqet', positionId: 'h-parqet', period: '2026-12', status: 'paid', plannedAmount: 87, actualAmount: 87, paidAt: '2026-12-05T08:00:00.000Z' });
  b.data.monthClose = b.data.monthClose.map((m) => (m.period === '2026-12' ? { ...m, netSalary: 10884 } : m));
  b.data.monthClose.push({ period: '2027-01', netSalary: 5300, updatedAt: '2026-12-01T08:00:00.000Z' });
  const s = quelleSettings('even', 142, 946.81, {
    planSalary: 4000,
    anchor: { amount: 142, at: '2026-11-24T13:40:25Z' },
    checks: [{ period: '2026-12', deposited: true, amount: 946.81, answeredAt: '2026-11-26T09:00:00.000Z' }],
    orderStartsAfter: '2026-11',
    receivedFor: '2026-12',
  });
  b.settings = { ...b.settings, fixkostenkonto: storedKonto(s) };
  return b;
}

async function look(page: Page) {
  const card = page.getByTestId('dein-monat');
  const left = cents((await card.getByTestId('dein-monat-free-value').textContent())!);
  await page.getByTestId('next-salary').click();
  await expect(page.getByTestId('plan-sheet')).toBeVisible();
  // aufraeumen-3 (Board 20): when the pot covers everything only „Bis {Monat} alles da“, no legend, no amount
  await expect(page.locator('[data-testid=plan-legend], [data-testid=plan-have-state][data-state=all]').first()).toBeVisible();
  const all = (await page.locator('[data-testid=plan-have-state][data-state=all]').count()) > 0;
  const have = all ? 'alles da' : Number(await page.locator('[data-testid=plan-legend-row][data-key=have]').getAttribute('data-cents'));
  const needed = all ? 'alles da' : Number(await page.getByTestId('plan-legend').getAttribute('data-needed'));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('plan-sheet')).toHaveCount(0);
  return { left, have, needed };
}

test.describe('Rücklage gekoppelt · desktop-1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(() => test.skip(test.info().project.name !== 'desktop', 'läuft im Projekt desktop'));

  test('Gebucht ⇔ Überschuss −1.255,19, Plan ② 2.257,00; Rückgängig → alles wie vorher', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-14T11:30:00+01:00'));
    await page.goto('/');
    await expect(page.getByTestId('setup-dialog')).toBeVisible();
    await page.getByTestId('import-file').setInputFiles({ name: 'erbse-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
    await expect(page.getByTestId('dein-monat')).toBeVisible({ timeout: 15000 });
    await appSettled(page);
    const base = await look(page);
    expect(base.have).toBe(100181);

    await openVerteilen(page);
    const row: Locator = page.getByTestId('verteilen-reserve');
    // fix-ruecklage-vorschlag: the proposal counts the month's rate (627,59); the golden booking is typed
    await expect(row).toHaveAttribute('data-cents', '62759');
    await page.getByTestId('verteilen-reserve-input').fill('1255,19');
    await bookRows(page, ['reserve']);
    await expect(page.getByTestId('verteilen-reserve-booked')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('verteilen-sheet')).toHaveCount(0);
    const now = await look(page);
    // € 2.257,00 in the pot = € 2.257,00 needed: the sheet says „alles da“
    expect([base.left - now.left, now.have, now.needed]).toEqual([125519, 'alles da', 'alles da']);

    await openVerteilen(page);
    await page.getByTestId('verteilen-reserve-undo').click();
    await expect(row).not.toHaveAttribute('data-booked', '');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('verteilen-sheet')).toHaveCount(0);
    expect(await look(page)).toEqual(base);
  });
});
