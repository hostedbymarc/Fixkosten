// hero-donut: the ring of the month card. Outside: where the salary goes (segments as shares of the net, largest
// first, from 12 o'clock clockwise, 4 px apart). Inside: how many bills of the month are paid. All colours are
// tokens (src/styles/tokens.css, --donut-*); the legend under the card names every segment with its amount.
import { formatEUR } from '../../lib/format';
import { pct1, type Arc, type Donut, type Progress, type SegmentKey } from '../../lib/heroDonut';
import { t, type KontoTextId } from '../../lib/kontoTexts';

const SIZE = 236;
const C = SIZE / 2;
const OUTER = { r: 86, width: 16 };
const INNER = { r: 64, width: 6 };
const GAP = 4;

/** the colour of a segment (a token) */
export const segmentColor = (key: SegmentKey) => (key === 'fehlbetrag' ? 'rgb(var(--hero-warn))' : `rgb(var(--donut-${key}))`);
export const segmentName = (key: SegmentKey) => t(`donut.${key}` as KontoTextId);

const circumference = (r: number) => 2 * Math.PI * r;

function ariaLabel(d: Donut): string {
  if (d.net === null) return t('donut.aria.empty');
  const teile = d.rows.map((r) => `${segmentName(r.key)} ${formatEUR(Math.abs(r.cents) / 100, { fixed: true })} (${pct1(Math.abs(r.share))})`).join(', ');
  return t('donut.aria', { teile });
}

export function HeroDonut({ donut, progress }: { donut: Donut; progress: Progress }) {
  const outer = circumference(OUTER.r);
  const inner = circumference(INNER.r);
  let at = 0;
  const arcs = donut.arcs.map((a: Arc) => {
    const gap = donut.arcs.length > 1 ? GAP : 0;
    const len = Math.max(a.part * outer - gap, 0.75);
    const seg = { ...a, len, offset: -(at + gap / 2) };
    at += a.part * outer;
    return seg;
  });
  const ratio = progress.ratio ?? 0;
  const angle = ratio * 2 * Math.PI - Math.PI / 2;
  const dot = { x: C + INNER.r * Math.cos(angle), y: C + INNER.r * Math.sin(angle) };
  const pct = progress.percent;
  return (
    <div className="relative mx-auto my-3 shrink-0" style={{ width: SIZE, height: SIZE }} data-testid="hero-donut" data-segments={donut.arcs.map((a) => a.key).join(' ')}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={ariaLabel(donut)} data-testid="hero-donut-svg">
        <circle cx={C} cy={C} r={OUTER.r} fill="none" strokeWidth={OUTER.width} style={{ stroke: 'var(--donut-track)' }} />
        <g transform={`rotate(-90 ${C} ${C})`} className="donut-ring">
          {arcs.map((a) => (
            <circle
              key={a.key}
              cx={C}
              cy={C}
              r={OUTER.r}
              fill="none"
              strokeWidth={OUTER.width}
              strokeLinecap="butt"
              strokeDasharray={`${a.len} ${outer}`}
              strokeDashoffset={a.offset}
              style={{ stroke: segmentColor(a.key) }}
              data-testid="hero-donut-segment"
              data-key={a.key}
              data-part={a.part.toFixed(4)}
            />
          ))}
        </g>
        {/* the gap: a „−“ in the middle of its segment */}
        {arcs
          .filter((a) => a.key === 'fehlbetrag')
          .map((a) => {
            const mid = ((-a.offset + a.len / 2) / outer) * 2 * Math.PI - Math.PI / 2;
            return (
              <text
                key="minus"
                x={C + OUTER.r * Math.cos(mid)}
                y={C + OUTER.r * Math.sin(mid)}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="14"
                fontWeight="700"
                style={{ fill: 'var(--hero-from)' }}
                aria-hidden="true"
                data-testid="hero-donut-minus"
              >
                −
              </text>
            );
          })}
        <circle cx={C} cy={C} r={INNER.r} fill="none" strokeWidth={INNER.width} style={{ stroke: 'var(--donut-progress-track)' }} />
        {progress.ratio !== null && progress.ratio > 0 && (
          <g data-testid="hero-donut-progress" data-ratio={progress.ratio.toFixed(4)}>
            <circle
              cx={C}
              cy={C}
              r={INNER.r}
              fill="none"
              strokeWidth={INNER.width}
              strokeLinecap="butt"
              strokeDasharray={`${progress.ratio * inner} ${inner}`}
              transform={`rotate(-90 ${C} ${C})`}
              style={{ stroke: 'rgb(var(--hero-ring))' }}
            />
            <circle cx={dot.x} cy={dot.y} r={5} style={{ fill: 'rgb(var(--hero-ink))' }} />
          </g>
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center" aria-hidden="true">
        <p className="num leading-none text-ink" data-testid="hero-donut-percent">
          {pct === null ? (
            <span className="text-[36px] font-semibold">–</span>
          ) : (
            <>
              <span className="text-[36px] font-semibold">{pct}</span>
              <span className="ml-0.5 text-[20px] font-medium text-ink-soft">%</span>
            </>
          )}
        </p>
        <p className="num mt-[10px] text-[9px] font-semibold uppercase leading-[1.35] tracking-[1.4px] text-ink-soft" data-testid="hero-donut-sub">
          {pct === null ? (
            t('donut.none')
          ) : pct === 100 ? (
            t('donut.all')
          ) : (
            <>
              {t('donut.of', { x: progress.paid, n: progress.count })}
              <br />
              {t('donut.paid')}
            </>
          )}
        </p>
      </div>
      {/* the bills for assistive technology (the middle is drawn) */}
      <p className="sr-only" data-testid="hero-donut-progress-text">
        {pct === null ? t('donut.none') : t('donut.progress', { x: progress.paid, n: progress.count })}
      </p>
    </div>
  );
}
