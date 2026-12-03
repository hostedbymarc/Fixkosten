import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { db } from '../../db/db';
import { setPlanMode, setSaving, setSpielgeld } from '../../db/kontoActions';
import { useKonto } from '../../db/useKonto';
import { periodStartDate } from '../../lib/kontoBalance';
import { amountToInput, currencySymbol, formatEUR, parseAmount } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { planRows, type PlanRow } from '../../lib/monthCard';
import { monthPlan, storedSavings, type BigPayment, type MonthPlan } from '../../lib/monthPlan';
import { addPeriods, monthName, monthOf, periodLabel, shortMonthName, yearOf } from '../../lib/period';
import { extraHint, haveState, leftMonths, reserveSummary, type LeftMonth, type ReserveSummary } from '../../lib/reserveSummary';
import { salaryMonth, salaryName } from '../../lib/salaryMonth';
import type { MonthStart } from '../../lib/activeMonth';
import { useMonthStart } from '../../lib/useToday';
import type { Dataset, Period, SavingSetting } from '../../lib/types';
import { BottomSheet } from '../BottomSheet';
import { AmountInput } from '../form';
import { AlertIcon, CheckIcon, ChevronDown } from '../Icons';
import { InfoTip } from '../InfoTip';
import { useMonthPlan } from './DeinMonatCard';

const money = (v: number) => formatEUR(v, { fixed: true });
/** cents → „€ 461,00“ */
const eur = (c: number) => formatEUR(c / 100, { fixed: true });
const BUTTON = 'focus-ring inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-semibold';
const PRIMARY = `${BUTTON} bg-accent text-white hover:bg-accent-hover`;
/** „15.12.“ */
const shortDate = (d: string | null) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.` : '');

interface Props {
  ds: Dataset;
  active: Period;
  /** opened from the pill: the Spielgeld is editable at once */
  editSpielgeld?: boolean;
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
 * „Wie wird angespart?“ (the mode and the editor of single payments). The Polster has its own screen and is not here.
 * Every number: reserveSummary() over monthPlan() and the month cards; a tick in the month tab shows at once (the
 * data set is live).
 */
export function DeinPlanSheet({ ds, active, editSpielgeld, fromSetup, onClose, returnFocusTo }: Props) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const rows = useMemo(() => planRows(ds, plan, start), [ds, plan, start]);
  const sum = useMemo(() => reserveSummary({ ds, plan, settings, start }), [ds, plan, settings, start]);
  const left = useMemo(() => leftMonths(ds, plan, start), [ds, plan, start]);
  // right after the setup: the recommendation is the plan (an existing choice stays)
  const adopted = useRef(false);
  useEffect(() => {
    if (!fromSetup || adopted.current || settings.planMode !== null) return;
    adopted.current = true;
    void setPlanMode(db, plan.recommended ?? 'even');
  }, [fromSetup, settings.planMode, plan.recommended]);
  // at most one warning on the screen, in the card it concerns: ① first, else ③
  const warnSet = sum.missing > 0;
  const warnLeft = !warnSet && left[0]?.left !== null && left[0]!.left! < 0;
  return (
    <BottomSheet title={t('plan2.title')} subtitle={<span data-testid="plan-sub">{t('plan3.sub', { gehalt: salaryName(sum.salaryPeriod, start) })}</span>} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col gap-4 pb-2" data-testid="plan-sheet" data-mode={plan.mode}>
        <SetCard sum={sum} start={start} warn={warnSet} even={plan.mode === 'even'} />
        <HaveCard sum={sum} plan={plan} start={start} />
        <LeftCard months={left} warn={warnLeft} spielgeld={plan.spielgeld} editSpielgeld={!!editSpielgeld} />
        <HowSection ds={ds} active={active} plan={plan} rows={rows} />
      </div>
    </BottomSheet>
  );
}

const CARD = 'glass glass-tile surface flex flex-col gap-2 p-4';
const LABEL = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-mute';

/** 28 px / 700, the cents 16 px; with its sign (+, −) when asked */
function Amount({ cents, sign = false, className = '', testId }: { cents: number; sign?: boolean; className?: string; testId: string }) {
  const text = eur(Math.abs(cents));
  const i = text.lastIndexOf(',');
  const prefix = sign ? (cents < 0 ? '−' : '+') : '';
  return (
    <span className={`num whitespace-nowrap font-bold leading-none tabular-nums ${className}`} data-testid={testId} data-cents={cents}>
      <span className="text-[28px]">
        {prefix}
        {i < 0 ? text : text.slice(0, i)}
      </span>
      {i >= 0 && <span className="text-[16px]">{text.slice(i)}</span>}
    </span>
  );
}

/** a fold opened by a 44 px row (tap, Enter, Space); `open` by default when asked */
function Fold({ label, testId, defaultOpen = false, children }: { label: ReactNode; testId: string; defaultOpen?: boolean; children: ReactNode }) {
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
        <span>{label}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} data-testid={`${testId}-body`}>
          {children}
        </div>
      )}
    </div>
  );
}

/** ① ZUR SEITE LEGEN */
function SetCard({ sum, start, warn, even }: { sum: ReserveSummary; start: MonthStart; warn: boolean; even: boolean }) {
  const monat = monthName(sum.horizon);
  const listed = sum.rows.reduce((a, r) => a + (r.amount ?? 0), 0);
  return (
    <section className={CARD} data-testid="plan-card-set" data-period={sum.salaryPeriod} aria-labelledby="plan-card-set-label">
      <h3 id="plan-card-set-label" className={LABEL}>
        {t('plan3.set')}
      </h3>
      {sum.toSet === 0 ? (
        <p className="flex items-center gap-2 text-[17px] font-semibold text-ink" data-testid="plan-set-zero">
          {t('plan3.set.zero')}
          <CheckIcon size={18} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
        </p>
      ) : (
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Amount cents={sum.toSet} className="text-ink" testId="plan-set-amount" />
          <span className="text-[13px] text-ink-soft" data-testid="plan-set-from">
            {t('plan3.set.from', { gehalt: salaryName(sum.salaryPeriod, start) })}
          </span>
        </p>
      )}
      {sum.extra && even && (
        <p className="num text-[13px] text-ink-soft" data-testid="plan-set-extra">
          {t('plan3.row.extra', { betrag: eur(sum.extra.cents), zahlung: sum.extra.because.join(', ') })}
        </p>
      )}
      {sum.covered ? (
        <p className="num text-[14px] leading-snug text-ink-soft" data-testid="plan-set-state" data-covered="">
          {t('plan3.set.covered', { monat })}
        </p>
      ) : (
        <p className={`num flex items-start gap-1.5 text-[14px] leading-snug ${warn ? 'font-medium text-warn' : 'text-ink-soft'}`} data-testid="plan-set-state" data-warn={warn || undefined}>
          {warn && <AlertIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
          {t('plan3.set.missing', { monat, betrag: eur(sum.short) })}
        </p>
      )}
      {sum.rows.length > 0 && (
        <Fold label={sum.rows.length === 1 ? t('plan3.set.what.one') : t('plan3.set.what', { n: sum.rows.length })} testId="plan-set-what">
          <ul className="num flex flex-col divide-y divide-line text-[14px]">
            {sum.rows.map((r) => (
              <li key={r.key} className="flex items-baseline justify-between gap-3 py-2" data-testid="plan-set-row" data-name={r.name} data-cents={r.amount ?? undefined}>
                <span className="min-w-0">
                  <span className="block truncate text-ink">{r.name}</span>
                  <span className="block text-[12px] leading-4 text-ink-mute" data-testid="plan-set-row-sub">
                    {[r.key === 'monthly' ? null : r.date ? t('plan3.row.due', { datum: shortDate(r.date) }) : t('plan3.row.dueMonth', { monat: monthName(r.period) }), even ? (r.key === 'monthly' ? null : t('plan3.row.even')) : r.rate ? (r.rate.k === r.rate.m ? t('plan3.row.last') : t('plan3.row.rate', { k: r.rate.k, m: r.rate.m })) : r.last && r.period !== sum.salaryPeriod ? t('plan3.row.last') : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {r.extra && (
                    <span className="block text-[12px] leading-4 text-ink-soft" data-testid="plan-set-row-extra">
                      {t('plan3.row.extra', { betrag: eur(r.extra.cents), zahlung: r.extra.because.join(', ') })}
                    </span>
                  )}
                </span>
                {r.amount !== null && <span className="shrink-0 font-semibold text-ink">{eur(r.amount)}</span>}
              </li>
            ))}
            {!even && sum.toSet !== listed && (
              <li className="flex items-baseline justify-between gap-3 py-2 text-ink-soft" data-testid="plan-set-round">
                <span>{t('plan3.row.round')}</span>
                <span className="shrink-0">{eur(sum.toSet - listed)}</span>
              </li>
            )}
            <li className="flex items-baseline justify-between gap-3 py-2 font-semibold text-ink" data-testid="plan-set-sum">
              <span>{t(even ? 'plan3.row.evenSum' : 'plan3.row.sum')}</span>
              <span className="shrink-0">{eur(sum.toSet)}</span>
            </li>
          </ul>
        </Fold>
      )}
    </section>
  );
}

/** the bar of ②: vorhanden (filled) · this salary (hatched) · noch offen (the track, edged) – in % of what is needed */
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

/** ② SCHON VORHANDEN */
function HaveCard({ sum, plan, start }: { sum: ReserveSummary; plan: MonthPlan; start: MonthStart }) {
  const [all, setAll] = useState(false);
  const [have, fresh, open] = sum.bar.pct;
  const state = haveState(sum, start).kind;
  const shown = all ? sum.next : sum.next.slice(0, 5);
  const since = periodStartDate(plan.current.period, start);
  const paidTotal = sum.paid.reduce((a, p) => a + p.actual, 0);
  return (
    <section className={CARD} data-testid="plan-card-have" aria-labelledby="plan-card-have-label">
      <h3 id="plan-card-have-label" className={LABEL}>
        {t('plan3.have')}
      </h3>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Amount cents={sum.available} className="text-ink" testId="plan-have-amount" />
        <span className="num text-[13px] text-ink-soft" data-testid="plan-have-needed" data-cents={sum.needed}>
          {t('plan3.have.of', { betrag: eur(sum.needed) })}
        </span>
      </p>
      {sum.needed > 0 && (
        <>
          <HaveBar pct={sum.bar.pct} />
          <p className="num flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-soft" data-testid="plan-have-legend">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: 'rgb(var(--reserve-vorhanden))' }} aria-hidden="true" />
              {t('plan3.have.legend.have', { prozent: have })}
            </span>
            <span className="flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" className="rounded-[2px]" aria-hidden="true">
                <rect width="10" height="10" style={{ fill: 'rgb(var(--reserve-neu-grund))' }} />
                <path d="M-2 4 L4 -2 M0 10 L10 0 M6 12 L12 6" style={{ stroke: 'rgb(var(--reserve-neu-schraffur))', strokeWidth: 1.6 }} />
              </svg>
              {t('plan3.have.legend.new', { prozent: fresh })}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] border border-dashed" style={{ backgroundColor: 'rgb(var(--reserve-offen))', borderColor: 'rgb(var(--reserve-offen-rand))' }} aria-hidden="true" />
              {t('plan3.have.legend.open', { prozent: open })}
            </span>
          </p>
        </>
      )}
      <p className={`num flex items-start gap-1.5 text-[14px] leading-snug ${sum.covered ? 'text-paid-ink' : 'text-ink'}`} data-testid="plan-have-state" data-covered={sum.covered || undefined} data-state={state}>
        {sum.covered ? <CheckIcon size={16} strokeWidth={2.6} className="mt-0.5 shrink-0" aria-hidden="true" /> : null}
        {haveState(sum, start).text}
      </p>
      {sum.paid.length > 0 && (
        <p className="num anim-row-in text-[13px] text-ink-soft" data-testid="plan-have-since" key={`since-${sum.paid.length}-${paidTotal}`}>
          {t('plan3.have.since', { datum: `${since.getDate()}.${since.getMonth() + 1}.`, n: sum.paid.length, betrag: eur(paidTotal) })}
        </p>
      )}
      {(sum.next.length > 0 || sum.paid.length > 0) && (
        <Fold label={t('plan3.have.next')} testId="plan-have-next">
          <ul className="num flex flex-col divide-y divide-line text-[14px]">
            {shown.map((p) => (
              <li key={p.key} className="flex items-baseline justify-between gap-3 py-2" data-testid="plan-next-row" data-name={p.name} data-period={p.period} data-cents={p.amount}>
                <span className="min-w-0">
                  <span className="block truncate text-ink">{p.name}</span>
                  <span className="block text-[12px] leading-4 text-ink-mute" data-testid="plan-next-sub">
                    {[p.date ? t('plan3.row.due', { datum: shortDate(p.date) }) : t('plan3.row.dueMonth', { monat: monthName(p.period) }), p.saved > 0 ? t('plan3.have.saved', { betrag: eur(p.saved) }) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-ink">{eur(p.amount)}</span>
              </li>
            ))}
            {sum.paid.map((p) => (
              <li key={p.key} className="anim-row-in flex items-baseline justify-between gap-3 py-2 text-ink-mute" data-testid="plan-paid-row" data-name={p.name} data-cents={p.actual}>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate">
                    <CheckIcon size={14} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
                    {p.name}
                    <span className="sr-only">{t('plan3.have.paid')}</span>
                  </span>
                  {p.extra > 0 && (
                    <span className="block text-[12px] leading-4 text-ink-soft" data-testid="plan-paid-extra" data-where={p.where?.kind}>
                      {extraHint(p, start)}
                    </span>
                  )}
                </span>
                <span className="shrink-0">{eur(p.actual)}</span>
              </li>
            ))}
          </ul>
          {sum.next.length > 5 && (
            <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={`${BUTTON} -ml-2 px-2 text-accent-ink`} data-testid="plan-next-all">
              {t(all ? 'plan3.have.less' : 'plan3.have.all')}
            </button>
          )}
        </Fold>
      )}
    </section>
  );
}

/** ③ ÜBRIG NACH ALLEM: the Überschuss of the month cards (this month and the two after it) */
function LeftCard({ months, warn, spielgeld, editSpielgeld }: { months: LeftMonth[]; warn: boolean; spielgeld: number | null; editSpielgeld: boolean }) {
  const now = months[0];
  return (
    <section className={CARD} data-testid="plan-card-left" aria-labelledby="plan-card-left-label">
      <h3 id="plan-card-left-label" className={LABEL}>
        {t('plan3.left')}
      </h3>
      {now?.left === null || now === undefined ? (
        <p className="text-[15px] text-ink-soft" data-testid="plan-left-none">
          {t('plan2.noSalary')}
        </p>
      ) : (
        <Amount cents={now.left} sign className={now.left < 0 && warn ? 'text-warn' : 'text-ink'} testId="plan-left-amount" />
      )}
      <p className="text-[13px] text-ink-soft">{t('plan3.left.text')}</p>
      <Fold label={t('plan3.left.months')} testId="plan-left-months" defaultOpen>
        <ul className="num flex flex-col divide-y divide-line text-[14px]">
          {months.map((m) => (
            <li key={m.period} className="flex items-baseline justify-between gap-3 py-2" data-testid="plan-left-row" data-period={m.period} data-cents={m.left ?? undefined} data-planned={m.estimated || undefined}>
              <span className="min-w-0">
                <span className="block text-ink">{periodLabel(m.period)}</span>
                <span className="block text-[12px] leading-4 text-ink-mute" data-testid="plan-left-row-salary">
                  {m.salary === null ? t('plan2.noSalary') : t('plan3.left.salary', { betrag: money(m.salary), art: t(m.estimated ? 'plan3.left.planned' : 'plan3.left.entered') })}
                </span>
                {m.left !== null && m.left < 0 && (
                  <span className="block text-[12px] leading-4 text-ink-soft" data-testid="plan-left-row-cushion">
                    {t('plan3.left.cushion')}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-semibold text-ink">{m.left === null ? '–' : `${m.left < 0 ? '−' : '+'}${eur(Math.abs(m.left))}`}</span>
            </li>
          ))}
        </ul>
      </Fold>
      <SpielgeldEdit spielgeld={spielgeld} startEditing={editSpielgeld} />
    </section>
  );
}

/** „Dein Spielgeld“: tap the amount to edit (cents allowed); Enter or a tap outside saves, Esc cancels. */
function SpielgeldEdit({ spielgeld, startEditing }: { spielgeld: number | null; startEditing: boolean }) {
  const [editing, setEditing] = useState(startEditing);
  const [text, setText] = useState(spielgeld === null ? '' : amountToInput(spielgeld));
  const field = useRef<HTMLInputElement>(null);
  // the sheet focuses its panel when it opens: the field takes the focus right after
  useEffect(() => {
    if (!editing) return;
    const id = window.setTimeout(() => {
      field.current?.focus();
      field.current?.select();
    }, 60);
    return () => window.clearTimeout(id);
  }, [editing]);
  function commit() {
    if (!editing) return;
    setEditing(false);
    const value = text.trim() === '' ? null : parseAmount(text);
    if (text.trim() !== '' && (value === null || value < 0)) return;
    void setSpielgeld(db, value);
  }
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-edge bg-field px-4 py-2" data-testid="plan-spielgeld">
      <span className="text-[15px] font-medium text-ink-soft">{t('plan2.spielgeld')}</span>
      {editing ? (
        <span className="flex items-center">
          <span className="mr-1.5 text-[17px] text-ink-mute">{currencySymbol()}</span>
          <AmountInput
            ref={field}
            value={text}
            onChange={setText}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setEditing(false);
                setText(spielgeld === null ? '' : amountToInput(spielgeld));
              }
            }}
            onBlur={commit}
            enterKeyHint="done"
            aria-label={t('plan2.spielgeld')}
            placeholder="0"
            size={Math.max(4, text.length + 1)}
            className="num w-auto max-w-[10ch] bg-transparent text-right text-[19px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint"
            data-testid="plan-spielgeld-input"
          />
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            setText(spielgeld === null ? '' : amountToInput(spielgeld));
            setEditing(true);
          }}
          aria-label={`${t('plan2.spielgeld.edit')}: ${spielgeld === null ? '–' : money(spielgeld)}`}
          className="focus-ring num -mr-2 h-11 rounded-xl px-2 text-[19px] font-semibold text-ink hover:bg-control"
          data-testid="plan-spielgeld-amount"
        >
          {spielgeld === null ? '–' : money(spielgeld)}
        </button>
      )}
    </div>
  );
}

/**
 * „Wie wird angespart? {Gleichmäßig|Bei Fälligkeit|Eigene}“, folded: two segments „Gleichmäßig · empfohlen“ / „Bei
 * Fälligkeit“ („Eigene“ only when payments were changed on their own), the explanation as ⓘ, and „Einzelne Zahlungen
 * anpassen ›“ – the editor of the single payments as before.
 */
function HowSection({ ds, active, plan, rows }: { ds: Dataset; active: Period; plan: MonthPlan; rows: PlanRow[] }) {
  const [edit, setEdit] = useState(false);
  const current = t(plan.mode === 'even' ? 'plan2.mode.even' : plan.mode === 'due' ? 'plan2.mode.due' : 'plan3.how.custom');
  const options = [
    { value: 'even' as const, label: t('plan2.mode.even'), note: t('plan3.how.recommended') },
    { value: 'due' as const, label: t('plan2.mode.due'), note: null },
    ...(plan.mode === 'custom' ? [{ value: 'custom' as const, label: t('plan3.how.custom'), note: null }] : []),
  ];
  return (
    <section className="flex flex-col" data-testid="plan-mode">
      <Fold label={t('plan3.how', { modus: current })} testId="plan-how">
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-center gap-1">
            <p className="text-[15px] font-semibold text-ink" data-testid="plan-mode-title">
              {t('plan2.mode')}
            </p>
            <InfoTip label={`Erklärung: ${t('plan2.mode')}`} title={t('plan2.mode')} className="-my-3 shrink-0" testId="plan-mode-info">
              <p>{t(plan.mode === 'due' ? 'plan2.mode.due.info' : plan.mode === 'even' ? 'plan2.mode.even.info' : 'plan2.mode.custom.info')}</p>
            </InfoTip>
          </div>
          <div className={`grid gap-1 rounded-2xl bg-control-track p-1 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="radiogroup" aria-label={t('plan2.mode')}>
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
