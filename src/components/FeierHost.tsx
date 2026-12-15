import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { monthItems } from '../lib/calc';
import { FEIER, FEIER_MS, feierDone, feierLive, feierPeas } from '../lib/celebration';
import { reducedMotion } from '../lib/entrance';
import { ringFigures } from '../lib/heroDonut';
import { t } from '../lib/kontoTexts';
import { monthName } from '../lib/period';
import { tickCount } from '../lib/tickSignal';
import type { Dataset, Period } from '../lib/types';
import { useMonthStart } from '../lib/useToday';
import { COLORS, fallKeyframes } from './Confetti';
import { useToast } from './Toast';

/** iPhone SE und schmaler: weniger Erbsen (wie in der Karte) */
const SMALL = 380;

/**
 * „{Monat} erledigt“ über dem ganzen Bildschirm (feinschliff-verteilen-konfetti): wechselt der aktive Monat
 * durch einen Haken von „offen“ zu „alle bezahlt“, fallen die Erbsen über dem sichtbaren Bereich – egal wo
 * abgehakt wurde und wie weit gescrollt ist – und ein Toast sagt es. Mit „Bewegung reduzieren“ nur der Toast.
 */
export function FeierHost({ ds, active }: { ds: Dataset; active: Period }) {
  const start = useMonthStart();
  const done = useMemo(() => feierDone(ringFigures(monthItems(ds, active, start))), [ds, active, start]);
  const toast = useToast();
  const last = useRef<{ period: Period; done: boolean } | null>(null);
  const seen = useRef(tickCount());
  const [run, setRun] = useState(0);
  // every new snapshot of the data: a tick in between counts, data without a tick (import, first load) never
  useEffect(() => {
    const ticked = tickCount() !== seen.current;
    seen.current = tickCount();
    const live = feierLive(last.current, active, done, ticked);
    last.current = { period: active, done };
    if (!live) return;
    toast({ message: t('feier.toast', { monat: monthName(active) }), durationMs: 3000 });
    if (!reducedMotion()) setRun((n) => n + 1);
  }, [ds, active, done, toast]);
  const end = useCallback(() => setRun(0), []);
  if (run === 0) return null;
  return <FeierOverlay key={run} seed={active} onDone={end} />;
}

function FeierOverlay({ seed, onDone }: { seed: string; onDone: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const [box] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const peas = useMemo(
    () => feierPeas(box.width, box.height, box.width < SMALL ? FEIER.countSmall : FEIER.count, COLORS.length, seed),
    [box, seed],
  );
  const total = FEIER.maxDelay + FEIER.maxDuration;
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el || typeof el.animate !== 'function') return;
    const nodes = el.children;
    const running = peas.map((p, i) =>
      (nodes[i] as HTMLElement).animate(fallKeyframes(p.endY, p.sway, p.delay, p.duration, total), { duration: FEIER_MS, fill: 'both', id: 'feier-fall' }),
    );
    return () => running.forEach((a) => a.cancel());
  }, [peas, total]);
  // after the fall: gone (a short fade of the whole layer)
  useEffect(() => {
    const id = window.setTimeout(onDone, FEIER_MS + 200);
    return () => window.clearTimeout(id);
  }, [onDone]);
  return (
    <div ref={layer} className="feier-overlay" aria-hidden="true" data-testid="feier-overlay">
      {peas.map((p, i) => (
        <span
          key={i}
          className="confetti-pea"
          style={{ width: p.size, height: p.size, left: p.x, '--c': COLORS[p.color], '--end': `${p.endY}px` } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
