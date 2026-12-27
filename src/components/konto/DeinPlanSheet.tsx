import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { db } from '../../db/db';
import { setPlanMode, setSaving } from '../../db/kontoActions';
import { useKonto } from '../../db/useKonto';
import { amountToInput, currencySymbol, formatEUR, parseAmount } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { planRows, type PlanRow } from '../../lib/monthCard';
import { monthPlan, storedSavings, type BigPayment, type MonthPlan } from '../../lib/monthPlan';
import { addPeriods, monthName, monthOf, periodLabel, shortMonthName, yearOf } from '../../lib/period';
import { extraHint, setReason, haveSplit, leftMonths, reserveSummary, type LeftMonth, type ReserveSummary } from '../../lib/reserveSummary';
import { salaryMonth, salaryName } from '../../lib/salaryMonth';
import type { MonthStart } from '../../lib/activeMonth';
import { useMonthStart } from '../../lib/useToday';
import type { Dataset, Period, SavingSetting } from '../../lib/types';
import { BottomSheet } from '../BottomSheet';
import { AmountInput } from '../form';
import { AlertIcon, CheckIcon, ChevronDown } from '../Icons';
import { InfoTip } from '../InfoTip';
import { useMonthPlan } from './DeinMonatCard';
import { dueGroups, evenReason, planBar, planLegend, type LegendLine } from '../../lib/planLegend';
import { irregularYear, surplusHue } from '../../lib/grafiken';

const money = (v: number) => formatEUR(v, { fixed: true });
/** cents → „€ 461,00“ */
const eur = (c: number) => formatEUR(c / 100, { fixed: true });
const BUTTON = 'focus-ring inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-semibold';
const PRIMARY = 'focus-ring press btn-primary';

interface Props {
  ds: Dataset;
  active: Period;
  /** right after the setup: the recommended plan becomes the plan (when none was chosen) */
  fromSetup?: boolean;
  /** kept for the callers; the rows of ③ do not jump (plan-drei-antworten) */
  onJump?: (period: Period) => void;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
}

/**
 * „Dein Plan“ (plan-drei-antworten): three answers only – ① how much to set aside from this salary for the irregular
 * payments, ② how much of the Rücklage is there and what it must still pay, ③ what is left after everything. Below:
 * „Ansparen“ (the mode and the editor of single payments). The Polster has its own screen and is not here.
 * Every number: reserveSummary() over monthPlan() and the month cards; a tick in the month tab shows at once (the
 * data set is live).
 */
export function DeinPlanSheet({ ds, active, fromSetup, onClose, returnFocusTo }: Props) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const rows = useMemo(() => planRows(ds, plan, start), [ds, plan, start]);
  const sum = useMemo(() => reserveSummary({ ds, plan, settings, start }), [ds, plan, settings, start]);
  const left = useMemo(() => leftMonths(ds, plan, start), [ds, plan, start]);
  const reason = useMemo(() => setReason(ds, plan, sum, start), [ds, plan, sum, start]);
  // right after the setup: the recommendation is the plan (an existing choice stays)
  const adopted = useRef(false);
  useEffect(() => {
    if (!fromSetup || adopted.current || settings.planMode !== null) return;
    adopted.current = true;
    void setPlanMode(db, plan.recommended ?? 'even');
  }, [fromSetup, settings.planMode, plan.recommended]);
  // at most one warning on the screen, in the card it concerns: ① first, else ③
  const warnSet = sum.missing > 0;
  return (
    <BottomSheet flat title={t('plan2.title')} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col pb-2" data-testid="plan-sheet" data-mode={plan.mode}>
        <SetCard sum={sum} start={start} warn={warnSet} even={plan.mode === 'even'} evenWhy={evenReason(plan, sum)} reason={reason} />
        <YearSection ds={ds} active={active} start={start} />
        <DueCard sum={sum} active={active} start={start} />
        <LeftCard months={left} />
        <HowSection ds={ds} active={active} plan={plan} rows={rows} />
      </div>
    </BottomSheet>
  );
}

/** redesign-2-grafiken: one glass surface, sections separated by fine lines (no cards) */
const CARD = 'sheet-sec flex flex-col gap-2';
const H2 = 'text-[17px] font-medium text-ink';

/** 28 px / 700, the cents 16 px; with its sign (+, −) when asked */
function Amount({ cents, sign = false, big = false, className = '', testId }: { cents: number; sign?: boolean; big?: boolean; className?: string; testId: string }) {
  const text = eur(Math.abs(cents));
  const i = text.lastIndexOf(',');
  const prefix = sign ? (cents < 0 ? '−' : '+') : '';
  return (
    <span className={`num whitespace-nowrap font-light leading-none tabular-nums ${className}`} data-testid={testId} data-cents={cents}>
      <span className={big ? 't-big-sheet' : 'text-[28px]'}>
        {prefix}
        {i < 0 ? text : text.slice(0, i)}
      </span>
      {i >= 0 && <span className={big ? 'text-[24px]' : 'text-[16px]'}>{text.slice(i)}</span>}
    </span>
  );
}

/** a fold opened by a 44 px row (tap, Enter, Space); `open` by default when asked */
function Fold({ label, testId, defaultOpen = false, chevron = true, children }: { label: ReactNode; testId: string; defaultOpen?: boolean; chevron?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="flex flex-col" data-testid={testId} data-open={open || undefined}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={id}
        className="focus-ring -mx-2 flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-left text-[14px] font-medium text-accent-ink hover:bg-accent-soft"
        data-testid={`${testId}-toggle`}
      >
        {chevron ? <span>{label}</span> : label}
        {chevron && <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />}
      </button>
      {open && (
        <div id={id} data-testid={`${testId}-body`}>
          {children}
        </div>
      )}
    </div>
  );
}

/** a swatch of the legend: the same fill as its bar part (hatched stays hatched) */
function Swatch({ kind }: { kind: LegendLine['key'] }) {
  const id = `legend-new-${useId().replace(/:/g, '')}`;
  return (
    <svg className="h-3 w-3 shrink-0 overflow-hidden rounded-[3px]" viewBox="0 0 10 10" aria-hidden="true" data-testid="plan-legend-swatch" data-kind={kind}>
      {kind === 'fresh' && (
        <defs>
          <pattern id={id} patternUnits="userSpaceOnUse" width="4" height="10" patternTransform="rotate(45)">
            <rect width="4" height="10" style={{ fill: 'rgb(var(--reserve-neu-grund))' }} />
            <rect width="1.6" height="10" style={{ fill: 'rgb(var(--reserve-neu-schraffur))' }} />
          </pattern>
        </defs>
      )}
      {kind === 'have' && <rect width="10" height="10" style={{ fill: 'rgb(var(--reserve-vorhanden))' }} />}
      {kind === 'fresh' && <rect width="10" height="10" style={{ fill: `url(#${id})` }} />}
      {(kind === 'open' || kind === 'missing') && (
        <>
          <rect width="10" height="10" style={{ fill: 'rgb(var(--reserve-offen))' }} />
          <rect x="0.5" y="0.5" width="9" height="9" rx="1" style={{ fill: 'none', stroke: 'rgb(var(--reserve-offen-rand))', strokeWidth: 1, strokeDasharray: '2 2' }} />
        </>
      )}
    </svg>
  );
}

/**
 * aufraeumen-3, Board 20: the card on top – „Vom {Monat}-Gehalt zur Seite legen“, the amount, „Deckt alles, was im
 * {M} fällig ist.“ (M as „Wegen {M}“ of #81), the bar and its legend (Σ = nötig). Amount 0: the text as before.
 * haken-gruen-plan-klar: „Gleichmäßig“ says how the rate comes about instead (`evenWhy`; null: no sentence).
 */
function SetCard({ sum, start, warn, even, evenWhy, reason }: { sum: ReserveSummary; start: MonthStart; warn: boolean; even: boolean; evenWhy: ReturnType<typeof evenReason>; reason: { because: Period; after: number | null } }) {
  const split = haveSplit(sum, start);
  const legend = planLegend(sum, start, even);
  return (
    <section className={CARD} data-testid="plan-card-set" data-period={sum.salaryPeriod} aria-labelledby="plan-card-set-label">
      <h3 id="plan-card-set-label" className="text-[13px] font-normal text-ink-soft" data-testid="plan-set-title">
        {t('plan4.set.title', { gehalt: salaryName(sum.salaryPeriod, start) })}
      </h3>
      {sum.toSet === 0 ? (
        <p className="flex items-center gap-2 text-[17px] font-semibold text-ink" data-testid="plan-set-zero">
          {t('plan3.set.zero')}
          <CheckIcon size={18} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
        </p>
      ) : (
        <Amount cents={sum.toSet} big className="text-ink" testId="plan-set-amount" />
      )}
      {sum.extra && even && (
        <p className="num text-[13px] text-ink-soft" data-testid="plan-set-extra">
          {t('plan3.row.extra', { betrag: eur(sum.extra.cents), zahlung: sum.extra.because.join(', ') })}
        </p>
      )}
      {sum.toSet > 0 && even && evenWhy === null ? null : sum.toSet > 0 ? (
        <p className={`num flex items-start gap-1.5 text-[14px] leading-snug ${warn ? 'font-medium text-warn' : 'text-ink-soft'}`} data-testid="plan-set-state" data-warn={warn || undefined} data-because={even ? undefined : reason.because}>
          {warn && <AlertIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span>{!even || evenWhy === null ? t('plan4.set.covers', { monat: monthName(reason.because) }) : evenWhy === 'twelfth' ? t('plan6.set.twelfth') : t('plan6.set.more', { monat: monthName(evenWhy.until) })}</span>
        </p>
      ) : sum.covered ? (
        <p className="num text-[14px] leading-snug text-ink-soft" data-testid="plan-set-state" data-covered="">
          {t('plan3.set.covered', { monat: monthName(sum.horizon) })}
        </p>
      ) : null}
      {split.kind === 'all' ? (
        <p className="num flex items-start gap-1.5 text-[14px] leading-snug text-paid-ink" data-testid="plan-have-state" data-covered="" data-state="all">
          <CheckIcon size={16} strokeWidth={2.6} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('plan3.have.allThere', { monat: monthName(split.horizon) })}
        </p>
      ) : (
        <>
          <HaveBar pct={planBar(sum, even).pct} />
          <ul className="num flex flex-col gap-1 text-[14px]" data-testid="plan-legend" data-needed={sum.needed}>
            {legend.map((l) => (
              <li key={`${l.key}-${l.name}`} className="flex items-center gap-2" data-testid="plan-legend-row" data-key={l.key} data-cents={l.cents}>
                <Swatch kind={l.key} />
                <span className="min-w-0 flex-1 text-ink-soft">{l.name}</span>
                <span className="shrink-0 font-semibold text-ink">{eur(l.cents)}</span>
              </li>
            ))}
          </ul>
          {sum.missing > 0 && (
            <p className="num flex items-start gap-1.5 text-[14px] leading-snug text-ink" data-testid="plan-have-state" data-state="miss">
              {t('plan3.have.miss', { betrag: eur(sum.missing), monat: monthName(sum.horizon) })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** the bar: vorhanden (filled) · this salary (hatched) · noch offen (the track, edged) – in % of what is needed */
function HaveBar({ pct }: { pct: [number, number, number] }) {
  const id = `reserve-new-${useId().replace(/:/g, '')}`;
  const [have, fresh, open] = pct;
  return (
    <svg
      className="block h-2.5 w-full overflow-hidden rounded-full"
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      data-testid="plan-have-bar"
      data-have={have}
      data-new={fresh}
      data-open={open}
    >
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width="4" height="10" patternTransform="rotate(45)">
          <rect width="4" height="10" style={{ fill: 'rgb(var(--reserve-neu-grund))' }} />
          <rect width="1.6" height="10" style={{ fill: 'rgb(var(--reserve-neu-schraffur))' }} />
        </pattern>
      </defs>
      <rect width="100" height="10" style={{ fill: 'rgb(var(--reserve-offen))' }} />
      <rect width={have} height="10" style={{ fill: 'rgb(var(--reserve-vorhanden))' }} />
      <rect x={have} width={fresh} height="10" style={{ fill: `url(#${id})` }} />
      {open > 0 && <rect x={have + fresh + 0.4} y="0.6" width={Math.max(0, open - 0.8)} height="8.8" rx="1" vectorEffect="non-scaling-stroke" style={{ fill: 'none', stroke: 'rgb(var(--reserve-offen-rand))', strokeWidth: 1, strokeDasharray: '2 2' }} />}
    </svg>
  );
}

/**
 * aufraeumen-3, Board 20: ONE list „Fällig“ instead of „Wofür?“ and „Als Nächstes fällig“ – the open payments by due
 * month (the month name as a heading), name and full amount, „€ X schon da“ when saved; the paid ones folded behind
 * „Bezahlt im {Monat} ({n})“; „Alle anzeigen ›“ at the end.
 */
function DueCard({ sum, active, start }: { sum: ReserveSummary; active: Period; start: MonthStart }) {
  const [all, setAll] = useState(false);
  const shown = all ? sum.next : sum.next.slice(0, 5);
  if (sum.next.length === 0 && sum.paid.length === 0) return null;
  return (
    <section className={CARD} data-testid="plan-card-due" aria-labelledby="plan-card-due-label">
      <h3 id="plan-card-due-label" className={H2}>
        {t('plan4.due')}
      </h3>
      {dueGroups(shown).map((g) => (
        <div key={g.period} className="flex flex-col" data-testid="plan-due-group" data-period={g.period}>
          <h4 className="pt-1 text-[13px] font-normal text-ink-soft" data-testid="plan-due-month">
            {monthName(g.period)}
          </h4>
          <ul className="num flex flex-col divide-y divide-line text-[14px]">
            {g.payments.map((p) => (
              <li key={p.key} className="flex items-baseline justify-between gap-3 py-2" data-testid="plan-next-row" data-name={p.name} data-period={p.period} data-cents={p.amount}>
                <span className="min-w-0">
                  <span className="block truncate text-ink">{p.name}</span>
                  {p.saved > 0 && (
                    <span className="block text-[13px] leading-5 text-ink-mute" data-testid="plan-next-sub">
                      {t('plan4.due.saved', { betrag: eur(p.saved) })}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-ink">{eur(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {sum.paid.length > 0 && (
        <Fold label={t('plan4.due.paid', { monat: monthName(active), n: sum.paid.length })} testId="plan-due-paid">
          <ul className="num flex flex-col divide-y divide-line text-[14px]">
            {sum.paid.map((p) => (
              <li key={p.key} className="anim-row-in flex items-baseline justify-between gap-3 py-2 text-ink-mute" data-testid="plan-paid-row" data-name={p.name} data-cents={p.actual}>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate">
                    <CheckIcon size={14} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
                    {p.name}
                    <span className="sr-only">{t('plan3.have.paid')}</span>
                  </span>
                  {p.extra > 0 && (
                    <span className="block text-[13px] leading-5 text-ink-soft" data-testid="plan-paid-extra" data-where={p.where?.kind}>
                      {extraHint(p, start)}
                    </span>
                  )}
                </span>
                <span className="shrink-0">{eur(p.actual)}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
      {sum.next.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={`${BUTTON} -ml-2 self-start px-2 text-accent-ink`} data-testid="plan-next-all">
          {t(all ? 'plan3.have.less' : 'plan3.have.all')}
        </button>
      )}
    </section>
  );
}

/**
 * „Überschuss der nächsten Monate“ (redesign-2-grafiken, Board 28): one column per month on a striped background,
 * its height relative to the largest, its colour by the share of THAT month's salary (surplusHue). Below: the amount
 * with + / −, then the month; without an entered salary „mit € 4.000 geplant“ below it (haken-gruen-plan-klar).
 */
function LeftCard({ months }: { months: LeftMonth[] }) {
  const max = Math.max(1, ...months.map((m) => Math.abs(m.left ?? 0)));
  return (
    <section className={CARD} data-testid="plan-card-left" aria-labelledby="plan-card-left-label">
      <h3 id="plan-card-left-label" className={H2}>
        {t('plan4.left')}
      </h3>
      <ul className="num mt-1 flex items-start justify-around gap-4" data-testid="plan-left-months">
        {months.map((m) => {
          const h = m.left === null || m.left === 0 ? 0 : Math.max(8, Math.round((Math.abs(m.left) / max) * 70));
          const hue = surplusHue((m.left ?? 0) / 100, m.salary);
          const planned = m.estimated && m.salary !== null ? t('plan6.left.planned', { betrag: formatEUR(m.salary) }) : null;
          const aria = `${periodLabel(m.period)}: ${m.left === null ? t('plan2.noSalary') : `${m.left < 0 ? '−' : '+'}${eur(Math.abs(m.left))}`}${planned ? `, ${planned}` : ''}`;
          return (
            <li
              key={m.period}
              className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
              data-testid="plan-left-row"
              data-period={m.period}
              data-cents={m.left ?? undefined}
              data-planned={m.estimated || undefined}
              data-hue={Math.round(hue)}
              aria-label={aria}
            >
              <span className="bar-rest relative block h-[70px] w-[46px] overflow-hidden rounded-[14px]" aria-hidden="true">
                {h > 0 && <span className="surplus-fill absolute inset-x-0 bottom-0 rounded-[14px]" style={{ height: h, '--surplus-hue': hue } as CSSProperties} data-testid="plan-left-bar" />}
              </span>
              <span className="whitespace-nowrap text-[14px] font-medium text-ink" data-testid="plan-left-amount">
                {m.left === null ? '–' : `${m.left < 0 ? '−' : '+'}${eur(Math.abs(m.left))}`}
              </span>
              <span className="text-[13px] text-ink-soft" data-testid="plan-left-month">
                {monthName(m.period)}
              </span>
              {planned && (
                <span className="-mt-1 text-center text-[12px] leading-4 text-ink-mute" data-testid="plan-left-planned">
                  {planned}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * „Unregelmäßig, nächste 12 Monate“ (redesign-2-grafiken, Board 28): one column per month from the month after the
 * active one, the next month green, the others neutral. The amount above (no €), the month letter below; a month
 * without payments as a flat line.
 */
function YearSection({ ds, active, start }: { ds: Dataset; active: Period; start: MonthStart }) {
  const year = useMemo(() => irregularYear(ds, active, start), [ds, active, start]);
  const max = Math.max(1, ...year.bars.map((b) => b.cents));
  const n = year.bars.length;
  const w = 23.7;
  const step = n > 1 ? (350 - w) / (n - 1) : 0;
  const label = t('plan5.year.aria', { teile: year.bars.map((b) => `${monthName(b.period)} ${eur(b.cents)}`).join(', ') });
  return (
    <section className={CARD} data-testid="plan-card-year" data-total={year.total} aria-labelledby="plan-card-year-label">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="plan-card-year-label" className={H2}>
          {t('plan5.year')}
        </h3>
        <span className="num shrink-0 text-[13px] text-ink-soft" data-testid="plan-year-total">
          {eur(year.total)}
        </span>
      </div>
      <svg className="mt-1 block h-auto w-full" viewBox="0 0 350 130" role="img" aria-label={label} data-testid="plan-year-chart">
        {year.bars.map((b, i) => {
          const x = i * step;
          const cx = x + w / 2;
          const h = b.cents > 0 ? Math.max(5.2, (b.cents / max) * 94) : 0;
          return (
            <g key={b.period} data-testid="plan-year-bar" data-period={b.period} data-cents={b.cents} data-next={b.next || undefined}>
              {h > 0 ? (
                <rect x={x} y={112 - h} width={w} height={h} rx={5} style={{ fill: b.next ? 'rgb(var(--hero-progress))' : 'var(--year-bar)' }} />
              ) : (
                <rect x={x} y={110} width={w} height={2} rx={1} style={{ fill: 'var(--line)' }} />
              )}
              {h > 0 && (
                <text x={cx} y={112 - h - 5} textAnchor="middle" fontSize="10" className="num" style={{ fill: 'rgb(var(--c-ink))' }}>
                  {yearAmount(b.cents)}
                </text>
              )}
              <text x={cx} y={128} textAnchor="middle" fontSize="11" style={{ fill: 'rgb(var(--c-ink-soft))' }}>
                {b.letter}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

/** 88900 → „889“, 78180 → „781,80“ (no €) */
function yearAmount(cents: number): string {
  return formatEUR(cents / 100, { fixed: cents % 100 !== 0 }).replace(/€/g, '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
}

/**
 * aufraeumen-1, E: one row „Ansparen“ · „{Gleichmäßig|Bei Fälligkeit|Eigene} ›“. A tap folds the choice open below
 * (no second heading): „Gleichmäßig · empfohlen“ / „Bei Fälligkeit“ („Eigene“ only when payments were changed on their
 * own), the explanation as ⓘ, and „Einzelne Zahlungen anpassen ›“ – the editor of the single payments as before.
 */
function HowSection({ ds, active, plan, rows }: { ds: Dataset; active: Period; plan: MonthPlan; rows: PlanRow[] }) {
  const [edit, setEdit] = useState(false);
  const current = t(plan.mode === 'even' ? 'plan2.mode.even' : plan.mode === 'due' ? 'plan2.mode.due' : 'plan3.how.custom');
  const options = [
    { value: 'even' as const, label: t('plan2.mode.even'), note: t('plan3.how.recommended') },
    { value: 'due' as const, label: t('plan2.mode.due'), note: null },
    ...(plan.mode === 'custom' ? [{ value: 'custom' as const, label: t('plan3.how.custom'), note: null }] : []),
  ];
  const label = (
    <>
      <span className="text-ink">{t('plan3.how')}</span>
      <span className="shrink-0" data-testid="plan-how-mode">
        {current} ›
      </span>
    </>
  );
  return (
    <section className="sheet-sec flex flex-col" data-testid="plan-mode">
      <Fold label={label} chevron={false} testId="plan-how">
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-center gap-1">
            <div className={`grid flex-1 gap-1 rounded-2xl bg-control-track p-1 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="radiogroup" aria-label={t('plan3.how')}>
              {options.map((o) => {
                const on = plan.mode === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => o.value !== 'custom' && void setPlanMode(db, o.value)}
                    className={`focus-ring flex min-h-12 flex-col items-center justify-center rounded-xl px-2 py-1.5 text-[15px] font-semibold ${on ? 'bg-control text-ink shadow-card' : 'text-ink-soft'}`}
                    data-testid={`plan-mode-${o.value}`}
                  >
                    {o.label}
                    {o.note && (
                      <span className="text-[12px] font-semibold leading-4 text-accent-ink" data-testid={`plan-recommended-${o.value}`}>
                        {o.note}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <InfoTip label={`Erklärung: ${t('plan3.how')}`} title={t('plan3.how')} className="shrink-0" testId="plan-mode-info">
              <p>{t(plan.mode === 'due' ? 'plan2.mode.due.info' : plan.mode === 'even' ? 'plan2.mode.even.info' : 'plan2.mode.custom.info')}</p>
            </InfoTip>
          </div>
          {plan.mode === 'custom' && (
            <span className="self-start rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-semibold text-accent-ink" data-testid="plan-custom">
              {t('plan2.custom')}
            </span>
          )}
          <button type="button" onClick={() => setEdit(!edit)} aria-expanded={edit} className={`${BUTTON} -ml-2 self-start px-2 text-accent-ink`} data-testid="plan-payments-open">
            {t('plan3.how.edit')}
          </button>
          {edit && <Payments ds={ds} active={active} plan={plan} rows={rows} />}
        </div>
      </Fold>
    </section>
  );
}

/** „Okt“ in the year of the active month, „Okt 27“ in another year (plan-optionen) */
export function rowMonth(period: Period, active: Period): string {
  return yearOf(period) === yearOf(active) ? shortMonthName(monthOf(period)) : `${shortMonthName(monthOf(period))} ${String(yearOf(period)).slice(2)}`;
}

/** „Große Zahlungen“: every big payment of the next 12 months, by date, with its state and „ändern“. */
function Payments({ ds, active, plan, rows }: { ds: Dataset; active: Period; plan: MonthPlan; rows: PlanRow[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const start = useMonthStart();
  return (
    <div className="flex flex-col gap-2" data-testid="plan-payments">
      <p className="text-[13px] font-medium text-ink-mute">{t('plan2.payments')}</p>
      {plan.payments.length === 0 ? (
        <p className="text-[15px] text-ink-soft">{t('plan2.payments.empty')}</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-edge bg-field px-4">
          {plan.payments.map((p) => (
            <li key={p.key} className="py-3" data-testid="plan-payment" data-name={p.name} data-mode={p.mode}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[15px] font-semibold text-ink">{p.name}</span>
                <span className="num shrink-0 text-[15px] font-semibold text-ink">{money(p.amount)}</span>
              </div>
              <div className="num mt-0.5 flex items-center justify-between gap-3 text-[13px] leading-5 text-ink-mute">
                <span data-testid="plan-payment-state">{stateText(p, start)}</span>
                {p.positionId && (
                  <button
                    type="button"
                    onClick={() => setEditing(editing === p.key ? null : p.key)}
                    aria-expanded={editing === p.key}
                    className="focus-ring -my-2 h-11 shrink-0 rounded-lg px-2 text-[14px] font-medium text-accent-ink hover:bg-accent-soft"
                    data-testid="plan-payment-edit"
                  >
                    {t('plan2.pay.edit')}
                  </button>
                )}
              </div>
              {p.saved > 0 && (
                <p className="num text-[13px] leading-5 text-ink-mute" data-testid="plan-payment-saved">
                  {p.rest > 0 ? t('plan2.pay.saved', { betrag: money(p.saved), monat: monthName(p.period), rest: money(p.rest) }) : t('plan2.pay.savedAll', { betrag: money(p.saved) })}
                </p>
              )}
              {editing === p.key && p.positionId && <PaymentEditor ds={ds} active={active} plan={plan} rows={rows} payment={p} start={start} onDone={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function stateText(p: BigPayment, start: MonthStart): string {
  if (p.mode === 'even') return t('plan2.pay.even');
  if (p.mode === 'spread' && p.rates > 0) return t('plan2.pay.spread', { n: p.rates, betrag: money(p.rate), monat: monthName(p.start!) });
  if (p.mode === 'once' && p.salaryMonth) {
    const gehalt = salaryName(p.salaryMonth, start);
    return p.atDue > 0 ? t('plan2.pay.oncePart', { betrag: money(p.fromSalary), gehalt }) : t('plan2.pay.once', { gehalt });
  }
  if (p.mode === 'range' && p.start && p.end) {
    if (p.start === p.end) return t('plan2.pay.once', { gehalt: salaryName(p.start, start) });
    return t('plan2.pay.range', { von: monthName(salaryMonth(p.start, start)), bis: monthName(salaryMonth(p.end, start)) });
  }
  return t('plan2.pay.due', { monat: monthName(p.period) });
}

type Choice = 'due' | 'spread' | 'all' | 'part' | 'range';

/** at most 4 months of the preview */
const PREVIEW_ROWS = 4;

/**
 * „im {Monat} zahlen“, „Ansparen ab {Monat}“ (the rate is computed), „Komplett vom {Monat}-Gehalt“, „Teilbetrag vom
 * {Monat}-Gehalt: € …“ (the rest when due) and (plan-optionen) „Aufteilen: vom {Monat}- bis {Monat}-Gehalt“ – the
 * salaries from the next one up to the month it is due. Live below: the months whose Überschuss changes, before →
 * after (at most 4, worse ones in the warn token). Only „Übernehmen“ saves.
 */
function PaymentEditor({
  ds,
  active,
  plan,
  rows,
  payment,
  start,
  onDone,
}: {
  ds: Dataset;
  active: Period;
  plan: MonthPlan;
  rows: PlanRow[];
  payment: BigPayment;
  start: MonthStart;
  onDone: () => void;
}) {
  const { settings } = useKonto();
  const first = plan.first.period;
  const initial: Choice =
    payment.mode === 'once' ? (payment.partial ? 'part' : 'all') : payment.mode === 'range' ? 'range' : payment.mode === 'spread' || payment.mode === 'even' ? 'spread' : 'due';
  const [choice, setChoice] = useState<Choice>(initial);
  const [from, setFrom] = useState<Period>(payment.mode === 'spread' ? (payment.start ?? first) : first);
  const [salary, setSalary] = useState<Period>(payment.salaryMonth ?? first);
  const [part, setPart] = useState(payment.partial ? amountToInput(payment.fromSalary) : '');
  const [rangeFrom, setRangeFrom] = useState<Period>(payment.mode === 'range' ? (payment.start ?? first) : first);
  const [rangeTo, setRangeTo] = useState<Period>(payment.mode === 'range' ? (payment.end ?? payment.period) : payment.period);
  const partField = useRef<HTMLInputElement>(null);
  const months: Period[] = [];
  for (let p = first; p <= payment.period; p = addPeriods(p, 1)) months.push(p);
  // coming from „Gleichmäßig“: every other big payment keeps saving up from the next salary
  const others = useMemo(
    (): Record<string, SavingSetting> =>
      plan.mode === 'even'
        ? Object.fromEntries(plan.payments.filter((x) => x.positionId && x.positionId !== payment.positionId).map((x) => [x.positionId!, { mode: 'spread', startMonth: first } as SavingSetting]))
        : {},
    [plan, payment.positionId, first],
  );
  /** the part in cents, or null while nothing valid is typed */
  const partCents = (text: string): number | null => {
    const v = text.trim() === '' ? null : parseAmount(text);
    return v === null || v <= 0 ? null : Math.round(v * 100);
  };
  // the setting the editor stands on; null while a part is not typed yet
  const draft: SavingSetting | null =
    choice === 'due'
      ? { mode: 'due' }
      : choice === 'spread'
        ? { mode: 'spread', startMonth: from }
        : choice === 'all'
          ? { mode: 'once', salaryMonth: salary }
          : choice === 'range'
            ? { mode: 'range', fromSalaryMonth: rangeFrom, toSalaryMonth: rangeTo }
            : partCents(part) === null
              ? null
              : { mode: 'once', salaryMonth: salary, amount: partCents(part)! };
  const key = JSON.stringify(draft);
  // the preview: the plan as it is after „Übernehmen“ („Eigener Plan“ with this one payment changed)
  const preview = useMemo(() => {
    if (!draft) return null;
    const savings = { ...storedSavings(ds), ...others, [payment.positionId!]: draft };
    const next = planRows(ds, monthPlan(ds, active, settings, start, { mode: 'custom', savings }), start);
    return next
      .map((r, i) => ({ period: r.period, was: rows[i]?.left ?? null, now: r.left }))
      .filter((r) => r.was !== null && r.now !== null && Math.round(r.was * 100) !== Math.round(r.now * 100));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ds, active, settings, start, rows, others, payment.positionId]);
  const apply = () => {
    if (!draft) return;
    void setSaving(db, { [payment.positionId!]: draft }, others);
    onDone();
  };
  const pick = (c: Choice) => {
    setChoice(c);
    if (c === 'part') window.setTimeout(() => partField.current?.focus(), 0);
  };
  const select = (value: Period, options: Period[], onChange: (p: Period) => void, label: string, testId: string, name: (p: Period) => string) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Period)}
      className="focus-ring h-10 min-w-0 rounded-lg border border-control-edge bg-field px-2 text-[15px] text-ink"
      aria-label={label}
      data-testid={testId}
    >
      {options.map((m) => (
        <option key={m} value={m}>
          {name(m)}
        </option>
      ))}
    </select>
  );
  const gehalt = (m: Period) => salaryName(m, start);
  const radio = (c: Choice, testId: string) => (
    <input type="radio" name={`pay-${payment.key}`} checked={choice === c} onChange={() => pick(c)} className="h-5 w-5 shrink-0 accent-[rgb(var(--c-accent))]" data-testid={testId} />
  );
  return (
    <fieldset className="mt-3 flex flex-col gap-2 rounded-xl bg-control p-3" data-testid="plan-payment-editor">
      <legend className="sr-only">{t('plan2.pay.when', { zahlung: payment.name })}</legend>
      <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
        {radio('due', 'plan-payment-due')}
        {t('plan2.pay.due', { monat: monthName(payment.period) })}
      </label>
      <label className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink">
        {radio('spread', 'plan-payment-spread')}
        {t('plan2.pay.from')}
        {select(from, months, (p) => (setFrom(p), setChoice('spread')), t('plan2.pay.from'), 'plan-payment-from', monthName)}
      </label>
      <label className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink">
        {radio('all', 'plan-payment-all')}
        {t('plan2.pay.onceAll')}
        {select(salary, months, (p) => (setSalary(p), setChoice('all')), t('plan2.pay.salary'), 'plan-payment-all-salary', gehalt)}
      </label>
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink">
        <label className="flex items-center gap-3">
          {radio('part', 'plan-payment-part')}
          {t('plan2.pay.oncePartLabel')}
        </label>
        {select(salary, months, (p) => (setSalary(p), setChoice('part')), t('plan2.pay.salary'), 'plan-payment-part-salary', gehalt)}
        <span className="flex items-center rounded-lg border border-control-edge bg-field px-2">
          <span className="mr-1 text-ink-mute">{currencySymbol()}</span>
          <AmountInput
            ref={partField}
            value={part}
            onChange={setPart}
            onFocus={() => setChoice('part')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                apply();
              }
            }}
            enterKeyHint="done"
            aria-label={t('plan2.pay.partAmount')}
            placeholder="0,00"
            size={Math.max(6, part.length + 1)}
            className="num h-10 w-auto max-w-[10ch] bg-transparent text-right text-[15px] text-ink outline-none placeholder:text-ink-faint"
            data-testid="plan-payment-part-amount"
          />
        </span>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink">
        <label className="flex items-center gap-3">
          {radio('range', 'plan-payment-range')}
          {t('plan2.pay.rangeLabel')}
        </label>
        {select(
          rangeFrom,
          months,
          (p) => {
            setRangeFrom(p);
            if (rangeTo < p) setRangeTo(p);
            setChoice('range');
          },
          t('plan2.pay.rangeFrom'),
          'plan-payment-range-from',
          gehalt,
        )}
        <span>{t('plan2.pay.rangeTo')}</span>
        {select(
          rangeTo,
          months.filter((m) => m >= rangeFrom),
          (p) => (setRangeTo(p), setChoice('range')),
          t('plan2.pay.rangeLast'),
          'plan-payment-range-to',
          gehalt,
        )}
      </div>
      {preview && (
        <div className="flex flex-col gap-0.5 px-1 pt-1 text-[13px] leading-5 text-ink-mute" data-testid="plan-preview" aria-live="polite">
          <p className="font-medium">{t('plan2.preview')}</p>
          {preview.length === 0 ? (
            <p data-testid="plan-preview-none">{t('plan2.preview.none')}</p>
          ) : (
            preview.slice(0, PREVIEW_ROWS).map((r) => (
              <p key={r.period} className={`num flex justify-between gap-3 ${r.now! < r.was! ? 'text-warn' : ''}`} data-testid="plan-preview-row" data-period={r.period} data-worse={r.now! < r.was! || undefined}>
                <span>{rowMonth(r.period, active)}</span>
                <span>
                  {money(r.was!)} → {money(r.now!)}
                </span>
              </p>
            ))
          )}
        </div>
      )}
      <button type="button" onClick={apply} disabled={!draft} className={`${PRIMARY} self-end disabled:opacity-50`} data-testid="plan-payment-apply">
        {t('plan2.apply')}
      </button>
    </fieldset>
  );
}
