// redesign-2-grafiken, 1: the half circle of the hero (Board 28/29). Left to right: Direkt bezahlt, Spielgeld,
// Vermögensaufbau, Rücklage, Überschuss – each as long as its share of the salary (a negative Überschuss: the four
// share the arc by their part of the costs). In the middle the Überschuss, big. Every segment can be tapped (its
// positions open in the legend below). Colours: the segment tokens (--donut-*), light and dark.
import { useEffect, useRef } from 'react';
import { formatEUR } from '../../lib/format';
import type { Half, HalfKey } from '../../lib/grafiken';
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

export function HeroHalf({ half, selected, onSelect }: { half: Half; selected: HalfKey | null; onSelect: (key: HalfKey | null) => void }) {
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
  const label =
    half.salary === null
      ? t('donut.aria.empty')
      : t('half.aria', { teile: half.arcs.map((a) => `${segmentName(a.key)} ${money(a.cents)}`).join(', ') });
  return (
    <div ref={box} className="relative mx-auto mt-3 w-full" style={{ maxWidth: W }} data-testid="hero-half" data-segments={half.arcs.map((a) => a.key).join(' ')}>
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
            style={{ stroke: segmentColor(s.key), opacity: selected && selected !== s.key ? 0.35 : 1 }}
            data-testid="hero-half-segment"
            data-key={s.key}
            data-part={s.part.toFixed(4)}
            data-selected={selected === s.key || undefined}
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
              aria-label={t('half.seg.aria', { name: segmentName(s.key), betrag: money(s.cents) })}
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
        <div className="pointer-events-none absolute inset-x-0 bottom-1 text-center" data-testid="hero-half-middle" data-negative={negative || undefined}>
          <div className="num t-half whitespace-nowrap text-ink" data-testid="dein-monat-free-value" data-negative={negative || undefined}>
            {negative ? `−${money(half.left)}` : money(half.left)}
          </div>
          <div className="text-[14px] text-ink-soft" data-testid="hero-half-label">
            {t(negative ? 'half.missing' : 'half.surplus')}
          </div>
        </div>
      )}
    </div>
  );
}

/** the legend's colour square of a segment */
export function HalfSwatch({ k }: { k: HalfKey }) {
  return <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: segmentColor(k) }} aria-hidden="true" />;
}
