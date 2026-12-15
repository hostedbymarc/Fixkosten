import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { markCelebrated } from '../db/kontoActions';
import { useKonto } from '../db/useKonto';
import { celebrateLive, confettiState } from '../lib/celebration';
import { reducedMotion } from '../lib/entrance';
import type { Period } from '../lib/types';
import { tickCount } from '../lib/tickSignal';
import { useActiveMonth } from '../lib/useToday';

/** what the hero showed last (survives the remount of a swipe): ticking the last position celebrates live */
const heroLast: { period: Period; done: boolean } | { period: null; done: false } = { period: null, done: false };
/** the tick count when the hero was seen last: a change without a tick in between (data loading) never falls */
let seenTicks = tickCount();

/**
 * The confetti of „{Monat} erledigt“ (hero, or the bills row of „Dein Monat“): the peas lie still at the
 * bottom of the card. The live fall is FeierHost (over the visible screen).
 */
export function useCelebration(period: Period, allPaid: boolean) {
  const { settings } = useKonto();
  const celebrated = settings.celebratedMonths.includes(period);
  const active = useActiveMonth();
  const [run, setRun] = useState(0);
  useEffect(() => {
    const ticked = tickCount() !== seenTicks;
    const live = ticked && celebrateLive(heroLast.period === null ? null : heroLast, period, allPaid, celebrated, active);
    Object.assign(heroLast, { period, done: allPaid });
    seenTicks = tickCount();
    if (live) {
      setRun((n) => n + 1);
      // once per month: remembered, a later 100 % only shows the peas lying
      void markCelebrated(db, period);
    } else if (!allPaid) setRun(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, allPaid]);
  // another month: no falling peas from before (they lie)
  const [runFor, setRunFor] = useState(period);
  if (runFor !== period) {
    setRunFor(period);
    setRun(0);
  }
  // feinschliff-verteilen-konfetti: the fall itself is the overlay over the screen (FeierHost); in the card
  // the peas only ever lie (the check still pops at the live moment)
  return { peas: confettiState(allPaid, false, reducedMotion()), run, pop: run > 0 && !reducedMotion() };
}

