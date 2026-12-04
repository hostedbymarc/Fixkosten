// hero-donut: the ring of the month card. Outside: where the salary goes (segments as shares of the net, largest
// first, from 12 o'clock clockwise, 4 units apart). Inside: the bills of the month – view A how many are paid (%),
// view B how much is paid and still open (€). hero-ring-betraege: the ring is as wide as the card allows (at most
// 310 px; the viewBox stays 236, so everything scales), a tap / Enter / Space switches the view (kept per device),
// the gap (Fehlbetrag) is coral with a fine hatching and a „−“ at its start. All colours are tokens
// (src/styles/tokens.css, --donut-*); the legend under the card names every segment with its amount.
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { formatEUR } from '../../lib/format';
import { amountSize, AMOUNT_SIZES, innerRadius, insideCircle, middleWidth, pct1, RING_VIEW, segmentMiddle, splitCents, type Arc, type Donut, type Progress, type RingAmounts, type Segment, type SegmentKey } from '../../lib/heroDonut';
import { t, type KontoTextId } from '../../lib/kontoTexts';

const SIZE = RING_VIEW;
const C = SIZE / 2;
const OUTER = { r: 86, width: 16 };
const INNER = { r: 64, width: 6 };
const GAP = 4;
/** a segment's tap band on screen (px) */
const HIT_PX = 44;
/** a segment for the screen reader: „{Name}, {Betrag} Euro, {Prozent} Prozent. Tippen zeigt Positionen.“ */
const segAria = (seg: Segment) =>
  t('donut.seg.aria', {
    name: segmentName(seg.key),
    betrag: `${seg.cents < 0 ? 'minus ' : ''}${plain(seg.cents)}`,
    prozent: pct1(Math.abs(seg.share)).replace(' %', ''),
  });
/** the card's ring at most this wide (px) */
export const RING_MAX = 310;

/** the colour of a segment (a token); the gap: its hatching pattern (see FehlbetragPattern) */
export const segmentColor = (key: SegmentKey) => `rgb(var(--donut-${key}))`;
export const segmentName = (key: SegmentKey) => t(`donut.${key}` as KontoTextId);

const circumference = (r: number) => 2 * Math.PI * r;
const money = (cents: number) => formatEUR(cents / 100, { fixed: true });

function ariaLabel(d: Donut): string {
  if (d.net === null) return t('donut.aria.empty');
  const teile = d.rows.map((r) => `${segmentName(r.key)} ${formatEUR(Math.abs(r.cents) / 100, { fixed: true })} (${pct1(Math.abs(r.share))})`).join(', ');
  return t('donut.aria', { teile });
}

// ---- the view of the middle, per device (meta, like „So teilt sich dein Gehalt“; not part of the export) ----
export type RingView = 'percent' | 'amounts';
const VIEW_KEY = 'heroRingView';
function useRingView(): [RingView | undefined, (v: RingView) => void] {
  const stored = useLiveQuery(async () => ((await db.meta.get(VIEW_KEY))?.value === 'amounts' ? 'amounts' : 'percent') as RingView, []);
  return [stored, (v) => void db.meta.put({ key: VIEW_KEY, value: v })];
}

/**
 * The hatching of the gap: coral with fine lines at 45° (2 px on screen, whatever the ring's size). Also the swatch of
 * the legend (FehlbetragSwatch).
 */
function FehlbetragPattern({ id, unit }: { id: string; unit: number }) {
  const step = 6 * unit;
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={step} height={step} patternTransform="rotate(45)">
      <rect width={step} height={step} style={{ fill: 'rgb(var(--donut-fehlbetrag))' }} />
      <rect width={2 * unit} height={step} style={{ fill: 'var(--hero-from)', fillOpacity: 0.45 }} />
    </pattern>
  );
}

/** the legend's 10 px square of the gap: the same hatching */
export function FehlbetragSwatch({ testId }: { testId?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="mt-[7px] shrink-0 rounded-[2px]" aria-hidden="true" data-testid={testId} data-pattern="hatch">
      <defs>
        <FehlbetragPattern id={`swatch-${id}`} unit={1} />
      </defs>
      <rect width="10" height="10" rx="2" style={{ fill: `url(#swatch-${id})` }} />
    </svg>
  );
}

/** „1.234,56“ – the amount without „€“ for the screen reader („… Euro“) */
const plain = (cents: number) => formatEUR(Math.abs(cents) / 100, { fixed: true }).replace(/[^\d.,]/g, '');

export function HeroDonut({
  donut,
  progress,
  amounts,
  selected = null,
  onSelect,
}: {
  donut: Donut;
  progress: Progress;
  amounts: RingAmounts;
  /** rücklage-quelle-und-ring: the chosen segment (null: none) */
  selected?: SegmentKey | null;
  onSelect?: (key: SegmentKey | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(SIZE);
  const [view, setView] = useRingView();
  // the cross-fade only for a switch by the user (not when the stored view arrives)
  const [fade, setFade] = useState(false);
  const patternId = `gap-${useId().replace(/:/g, '')}`;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setPx(el.getBoundingClientRect().width || SIZE);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown: RingView = view ?? 'percent';
  const chosen = selected === null ? null : (donut.rows.find((r) => r.key === selected) ?? null);
  // a tap on the middle: back from a chosen segment, else the other view
  const toggle = () => {
    if (chosen) {
      onSelect?.(null);
      return;
    }
    setFade(true);
    setView(shown === 'percent' ? 'amounts' : 'percent');
  };
  // a tap outside the ring ends the choice
  useEffect(() => {
    if (!chosen) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onSelect?.(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [chosen, onSelect]);
  const planned = amounts.kind === 'planned';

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
  // 1 px on screen in viewBox units
  const unit = SIZE / px;
  const state =
    shown === 'percent'
      ? progress.percent === null
        ? t('donut.aria.none')
        : `${t('donut.progress', { x: progress.paid, n: progress.count })}.`
      : amounts.kind === 'none'
        ? t('donut.aria.none')
        : amounts.kind === 'planned'
          ? t('donut.aria.planned', { summe: money(amounts.total), va: money(amounts.wealth) })
          : amounts.kind === 'all'
            ? t('donut.aria.allPaid', { bezahlt: money(amounts.paid) })
            : t('donut.aria.amounts', { bezahlt: money(amounts.paid), offen: money(amounts.open) });
  const label = chosen
    ? `${segAria(chosen)} ${t('donut.seg.back')}`
    : `${state} ${t(shown === 'percent' ? 'donut.tap.amounts' : 'donut.tap.percent')}`;
  const layer = `absolute inset-0 flex items-center justify-center ${fade ? 'transition-opacity duration-150 ease-out motion-reduce:transition-none' : ''}`;
  return (
    <div
      className="mx-auto my-1 w-full shrink-0"
      style={{ maxWidth: RING_MAX }}
      data-testid="hero-donut"
      data-segments={donut.arcs.map((a) => a.key).join(' ')}
      data-view={shown}
      data-size={Math.round(px)}
    >
      <div ref={box} className="relative aspect-square w-full">
        <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={ariaLabel(donut)} data-testid="hero-donut-svg">
          <defs>
            <FehlbetragPattern id={patternId} unit={unit} />
          </defs>
          <circle cx={C} cy={C} r={OUTER.r} fill="none" strokeWidth={OUTER.width} style={{ stroke: 'var(--donut-track)' }} />
          <g transform={`rotate(-90 ${C} ${C})`} className="donut-ring">
            {/* the chosen segment: a 2 px white edge all round (not by colour alone) */}
            {arcs
              .filter((a) => a.key === chosen?.key)
              .map((a) => (
                <circle
                  key="edge"
                  cx={C}
                  cy={C}
                  r={OUTER.r}
                  fill="none"
                  strokeWidth={OUTER.width + 4 * unit}
                  strokeLinecap="butt"
                  strokeDasharray={`${a.len + 4 * unit} ${outer}`}
                  strokeDashoffset={a.offset + 2 * unit}
                  style={{ stroke: 'var(--donut-select-edge)' }}
                  data-testid="hero-donut-edge"
                />
              ))}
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
                style={{
                  stroke: a.key === 'fehlbetrag' ? `url(#${patternId})` : segmentColor(a.key),
                  opacity: chosen && chosen.key !== a.key ? 0.35 : 1,
                }}
                data-testid="hero-donut-segment"
                data-selected={chosen?.key === a.key || undefined}
                data-key={a.key}
                data-part={a.part.toFixed(4)}
                data-pattern={a.key === 'fehlbetrag' ? 'hatch' : undefined}
              />
            ))}
          </g>
          {/* the gap: a „−“ at the start of its segment */}
          {arcs
            .filter((a) => a.key === 'fehlbetrag')
            .map((a) => {
              const at = ((-a.offset + Math.min(9, a.len / 2)) / outer) * 2 * Math.PI - Math.PI / 2;
              return (
                <text
                  key="minus"
                  x={C + OUTER.r * Math.cos(at)}
                  y={C + OUTER.r * Math.sin(at)}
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
          {!planned && progress.ratio !== null && progress.ratio > 0 && (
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
        {/* the ring is the button: a tap, Enter or Space switches the middle */}
        <button
          type="button"
          className="focus-ring absolute inset-0 rounded-full"
          onClick={toggle}
          aria-label={label}
          data-testid="hero-donut-toggle"
        >
          <span className={layer} style={{ opacity: !chosen && shown === 'percent' ? 1 : 0 }} aria-hidden="true" data-testid="hero-donut-view-percent">
            <Percent progress={progress} />
          </span>
          <span className={layer} style={{ opacity: !chosen && shown === 'amounts' ? 1 : 0 }} aria-hidden="true" data-testid="hero-donut-view-amounts">
            <Euros amounts={amounts} ring={px} box={box} />
          </span>
          {chosen && (
            <span className={layer} aria-hidden="true" data-testid="hero-donut-view-segment" data-key={chosen.key}>
              <Chosen seg={chosen} ring={px} box={box} />
            </span>
          )}
        </button>
        {/* rücklage-quelle-und-ring: every segment can be tapped – an invisible, wider band over it (≥ 44 px), focusable;
            Enter / Space choose it, again (or the middle, or outside) goes back */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden={donut.net === null || undefined} data-testid="hero-donut-hits">
          <g transform={`rotate(-90 ${C} ${C})`}>
            {arcs.map((a) => {
              const seg = donut.rows.find((r) => r.key === a.key)!;
              const pick = () => onSelect?.(chosen?.key === a.key ? null : a.key);
              return (
                <circle
                  key={a.key}
                  cx={C}
                  cy={C}
                  r={OUTER.r}
                  fill="none"
                  strokeWidth={Math.max(OUTER.width + 8, HIT_PX * unit)}
                  strokeLinecap="butt"
                  strokeDasharray={`${Math.max(a.len, 0.75)} ${outer}`}
                  strokeDashoffset={a.offset}
                  className="donut-hit cursor-pointer"
                  style={{ stroke: 'transparent', pointerEvents: 'stroke' }}
                  role="button"
                  tabIndex={0}
                  aria-label={segAria(seg)}
                  aria-pressed={chosen?.key === a.key}
                  onClick={(e) => {
                    e.stopPropagation();
                    pick();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      pick();
                    } else if (e.key === 'Escape' && chosen) onSelect?.(null);
                  }}
                  data-testid="hero-donut-hit"
                  data-segment={a.key}
                />
              );
            })}
          </g>
        </svg>
      </div>
      {/* which view: two dots */}
      <div className="mt-1.5 flex justify-center gap-1.5" aria-hidden="true" data-testid="hero-donut-dots">
        {(['percent', 'amounts'] as const).map((v) => (
          <span key={v} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: shown === v ? 'var(--donut-dot-on)' : 'var(--donut-dot-off)' }} data-active={shown === v || undefined} />
        ))}
      </div>
      <p className="mt-1.5 text-center text-[12px] leading-4 text-ink-mute" data-testid="hero-donut-basis">
        {t('donut.basis')}
      </p>
    </div>
  );
}

const LABEL = 'block text-[9px] font-semibold uppercase leading-[1.7] text-ink-soft';

/** view A: „58 %“ and „11 VON 19 / BEZAHLT“ */
function Percent({ progress }: { progress: Progress }) {
  const pct = progress.percent;
  return (
    <span className="num flex flex-col items-center whitespace-nowrap text-center">
      <span className="block leading-none text-ink" data-testid="hero-donut-percent">
        {pct === null ? (
          <span className="text-[36px] font-semibold">–</span>
        ) : (
          <>
            <span className="text-[36px] font-semibold">{pct}</span>
            <span className="ml-0.5 text-[20px] font-medium text-ink-soft">%</span>
          </>
        )}
      </span>
      <span className="mt-[14px] block tracking-[1.4px]" data-testid="hero-donut-sub">
        {pct === null ? (
          <span className={LABEL}>{t('donut.none')}</span>
        ) : pct === 100 ? (
          <span className={LABEL}>{t('donut.all')}</span>
        ) : (
          <>
            <span className={LABEL}>{t('donut.of', { x: progress.paid, n: progress.count })}</span>
            <span className={LABEL}>{t('donut.paid')}</span>
          </>
        )}
      </span>
    </span>
  );
}

/**
 * view B: „€ 3.120“ (cents small) / BEZAHLT, a short line, „€ 2.359,00“ / NOCH OFFEN. The big amount steps down
 * (24 → 20 → 18 px) until every line lies inside the inner ring and within the block's width – never wrapped.
 */
function Euros({ amounts, ring, box }: { amounts: RingAmounts; ring: number; box: RefObject<HTMLDivElement> }) {
  const block = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<number>(AMOUNT_SIZES[0]);
  const width = middleWidth(ring);
  const fit = () => {
    const el = block.current;
    const ringBox = box.current?.getBoundingClientRect();
    if (!el || !ringBox || ringBox.width === 0) return;
    const cx = ringBox.left + ringBox.width / 2;
    const cy = ringBox.top + ringBox.height / 2;
    const r = innerRadius(ringBox.width);
    const fits = (s: number) => {
      el.style.setProperty('--amount', `${s}px`);
      el.style.setProperty('--cents', `${Math.round((s * 14) / 24)}px`);
      const boxes: DOMRect[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walk.currentNode);
        for (const rect of range.getClientRects()) if (rect.width > 0) boxes.push(rect);
      }
      const rule = el.querySelector('[data-rule]')?.getBoundingClientRect();
      if (rule) boxes.push(rule);
      return insideCircle(boxes, cx, cy, r) && el.scrollWidth <= Math.ceil(width);
    };
    const s = amountSize(fits);
    el.style.setProperty('--amount', `${s}px`);
    el.style.setProperty('--cents', `${Math.round((s * 14) / 24)}px`);
    setSize(s);
  };
  // measure after every change of the amounts or of the ring (and once the fonts are there)
  const first = amounts.kind === 'planned' ? amounts.total : amounts.paid;
  const second = amounts.kind === 'planned' ? amounts.wealth : amounts.open;
  useLayoutEffect(fit, [amounts.kind, first, second, ring, width]);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [main, cents] = amounts.kind === 'none' ? ['–', ''] : splitCents(money(first));
  return (
    <span
      ref={block}
      className="num flex flex-col items-center whitespace-nowrap text-center"
      style={{ maxWidth: width, ['--amount' as string]: `${size}px`, ['--cents' as string]: `${Math.round((size * 14) / 24)}px` }}
      data-testid="hero-donut-amounts"
      data-size={size}
      data-kind={amounts.kind}
    >
      <span className="block leading-[1.15] text-ink" data-testid="hero-donut-paid">
        <span className="font-semibold" style={{ fontSize: 'var(--amount)' }}>
          {main}
        </span>
        {cents && (
          <span className="font-medium text-ink-soft" style={{ fontSize: 'var(--cents)' }}>
            {cents}
          </span>
        )}
      </span>
      <span className="mt-[9px] block text-[9px] font-semibold uppercase leading-none tracking-[1.4px] text-ink-soft" data-testid="hero-donut-paid-label">
        {t(amounts.kind === 'none' ? 'donut.none' : amounts.kind === 'planned' ? 'donut.planned' : 'donut.paid')}
      </span>
      {amounts.kind !== 'none' && (
        <>
          <span className="mb-[10px] mt-[11px] block h-px w-8" style={{ backgroundColor: 'var(--donut-rule)' }} data-rule="" />
          {amounts.kind === 'planned' ? (
            <>
              <span className="block text-[12px] font-medium leading-none text-ink" data-testid="hero-donut-wealth">
                {t('donut.wealthOf', { betrag: money(amounts.wealth) })}
              </span>
              <span className="mt-[7px] block text-[9px] font-semibold uppercase leading-none tracking-[1.2px] text-ink-soft" data-testid="hero-donut-wealth-label">
                {segmentName('vermoegen')}
              </span>
            </>
          ) : amounts.kind === 'open' ? (
            <>
              <span className="block text-[12px] font-medium leading-none text-ink" data-testid="hero-donut-open">
                {money(amounts.open)}
              </span>
              <span className="mt-[7px] block text-[9px] font-semibold uppercase leading-none tracking-[1.2px] text-ink-soft" data-testid="hero-donut-open-label">
                {t('donut.open')}
              </span>
            </>
          ) : (
            <span className="block text-[9px] font-semibold uppercase leading-none tracking-[1.2px] text-ink-soft" data-testid="hero-donut-all">
              {t('donut.all')}
            </span>
          )}
        </>
      )}
    </span>
  );
}

/**
 * rücklage-quelle-und-ring: the middle with a segment chosen – its name (9 px, capitals), the amount (24 px as in view B,
 * stepping down to fit) and „{x,x} % vom Gehalt“; the gap: „−€ X“ and „aus dem Polster“.
 */
function Chosen({ seg, ring, box }: { seg: Segment; ring: number; box: RefObject<HTMLDivElement> }) {
  const block = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<number>(AMOUNT_SIZES[0]);
  const width = middleWidth(ring);
  const m = segmentMiddle(seg);
  useLayoutEffect(() => {
    const el = block.current;
    const ringBox = box.current?.getBoundingClientRect();
    if (!el || !ringBox || ringBox.width === 0) return;
    const cx = ringBox.left + ringBox.width / 2;
    const cy = ringBox.top + ringBox.height / 2;
    const r = innerRadius(ringBox.width);
    const fits = (s: number) => {
      el.style.setProperty('--amount', `${s}px`);
      el.style.setProperty('--cents', `${Math.round((s * 14) / 24)}px`);
      const boxes = [...el.querySelectorAll('[data-fit]')].map((x) => x.getBoundingClientRect());
      return insideCircle(boxes, cx, cy, r) && el.scrollWidth <= Math.ceil(width);
    };
    setSize(amountSize(fits));
  }, [seg.key, seg.cents, ring, width, box]);
  const [main, cents] = splitCents(money(Math.abs(m.amount)));
  return (
    <span
      ref={block}
      className="num flex flex-col items-center whitespace-nowrap text-center"
      style={{ maxWidth: width, ['--amount' as string]: `${size}px`, ['--cents' as string]: `${Math.round((size * 14) / 24)}px` }}
      data-testid="hero-donut-chosen"
      data-size={size}
    >
      <span className="mb-[9px] block text-[9px] font-semibold uppercase leading-none tracking-[1.4px] text-ink-soft" data-fit="" data-testid="hero-donut-chosen-name">
        {segmentName(seg.key)}
      </span>
      <span className="block leading-[1.15] text-ink" data-fit="" data-testid="hero-donut-chosen-amount">
        <span className="font-semibold" style={{ fontSize: 'var(--amount)' }}>
          {m.gap ? `−${main}` : main}
        </span>
        <span className="font-medium text-ink-soft" style={{ fontSize: 'var(--cents)' }}>
          {cents}
        </span>
      </span>
      <span className="mt-[9px] block text-[12px] font-medium leading-none text-ink-soft" data-fit="" data-testid="hero-donut-chosen-share">
        {m.gap ? t('donut.seg.gap') : t('donut.seg.share', { prozent: pct1(m.share) })}
      </span>
    </span>
  );
}
