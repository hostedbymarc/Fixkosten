// redesign-2-grafiken, 1: the half circle of the hero (Board 28/29). Left to right: Direkt bezahlt, Spielgeld,
// Vermögensaufbau, Rücklage, Überschuss – each as long as its share of the salary (a negative Überschuss: the four
// share the arc by their part of the costs). In the middle the Überschuss, big. Every segment can be tapped (its
// positions open in the legend below). Colours: the segment tokens (--donut-*), light and dark.
import { useEffect, useRef } from 'react';
import { formatEUR } from '../../lib/format';
import type { Half, HalfKey } from '../../lib/grafiken';
import { heroSub, type HeroMode } from '../../lib/heroMode';
import { t } from '../../lib/kontoTexts';
import { segmentColor, segmentName } from './HeroDonut';

const W = 300;
const H = 160;
const R = 120;
const STROKE = 18;
const GAP = 4;
const ARC = `M${W / 2 - R} ${H - 10} A${R} ${R} 0 0 1 ${W / 2 + R} ${H - 10}`;
const LENGTH = Math.PI * R;
/** a segment's tap band (viewBox units ≈ px at full width) */
const HIT = 44;

const money = (cents: number) => formatEUR(Math.abs(cents) / 100, { fixed: true });
/** hero-umschalter: in „Zu zahlen“ these two are pale (not paid out) */
const PALE: HalfKey[] = ['spielgeld', 'ueberschuss'];

export function HeroHalf({
  half,
  selected,
  onSelect,
  mode = 'surplus',
  onMode,
  pay,
}: {
  half: Half;
  selected: HalfKey | null;
  onSelect: (key: HalfKey | null) => void;
  mode?: HeroMode;
  onMode?: (mode: HeroMode) => void;
  /** cents: „Zu zahlen“ and its Vermögensaufbau */
  pay?: { cents: number; wealth: number };
}) {
  const box = useRef<HTMLDivElement>(null);
  // a tap outside the arc ends the choice – on click, not pointerdown: the open legend line folds after the tap
  // has reached its target, so the layout never moves under the finger
  useEffect(() => {
    if (!selected) return;
    const away = (e: MouseEvent) => {
      const el = e.target as Element;
      if (box.current && !box.current.contains(el) && !el.closest?.('[data-testid="hero-legend"]')) onSelect(null);
    };
    document.addEventListener('click', away);
    return () => document.removeEventListener('click', away);
  }, [selected, onSelect]);

  let at = 0;
  const gap = half.arcs.length > 1 ? GAP : 0;
  const segs = half.arcs.map((a) => {
    const len = Math.max(a.part * LENGTH - gap, 0.75);
    const seg = { ...a, len, offset: -(at + (at === 0 ? 0 : gap / 2)) };
    at += a.part * LENGTH;
    return seg;
  });
  const negative = half.left < 0;
  const paying = mode === 'pay' && !!pay;
  const opacity = (k: HalfKey) => {
    const dim = selected && selected !== k ? 0.35 : 1;
    return paying && PALE.includes(k) ? Math.min(dim, 0.2) : dim;
  };
  const label =
    half.salary === null
      ? t('donut.aria.empty')
      : t('half.aria', {
          teile: half.arcs.map((a) => `${segmentName(a.key)} ${money(a.cents)}`).join(', '),
        });
  return (
    <>
      <div
        ref={box}
        className="relative mx-auto mt-3 w-full"
        style={{ maxWidth: W }}
        data-testid="hero-half"
        data-segments={half.arcs.map((a) => a.key).join(' ')}
      >
        <svg className="block h-auto w-full" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} data-testid="hero-half-svg">
          <path d={ARC} fill="none" strokeWidth={STROKE} style={{ stroke: 'var(--donut-track)' }} />
          {segs.map((s) => (
            <path
              key={s.key}
              d={ARC}
              fill="none"
              strokeWidth={STROKE}
              strokeDasharray={`${s.len} ${LENGTH * 2}`}
              strokeDashoffset={s.offset}
              className="hero-half-seg"
              style={{ stroke: segmentColor(s.key), opacity: opacity(s.key) }}
              data-testid="hero-half-segment"
              data-key={s.key}
              data-part={s.part.toFixed(4)}
              data-selected={selected === s.key || undefined}
              data-pale={(paying && PALE.includes(s.key)) || undefined}
            />
          ))}
        </svg>
        {/* the taps: an invisible, wider band over each segment (≥ 44 px), focusable */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${H}`} aria-hidden={half.salary === null || undefined}>
          {segs.map((s) => {
            const pick = () => onSelect(selected === s.key ? null : s.key);
            return (
              <path
                key={s.key}
                d={ARC}
                fill="none"
                strokeWidth={HIT}
                strokeDasharray={`${s.len} ${LENGTH * 2}`}
                strokeDashoffset={s.offset}
                className="donut-hit cursor-pointer"
                style={{ stroke: 'transparent', pointerEvents: 'stroke' }}
                role="button"
                tabIndex={0}
                aria-label={t('half.seg.aria', {
                  name: segmentName(s.key),
                  betrag: money(s.cents),
                })}
                aria-pressed={selected === s.key}
                onClick={(e) => {
                  e.stopPropagation();
                  pick();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pick();
                  } else if (e.key === 'Escape' && selected) onSelect(null);
                }}
                data-testid="hero-half-hit"
                data-segment={s.key}
              />
            );
          })}
        </svg>
        {half.salary !== null && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center"
            data-testid="hero-half-middle"
            data-negative={negative || undefined}
          >
            {/* a tap on the big number switches the view, too */}
            <button
              type="button"
              className="focus-ring pointer-events-auto rounded-xl px-2"
              onClick={() => onMode?.(paying ? 'surplus' : 'pay')}
              aria-label={t('hero.mode.number', {
                betrag: paying ? money(pay!.cents) : negative ? `−${money(half.left)}` : money(half.left),
                ansicht: t(paying ? 'hero.mode.pay' : 'hero.mode.surplus'),
                andere: t(paying ? 'hero.mode.surplus' : 'hero.mode.pay'),
              })}
              data-testid="hero-number"
              data-mode={paying ? 'pay' : 'surplus'}
            >
              <span
                className="num t-half block whitespace-nowrap text-ink"
                data-testid={paying ? 'hero-pay-value' : 'dein-monat-free-value'}
                data-negative={(!paying && negative) || undefined}
              >
                {paying ? money(pay!.cents) : negative ? `−${money(half.left)}` : money(half.left)}
              </span>
            </button>
          </div>
        )}
      </div>
      {half.salary !== null && (
        <>
          {/* hero-umschalter: „Überschuss | Zu zahlen“ (replaces the label under the number) */}
          <div className="flex justify-center gap-1.5" role="group" aria-label={t('hero.mode.group')} data-testid="hero-mode">
            {(['surplus', 'pay'] as const).map((m) => {
              const on = (m === 'pay') === paying;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onMode?.(m)}
                  className="focus-ring group flex min-h-11 items-center rounded-full px-0.5"
                  data-testid={`hero-mode-${m}`}
                >
                  <span
                    className={`hero-mode-pill rounded-full border px-2.5 py-1 text-[13px] font-medium leading-4 ${on ? 'border-control-on bg-control-on text-control-ink' : 'border-control-edge text-ink-soft'}`}
                  >
                    {t(m === 'pay' ? 'hero.mode.pay' : 'hero.mode.surplus')}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="num -mt-1 min-h-5 text-center text-[13px] leading-5 text-ink-soft" data-testid="hero-half-label" data-mode={paying ? 'pay' : 'surplus'}>
            {heroSub(paying ? 'pay' : 'surplus', half.left, pay ?? { cents: 0, wealth: 0 }, money)}
          </p>
        </>
      )}
    </>
  );
}

/** the legend's colour square of a segment */
export function HalfSwatch({ k }: { k: HalfKey }) {
  return <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: segmentColor(k) }} aria-hidden="true" />;
}
