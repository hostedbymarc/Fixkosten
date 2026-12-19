// texte-naechster-monat: the case seen on the device, rebuilt with invented data. „Neuer Monat beginnt am“ 25, today
// in the December period, its transfer in. „Bei Fälligkeit“. Jänner: Steuerberater € 840, Entgelt Depot € 35,
// Entgelt Konto € 14 (Σ € 889); Februar: Öffis € 686. € 739,81 there → € 149,19 vom Dezember-Gehalt.
import { goldenDataset, goldenSettings } from './golden-month';
import type { KontoSettings, PlanMode } from '../../src/db/settings';
import type { Dataset, Position } from '../../src/lib/types';

export const N_ACTIVE = '2026-12';
export const N_START = 25;
export const N_POT = 739.81;

const rl = (id: string, name: string, amount: number, frequency: 'annual' | 'quarterly', dueMonths: number[], dueDay: number, sortOrder: number): Position => ({
  id,
  name,
  categoryId: 'g-ruecklage',
  history: [{ validFrom: '2026-01', amount, frequency, dueMonths, dueDay }],
  createdAt: '2026-01-01T08:00:00.000Z',
  sortOrder,
  account: 'fixkostenkonto',
});

export function naechsterDataset(): Dataset {
  const ds = goldenDataset();
  ds.positions = ds.positions
    .filter((p) => !['g-kfz', 'g-steuer'].includes(p.id))
    .concat(
      rl('n-steuer', 'Steuerberater', 840, 'annual', [1], 15, 80),
      rl('n-depot', 'Entgelt Depot', 35, 'quarterly', [1, 4, 7, 10], 15, 81),
      rl('n-konto', 'Entgelt Konto', 14, 'quarterly', [1, 4, 7, 10], 20, 82),
      rl('n-oeffis', 'Öffis', 686, 'annual', [2], 1, 83),
    );
  return ds;
}

export function naechsterSettings(mode: PlanMode = 'due', extra: Partial<KontoSettings> = {}): KontoSettings {
  return goldenSettings({
    planMode: mode,
    balance: N_POT,
    anchor: { amount: N_POT, at: '2026-11-26T08:00:00.000Z' },
    checks: [{ period: N_ACTIVE, deposited: true, amount: 0, answeredAt: '2026-11-26T09:00:00.000Z' }],
    ...extra,
  });
}
