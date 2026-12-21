// hero-umschalter: the hero shows „Überschuss“ or „Zu zahlen“. A per-device view choice – localStorage only, never
// in Dexie or the export (like the theme). Default „Überschuss“.
import { useState } from 'react';
import type { RingFigures } from './heroDonut';
import { t } from './kontoTexts';

export type HeroMode = 'surplus' | 'pay';

export const HERO_MODE_KEY = 'erbse.heroModus';

export function readHeroMode(): HeroMode {
  try {
    return localStorage.getItem(HERO_MODE_KEY) === 'pay' ? 'pay' : 'surplus';
  } catch {
    return 'surplus';
  }
}

export function writeHeroMode(mode: HeroMode) {
  try {
    if (mode === 'surplus') localStorage.removeItem(HERO_MODE_KEY);
    else localStorage.setItem(HERO_MODE_KEY, mode);
  } catch {
    // private mode: the choice holds for this session
  }
}

export function useHeroMode(): [HeroMode, (mode: HeroMode) => void] {
  const [mode, setMode] = useState<HeroMode>(readHeroMode);
  return [
    mode,
    (next: HeroMode) => {
      writeHeroMode(next);
      setMode(next);
    },
  ];
}

/**
 * „Zu zahlen“: the bills of the month (direct + from the Rücklage) plus the Vermögensaufbau from the net – the value the
 * old ring middle showed („geplant“ / „bezahlt“, #71). Only a view of ringFigures; nothing computed anew. Cents.
 */
export function toPay(f: Pick<RingFigures, 'paid' | 'open' | 'wealth'>): {
  cents: number;
  wealth: number;
} {
  return { cents: f.paid + f.open, wealth: f.wealth };
}

/** The line under the toggle (13 px): „bleibt nach allem übrig“ / „fehlt“ · „zu zahlen[, davon € X Vermögensaufbau]“. */
export function heroSub(mode: HeroMode, left: number, pay: { cents: number; wealth: number }, money: (cents: number) => string): string {
  if (mode === 'pay') return pay.wealth > 0 ? t('hero.pay.sub.wealth', { betrag: money(pay.wealth) }) : t('hero.pay.sub');
  return t(left < 0 ? 'half.missing' : 'hero.surplus.sub');
}
