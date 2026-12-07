// polster-ziel (Design-Canvas „Erbse – Polster-Ziel Mockups“, Screens 1–5): the Polster and its goal. Every number
// comes from src/lib/polster.ts (cents), which reads the month cards (monthCard) and the plan (monthPlan). The
// Polster changes only when the user confirms („Polster aufgefüllt“ / „Aus Polster genommen“) or enters it.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { db } from '../../db/db';
import {
  addCushionMove,
  confirmCushion,
  distributeSurplus,
  removeCushionMove,
  setCushionBalance,
  setCushionGoal,
  setCushionRule,
  setInvested,
  setMoveFromSalary,
  settleCushionDiff,
  undoCushion,
  undoDistribution,
  CushionWriteError,
} from '../../db/kontoActions';
import { CUSHION_NOTE_MAX, type CushionMove, type KontoSettings } from '../../db/settings';
import { useKonto } from '../../db/useKonto';
import { amountToInput, currencySymbol, formatDate, formatEUR, parseAmount } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { monthCard, planRows, type PlanRow } from '../../lib/monthCard';
import type { MonthPlan } from '../../lib/monthPlan';
import { monthName } from '../../lib/period';
import {
  cushionActive,
  cushionBefore,
  cushionCover,
  cushionOf,
  cushionPercent,
  distribution,
  fieldWrite,
  movesNewestFirst,
  nextStage,
  projectCushion,
  salaryWithoutCushion,
  surplusDiff,
  toCents,
  type Cushion,
  type CushionRow,
} from '../../lib/polster';
import { onOpenPolster, openPolster, type OpenPolster } from '../../lib/polsterBus';
import { closePopover } from '../../lib/popoverBus';
import type { Dataset, Period } from '../../lib/types';
import { useMonthStart } from '../../lib/useToday';
import { BottomSheet } from '../BottomSheet';
import { Confetti } from '../Confetti';
import { AmountInput, SwitchField } from '../form';
import { fromSalaryOf } from '../../lib/sparquote';
import { CheckIcon, ChevronRight } from '../Icons';
import { useToast } from '../Toast';
import { useMonthPlan } from './DeinMonatCard';
import { pullSuggestion, reserveSummary } from '../../lib/reserveSummary';
import { splitDraft, splitShares } from '../../lib/verteilen';
import { InfoTip } from '../InfoTip';

/** cents → „€ 14.000“ (cents only when there are any) */
const eur = (cents: number) => formatEUR(cents / 100);
/** months with one decimal („4,1“) */
const dec = (n: number) => n.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const BUTTON = 'focus-ring inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-semibold';
/** the action of the green card (as „Überwiesen“ there) */
const ACTION =
  'focus-ring press inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-100 px-5 text-center text-[15px] font-semibold leading-snug text-brand-700 shadow-card disabled:opacity-40';
/** „ca. € 3.425“: whole euros */
const eurRound = (cents: number) => formatEUR(Math.round(cents / 100));

/** The plan with the Polster: the rows of „Dein Plan“ (month cards) and the projection from today's Polster on. */
export function useCushionPlan(ds: Dataset, plan: MonthPlan): { c: Cushion; rows: PlanRow[]; proj: CushionRow[] } {
  const { settings } = useKonto();
  const start = useMonthStart();
  const c = useMemo(() => cushionOf(settings), [settings]);
  const rows = useMemo(() => planRows(ds, plan, start), [ds, plan, start]);
  const proj = useMemo(() => projectCushion(rows, c), [rows, c]);
  return { c, rows, proj };
}

/** hero-donut: what the chip at the bottom of the month card offers – the distribution of the month, as in its section of „Dein Polster“. */
export type SurplusOffer = { kind: 'in' | 'out'; amount: number } | { kind: 'goal' } | null;

export function useSurplusOffer(ds: Dataset, period: Period, active: Period, left: number | null): SurplusOffer {
  const { settings } = useKonto();
  const plan = useMonthPlan(ds, active);
  const { c, proj } = useCushionPlan(ds, plan);
  if (left === null) return null;
  const future = period > active;
  // confirmed already: nothing to offer (the section in „Dein Polster“ shows it and „Rückgängig“)
  if (!future && c.confirmed[period] !== undefined) return null;
  const base = future ? cushionBefore(proj, period, c) : c.balance;
  const d = distribution(toCents(left), { ...c, balance: base });
  if (d?.kind === 'take') return d.amount > 0 ? { kind: 'out', amount: d.amount } : null;
  if (settings.cushionGoal === null) return left > 0 ? { kind: 'goal' } : null;
  if (d?.kind === 'fill') return d.amount > 0 ? { kind: 'in', amount: d.amount } : null;
  return null;
}

/** „€ Y in den Polster ›“ / „€ Z aus dem Polster ›“ / „Polster festlegen ›“: opens „Dein Polster“ at the month's section. */
export function SurplusChip({ ds, period, active, left }: { ds: Dataset; period: Period; active: Period; left: number | null }) {
  const offer = useSurplusOffer(ds, period, active, left);
  const button = useRef<HTMLButtonElement>(null);
  if (offer === null) return null;
  const label = offer.kind === 'goal' ? t('donut.chip.goal') : t(offer.kind === 'in' ? 'donut.chip.in' : 'donut.chip.out', { betrag: eur(offer.amount) });
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openPolster({ returnFocusTo: button.current, period })}
      className="hero-chip focus-ring num inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full px-3 text-[13px] font-semibold"
      data-testid="dein-monat-chip"
      data-kind={offer.kind}
    >
      {label}
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

/** The bar: the Polster of the goal, marks at 25/50/75 %, the next stage in the warn token. */
export function CushionBar({ balance, goal, height = 12, testId }: { balance: number; goal: number; height?: number; testId?: string }) {
  const pct = cushionPercent(balance, goal) ?? 0;
  const next = nextStage(pct);
  return (
    <div
      className="relative w-full rounded-full bg-control-track"
      style={{ height }}
      role="img"
      aria-label={t('cushion.progress', { prozent: pct, betrag: eur(Math.max(0, goal - balance)) })}
      data-testid={testId}
      data-percent={pct}
      data-next={next ?? undefined}
    >
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (balance * 100) / goal)}%` }} />
      {[25, 50, 75].map((m) => (
        <span
          key={m}
          aria-hidden="true"
          className={`absolute w-0.5 rounded-full ${m === next ? 'bg-warn' : 'bg-line'}`}
          style={{ left: `${m}%`, top: -3, bottom: -3 }}
          data-stage={m}
          data-next={m === next || undefined}
        />
      ))}
    </div>
  );
}

/** „{p} % · fehlt € X“ */
function progressText(balance: number, goal: number): string {
  return t('cushion.progress', { prozent: cushionPercent(balance, goal) ?? 0, betrag: eur(Math.max(0, goal - balance)) });
}

/**
 * Screen 5: the Polster card of the active month, right under the green card. Stand, „von € Ziel“, the bar with
 * the next stage, „{p} % · fehlt € X“, „{n} Monate Fixkosten“; without a goal „Leg dein Polster-Ziel fest ›“.
 * A tap opens „Dein Polster“. polster-feinschliff: „+ Einzahlen“ / „− Entnehmen“ open it with the field.
 */
export function PolsterCard({ plan }: { plan: MonthPlan }) {
  const { settings } = useKonto();
  const button = useRef<HTMLButtonElement>(null);
  const balance = settings.cushionBalance ?? 0;
  const goal = settings.cushionGoal;
  const cover = useMemo(() => cushionCover(plan, balance, goal), [plan, balance, goal]);
  const moves = goal !== null || settings.cushionBalance !== null;
  return (
    <div
      className="glass glass-tile surface flex w-full min-w-0 flex-col gap-1 p-2 md:p-3"
      data-testid="polster-card"
      data-goal={goal ?? undefined}
      data-balance={settings.cushionBalance ?? undefined}
    >
      <button
        ref={button}
        type="button"
        onClick={() => openPolster({ returnFocusTo: button.current })}
        className="press focus-ring flex w-full min-w-0 flex-col gap-2.5 rounded-2xl p-2 text-left"
        data-testid="polster-card-open"
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-ink-mute">{t('cushion.card')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-mute" aria-hidden="true" />
        </span>
        {goal === null ? (
          <span className="text-[17px] font-semibold text-accent-ink" data-testid="polster-card-set-goal">
            {t('cushion.setGoal')}
          </span>
        ) : (
          <>
            <span className="num flex w-full items-baseline justify-between gap-3">
              <span className="text-[26px] font-bold tracking-[-0.02em] text-ink" data-testid="polster-card-balance">
                {eur(balance)}
              </span>
              <span className="text-[14px] text-ink-mute" data-testid="polster-card-goal">
                {t('cushion.of', { betrag: eur(goal) })}
              </span>
            </span>
            <CushionBar balance={balance} goal={goal} testId="polster-card-bar" />
            <span className="num flex w-full flex-wrap justify-between gap-x-3 text-[13px]">
              <span className="font-semibold text-accent-ink" data-testid="polster-card-progress">
                {progressText(balance, goal)}
              </span>
              {cover.months !== null && (
                <span className="text-ink-mute" data-testid="polster-card-months">
                  {t('cushion.monthsN', { n: dec(cover.months) })}
                </span>
              )}
            </span>
          </>
        )}
      </button>
      {moves && <MoveButtons onMove={(dir, el) => openPolster({ returnFocusTo: el, move: dir })} testId="polster-card" />}
    </div>
  );
}

/** „+ Einzahlen“ / „− Entnehmen“ */
function MoveButtons({ onMove, testId, active }: { onMove: (dir: 'in' | 'out', el: HTMLButtonElement) => void; testId: string; active?: 'in' | 'out' | null }) {
  return (
    <span className="grid grid-cols-2 gap-2">
      {(['in', 'out'] as const).map((dir) => (
        <button
          key={dir}
          type="button"
          onClick={(e) => onMove(dir, e.currentTarget)}
          aria-pressed={active === undefined ? undefined : active === dir}
          className={`${BUTTON} press bg-control text-ink ${active === dir ? 'ring-2 ring-accent' : ''}`}
          data-testid={`${testId}-${dir}`}
        >
          {t(dir === 'in' ? 'cushion.move.in' : 'cushion.move.out')}
        </button>
      ))}
    </span>
  );
}

/**
 * Screens 2 and 3, in the green card under the Überschuss: „So verteilst du den Überschuss“ (Überschuss > 0, goal not
 * reached), „Dein Polster deckt die Lücke“ (Überschuss < 0, Polster > 0), „Polster voll · …“ (goal reached). With a
 * button in the active month and in past months not confirmed yet; a muted preview without a button in later months.
 * Confirmed: the amount and „Rückgängig“ (the active month); a later change of the Überschuss: the difference.
 * Crossing a stage: the confetti, once per stage – in a strip of its own under the text (polster-feinschliff).
 */
export function CushionSplit({ ds, period, active, left }: { ds: Dataset; period: Period; active: Period; left: number }) {
  const { settings } = useKonto();
  const plan = useMonthPlan(ds, active);
  const toast = useToast();
  const { c, proj } = useCushionPlan(ds, plan);
  const [party, setParty] = useState<{ run: number; goal: boolean } | null>(null);
  const guard = useCushionWrite();
  const future = period > active;
  const confirmed = c.confirmed[period];
  const surplus = toCents(left);
  // „Rückgängig“: the celebration is over (a stage is celebrated only once)
  const undo = () => {
    setParty(null);
    void guard(undoCushion(db, period));
  };
  const celebrate = (stages: number[]) => {
    if (stages.length) setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: stages.includes(100) }));
  };
  // a later month: from the Polster planned before it
  const base = future ? cushionBefore(proj, period, c) : c.balance;
  const d = distribution(surplus, { ...c, balance: base });
  if (!future && confirmed !== undefined) {
    if (period !== active) return null;
    return (
      <div className="confetti-host flex flex-col gap-1 rounded-2xl border border-edge bg-raised px-4 py-1.5" data-testid="cushion-split" data-kind="confirmed" data-confetti={party ? '' : undefined}>
        {party && <Confetti key={`cushion-${party.run}`} seed={`cushion-${period}-${party.run}`} falling />}
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <p className="num flex min-h-11 items-center gap-2 text-[14px] font-semibold text-ink" data-testid="cushion-split-confirmed">
            <CheckIcon size={16} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
            {t(confirmed > 0 ? 'cushion.in.done' : 'cushion.out.done', { betrag: eur(Math.abs(confirmed)) })}
          </p>
          <button type="button" className={`${BUTTON} -mr-2 text-accent-ink`} onClick={undo} data-testid="cushion-split-undo">
            {t('cushion.undo')}
          </button>
        </div>
        {party?.goal && (
          <p className="text-[15px] font-semibold text-ink" data-testid="cushion-split-reached">
            {t('cushion.reached')}
          </p>
        )}
        <SurplusDiff period={period} surplus={surplus} remembered={c.surplus?.[period]} onStages={celebrate} />
      </div>
    );
  }
  if (!d) return null;
  const canConfirm = !future;
  const confirm = async (amount: number) => {
    const stages = await guard(confirmCushion(db, period, amount, undefined, surplus));
    if (!stages) return;
    celebrate(stages);
    toast({
      message: t(amount > 0 ? 'cushion.toast.in' : 'cushion.toast.out', { betrag: eur(Math.abs(amount)) }),
      actionLabel: t('cushion.undo'),
      onAction: undo,
      durationMs: 5000,
    });
  };
  const muted = future ? 'opacity-70' : '';
  const BOX = 'flex flex-col gap-2.5 rounded-2xl border border-edge bg-raised p-4';
  if (d.kind === 'full')
    return (
      <div className={`flex flex-col gap-1 rounded-2xl border border-edge bg-raised px-4 py-3 ${muted}`} data-testid="cushion-split" data-kind="full" data-preview={future ? '' : undefined}>
        <p className="text-[14px] font-semibold text-ink" data-testid="cushion-split-full">
          {t('cushion.full')}
        </p>
      </div>
    );
  const goal = settings.cushionGoal;
  const monat = monthName(period);
  if (d.kind === 'take')
    return (
      <section className={`${BOX} ${muted}`} data-testid="cushion-split" data-kind="take" data-preview={future ? '' : undefined} aria-label={t('cushion.gap.title')}>
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <CheckIcon size={18} strokeWidth={2.4} className="shrink-0 text-paid-ink" aria-hidden="true" />
          {t('cushion.gap.title')}
        </h3>
        <p className="num flex justify-between gap-3 text-[15px] text-ink">
          <span>{t('cushion.gap.out')}</span>
          <span className="font-bold" data-testid="cushion-split-amount">
            {formatEUR(d.amount / 100, { fixed: true })}
          </span>
        </p>
        {goal !== null && <CushionBar balance={d.after} goal={goal} height={8} testId="cushion-split-bar" />}
        <p className="num text-[13px] text-ink-soft" data-testid="cushion-split-after">
          {goal === null ? eur(d.after) : t('cushion.gap.after', { betrag: eur(d.after), prozent: cushionPercent(d.after, goal) ?? 0 })}
        </p>
        <GapSalary ds={ds} period={period} active={active} plan={plan} left={left} />
        {canConfirm && (
          <button type="button" className={`${ACTION} w-full`} onClick={() => void confirm(-d.amount)} disabled={d.amount === 0} data-testid="cushion-split-confirm">
            {t('cushion.gap.confirm')}
          </button>
        )}
      </section>
    );
  // „{Monat}-Überschuss“ (Screen 7): the Überschuss, what goes into the Polster and what stays free – bar, legend, rows
  const inShare = surplus > 0 ? Math.min(100, (d.amount * 100) / surplus) : 0;
  const full = goal !== null && d.after >= goal;
  return (
    <section className={`${BOX} ${muted}`} data-testid="cushion-split" data-kind="fill" data-preview={future ? '' : undefined} aria-labelledby={`cushion-split-title-${period}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`cushion-split-title-${period}`} className="text-[15px] font-semibold text-ink" data-testid="cushion-split-title">
          {t('cushion.surplus.title', { monat })}
        </h3>
        <span className="num text-[17px] font-bold text-ink" data-testid="cushion-split-surplus">
          {formatEUR(surplus / 100, { fixed: true })}
        </span>
      </div>
      {/* two colours, and the legend says which is which */}
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-control-track" aria-hidden="true" data-testid="cushion-split-share" data-share={inShare.toFixed(1)}>
        <div className="h-full bg-accent" style={{ width: `${inShare}%` }} />
        <div className="h-full flex-1 bg-line" />
      </div>
      <p className="flex gap-4 text-[12px] text-ink-soft" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-accent" />
          {t('cushion.bar.in')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-line" />
          {t('cushion.bar.free')}
        </span>
      </p>
      <p className="num flex justify-between gap-3 text-[15px] text-ink">
        <span>{t('cushion.split.in')}</span>
        <span className="font-bold" data-testid="cushion-split-amount">
          {formatEUR(d.amount / 100, { fixed: true })}
        </span>
      </p>
      <p className="num flex justify-between gap-3 text-[15px] text-ink">
        <span>{t('cushion.split.free')}</span>
        <span className="font-bold" data-testid="cushion-split-free">
          {formatEUR(d.free / 100, { fixed: true })}
        </span>
      </p>
      {goal !== null && !full && (
        <p className="num text-[13px] text-ink-soft" data-testid="cushion-split-after">
          {t('cushion.after.pct', { prozent: cushionPercent(d.after, goal) ?? 0 })}
        </p>
      )}
    </section>
  );
}

/**
 * The Überschuss of a confirmed month changed (polster-feinschliff, a month's amount edited): „Dein Überschuss ist
 * € X höher/niedriger.“ – „Differenz in den Polster“ / „Differenz entnehmen“ (a move) or „Passt so“.
 */
function SurplusDiff({ period, surplus, remembered, onStages }: { period: Period; surplus: number; remembered: number | undefined; onStages: (s: number[]) => void }) {
  const toast = useToast();
  const guard = useCushionWrite();
  const diff = surplusDiff(remembered, surplus);
  if (diff === 0) return null;
  const settle = async (move: boolean) => {
    const r = await guard(settleCushionDiff(db, period, surplus, move));
    if (!r) return;
    onStages(r.stages);
    toast({
      message: t(r.amount > 0 ? 'cushion.toast.in' : 'cushion.toast.out', { betrag: eur(Math.abs(r.amount)) }),
      actionLabel: t('cushion.undo'),
      onAction: () => void guard(removeCushionMove(db, r.id)),
      durationMs: 5000,
    });
  };
  return (
    <div className="flex flex-col gap-2 border-t border-edge py-2" data-testid="cushion-diff" data-diff={diff}>
      <p className="num text-[14px] font-medium text-ink" data-testid="cushion-diff-text">
        {t(diff > 0 ? 'cushion.diff.higher' : 'cushion.diff.lower', { betrag: eur(Math.abs(diff)) })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${ACTION} flex-1`} onClick={() => void settle(true)} data-testid="cushion-diff-move">
          {t(diff > 0 ? 'cushion.diff.in' : 'cushion.diff.out')}
        </button>
        <button type="button" className={`${BUTTON} text-accent-ink`} onClick={() => void settle(false)} data-testid="cushion-diff-ok">
          {t('cushion.diff.ok')}
        </button>
      </div>
    </div>
  );
}

/** An amount typed in (euros with cents); the parent reads it. */
function TextCents({ value, onChange, onEnter, testId, autoFocus, label }: { value: string; onChange: (v: string) => void; onEnter?: () => void; testId: string; autoFocus?: boolean; label?: string }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) field.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <span className="flex h-12 items-center rounded-2xl border border-edge bg-field px-3 focus-within:ring-2 focus-within:ring-focus/25">
      <span className="mr-1.5 text-[17px] text-ink-mute">{currencySymbol()}</span>
      <AmountInput
        ref={field}
        value={value}
        onChange={onChange}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        aria-label={label}
        className="num h-full w-full min-w-0 bg-transparent text-[17px] font-semibold text-ink outline-none"
        data-testid={testId}
      />
    </span>
  );
}

/** „Ab € X Gehalt brauchst du den Polster nicht.“: the net salary of the month plus its gap. */
function GapSalary({ ds, period, plan, left }: { ds: Dataset; period: Period; active: Period; plan: MonthPlan; left: number }) {
  const start = useMonthStart();
  const net = useMemo(() => monthCard(ds, period, plan, start).salary.value, [ds, period, plan, start]);
  if (net === null) return null;
  return (
    <p className="num border-t border-edge pt-2 text-[13px] text-ink-soft" data-testid="cushion-split-salary">
      {t('cushion.gap.salary', { betrag: eur(salaryWithoutCushion(toCents(net), toCents(left))) })}
    </p>
  );
}

/**
 * „Aktueller Stand“ / „Polster-Ziel“ (polster-stand-feld): an amount field in cents that writes only with Enter or
 * „Speichern“, and only a real change (fieldWrite) – never when it mounts, loses the focus, re-renders or the sheet
 * closes. Emptied and saved: first asks (ClearConfirm). „Speichern“ shows while the field differs from what is stored.
 */
function CentsField({
  cents,
  onCommit,
  onClear,
  testId,
  label,
}: {
  cents: number | null;
  onCommit: (v: number) => Promise<void>;
  /** emptied and saved: never written here – „Löschen“ / „Abbrechen“ (ClearConfirm) decides */
  onClear: () => void;
  testId: string;
  label?: string;
}) {
  const shown = cents === null ? '' : amountToInput(cents / 100);
  const [text, setText] = useState(shown);
  const field = useRef<HTMLInputElement>(null);
  // the stored value changed (saved, or elsewhere): the field shows it
  useEffect(() => setText(shown), [shown]);
  // what is in the field right now (under load Enter can come before the render of the last key)
  const now = () => field.current?.value ?? text;
  const pending = fieldWrite(text, cents, parseAmount).write;
  const save = () => {
    const w = fieldWrite(now(), cents, parseAmount);
    if (!w.write) return;
    if (w.value === null) onClear();
    else void onCommit(w.value);
  };
  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex h-12 items-center rounded-2xl border border-edge bg-field px-3 focus-within:ring-2 focus-within:ring-focus/25">
        <span className="mr-1.5 text-[17px] text-ink-mute">{currencySymbol()}</span>
        <AmountInput
          ref={field}
          value={text}
          onChange={setText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            }
          }}
          aria-label={label}
          className="num h-full w-full min-w-0 bg-transparent text-[17px] font-semibold text-ink outline-none"
          data-testid={testId}
        />
      </span>
      {pending && (
        <button type="button" onClick={save} className={`${BUTTON} min-h-11 self-start bg-control px-3 text-[14px] text-ink`} data-testid={`${testId}-save`}>
          {t('cushion.field.save')}
        </button>
      )}
    </span>
  );
}

/**
 * The question before an emptied field is saved (polster-loeschen-rueckfrage): „Löschen“ removes, „Abbrechen“ writes
 * nothing and the field shows the stored value again. Inside the sheet (a second sheet on top would fight for Escape).
 */
function ClearConfirm({ which, onConfirm, onCancel }: { which: 'goal' | 'balance'; onConfirm: () => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => box.current?.focus(), []);
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-2xl border border-edge bg-raised p-4 outline-none"
      data-testid="polster-clear"
      data-which={which}
    >
      <h3 id={titleId} className="text-[16px] font-semibold text-ink">
        {t(which === 'balance' ? 'cushion.clear.balance' : 'cushion.clear.goal')}
      </h3>
      <p className="text-[14px] leading-relaxed text-ink-soft">{t(which === 'balance' ? 'cushion.clear.balance.text' : 'cushion.clear.goal.text')}</p>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onConfirm} className={`${BUTTON} h-12 w-full rounded-2xl bg-danger text-[16px] text-white hover:bg-danger-hover`} data-testid="polster-clear-confirm">
          {t('cushion.clear.confirm')}
        </button>
        <button type="button" onClick={onCancel} className={`${BUTTON} h-12 w-full rounded-2xl text-[16px] font-medium text-ink-soft hover:bg-zinc-100`} data-testid="polster-clear-cancel">
          {t('cushion.clear.cancel')}
        </button>
      </div>
    </div>
  );
}

/** Every write of the Polster: if it would break the Polster (CushionWriteError), nothing is written – the hint says so. */
function useCushionWrite() {
  const toast = useToast();
  return <T,>(p: Promise<T>): Promise<T | undefined> =>
    p.catch((e: unknown) => {
      if (!(e instanceof CushionWriteError)) throw e;
      toast({ message: t('cushion.saveFailed'), durationMs: 5000 });
      return undefined;
    });
}

/**
 * aufraeumen-2, K: what to do with a month's Überschuss (its card's numbers). Up to the active month with an Überschuss,
 * or booked already: „{Monat}-Überschuss verteilen“. A gap, a taken Polster and later months: CushionSplit.
 */
function MonthSplit({ ds, period, active, plan }: { ds: Dataset; period: Period; active: Period; plan: MonthPlan }) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const left = useMemo(() => monthCard(ds, period, plan, start).left, [ds, period, plan, start]);
  if (left === null) return null;
  const confirmed = settings.cushionConfirmed[period];
  const pulled = period === active && settings.reservePulls.some((r) => r.period === period);
  const booked = pulled || (confirmed !== undefined && confirmed > 0);
  if (period <= active && (confirmed === undefined || confirmed > 0) && (booked || left > 0))
    return <Distribute ds={ds} period={period} active={active} plan={plan} left={left} />;
  return <CushionSplit ds={ds} period={period} active={active} left={left} />;
}

/** The amount of a row, tappable: a cent field that looks like the amount (right-aligned). */
function RowCents({ value, onChange, onBlur, testId, label }: { value: string; onChange: (v: string) => void; onBlur: () => void; testId: string; label: string }) {
  return (
    <span className="flex h-11 w-40 shrink-0 items-center rounded-xl border border-edge bg-field px-2.5 focus-within:ring-2 focus-within:ring-focus/25">
      <span className="mr-1 text-[15px] text-ink-mute">{currencySymbol()}</span>
      <AmountInput
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        aria-label={label}
        className="num h-full w-full min-w-0 bg-transparent text-right text-[16px] font-bold text-ink outline-none"
        data-testid={testId}
      />
    </span>
  );
}

/** the colour dot of a row (as the bar) */
function Dot({ token, ring = false }: { token: string; ring?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ background: `rgb(var(${token}))`, boxShadow: ring ? 'inset 0 0 0 1px rgb(var(--verteilen-frei-rand))' : undefined }}
    />
  );
}

/** „investiert“: the switch on the row „Frei“ – books investedConfirmed (as the former button „€ X investiert“). */
function InvestedSwitch({ period, free }: { period: Period; free: number }) {
  const { settings } = useKonto();
  const toast = useToast();
  const done = settings.investedConfirmed[period];
  const on = done !== undefined;
  const id = useId();
  const flip = async () => {
    if (on) return void setInvested(db, period, null);
    if (free <= 0) return;
    await setInvested(db, period, free);
    toast({ message: t('invested.toast', { betrag: eur(free) }), actionLabel: t('cushion.undo'), onAction: () => void setInvested(db, period, null), durationMs: 5000 });
  };
  return (
    <span className="flex shrink-0 items-center gap-1" data-testid="invested" data-done={on ? done : undefined}>
      <label htmlFor={id} className="text-[13px] text-ink-soft">
        {t('verteilen.invested')}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!on && free <= 0}
        onClick={() => void flip()}
        className="focus-ring -mr-1 flex h-11 w-[52px] shrink-0 items-center justify-center rounded-full disabled:opacity-40"
        data-testid="invested-switch"
      >
        <span aria-hidden="true" className={`relative block h-6 w-10 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-check-open'}`}>
          <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
        </span>
      </button>
    </span>
  );
}

/**
 * aufraeumen-2, K: „{Monat}-Überschuss verteilen“ – replaces „Rücklage +“ and „{Monat}-Überschuss“. The Überschuss,
 * a bar in three parts and the rows Rücklage (until H, the active month), Polster (by the rule, until the goal) and
 * Frei (the rest, with „investiert“). „Verteilen“ books both at once; then „✓ Verteilt“ with „Rückgängig“.
 */
function Distribute({ ds, period, active, plan, left }: { ds: Dataset; period: Period; active: Period; plan: MonthPlan; left: number }) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const toast = useToast();
  const guard = useCushionWrite();
  const c = useMemo(() => cushionOf(settings), [settings]);
  const sum = useMemo(() => reserveSummary({ ds, plan, settings, start }), [ds, plan, settings, start]);
  const surplus = toCents(left);
  const offer = pullSuggestion(sum, surplus);
  const [reserveText, setReserveText] = useState<string | undefined>(undefined);
  const [cushionText, setCushionText] = useState<string | undefined>(undefined);
  const [party, setParty] = useState<{ run: number; goal: boolean } | null>(null);
  const monat = monthName(period);
  const pulls = period === active ? settings.reservePulls.filter((r) => r.period === period) : [];
  const confirmed = c.confirmed[period];
  const celebrate = (stages: number[]) => {
    if (stages.length) setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: stages.includes(100) }));
  };
  const undo = () => {
    setParty(null);
    setReserveText(undefined);
    setCushionText(undefined);
    void guard(undoDistribution(db, period));
  };
  const titleId = `verteilen-title-${period}`;
  const BOX = 'confetti-host flex flex-col gap-2.5 rounded-2xl border border-edge bg-raised p-4';
  if (pulls.length > 0 || (confirmed !== undefined && confirmed > 0)) {
    const reserve = pulls.reduce((a, r) => a + r.amount, 0);
    const cushion = Math.max(confirmed ?? 0, 0);
    return (
      <section className={BOX} data-testid="verteilen" data-kind="done" data-confetti={party ? '' : undefined} aria-labelledby={titleId}>
        {party && <Confetti key={`cushion-${party.run}`} seed={`cushion-${period}-${party.run}`} falling />}
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h3 id={titleId} className="flex min-h-11 items-center gap-2 text-[15px] font-semibold text-ink" data-testid="verteilen-done">
            <CheckIcon size={16} strokeWidth={2.6} className="shrink-0 text-paid-ink" aria-hidden="true" />
            {t('verteilen.done')}
          </h3>
          <button type="button" className={`${BUTTON} -mr-2 text-accent-ink`} onClick={undo} data-testid="verteilen-undo">
            {t('cushion.undo')}
          </button>
        </div>
        {reserve > 0 && (
          <p className="num flex items-center justify-between gap-3 text-[15px] text-ink">
            <span className="flex items-center gap-2"><Dot token="--verteilen-ruecklage" />{t('verteilen.reserve')}</span>
            <span className="font-bold" data-testid="verteilen-done-reserve">{formatEUR(reserve / 100, { fixed: true })}</span>
          </p>
        )}
        {cushion > 0 && (
          <p className="num flex items-center justify-between gap-3 text-[15px] text-ink">
            <span className="flex items-center gap-2"><Dot token="--verteilen-polster" />{t('verteilen.cushion')}</span>
            <span className="font-bold" data-testid="verteilen-done-cushion">{formatEUR(cushion / 100, { fixed: true })}</span>
          </p>
        )}
        {party?.goal && (
          <p className="text-[15px] font-semibold text-ink" data-testid="cushion-split-reached">
            {t('cushion.reached')}
          </p>
        )}
        <SurplusDiff period={period} surplus={surplus} remembered={c.surplus?.[period]} onStages={celebrate} />
        <FreeRow period={period} free={Math.max(0, surplus - cushion)} />
      </section>
    );
  }
  const missing = period === active && settings.enabled && settings.setupDone ? offer.missing : 0;
  const typed = (text: string | undefined) => {
    if (text === undefined) return undefined;
    const v = parseAmount(text);
    return v === null || v < 0 ? 0 : toCents(v);
  };
  const d = splitDraft({ surplus, missing, c, reserve: typed(reserveText), cushion: typed(cushionText) });
  if (!d) return null;
  const [a, b, f] = splitShares(d);
  const reserve = d.reserve ?? 0;
  const cushion = d.cushion ?? 0;
  const rows = d.reserve !== null || d.cushion !== null;
  const book = async () => {
    if (reserve <= 0 && cushion <= 0) return;
    const r = await guard(distributeSurplus(db, period, reserve, cushion, surplus));
    if (!r) return;
    if (settings.investedConfirmed[period] !== undefined) await setInvested(db, period, d.free > 0 ? d.free : null);
    celebrate(r.stages);
    toast({ message: t('verteilen.toast'), actionLabel: t('cushion.undo'), onAction: undo, durationMs: 5000 });
  };
  const ROW = 'num flex min-h-11 items-center justify-between gap-3 text-[15px] text-ink';
  return (
    <section className={BOX} data-testid="verteilen" data-kind="draft" data-surplus={surplus} aria-labelledby={titleId}>
      <div className="flex flex-col gap-0.5">
        <h3 id={titleId} className="text-[15px] font-semibold text-ink" data-testid="verteilen-title">
          {t('verteilen.title', { monat })}
        </h3>
        <span className="num text-[26px] font-bold tracking-[-0.02em] text-ink" data-testid="verteilen-surplus">
          {formatEUR(surplus / 100, { fixed: true })}
        </span>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full" aria-hidden="true" data-testid="verteilen-bar" data-shares={[a, b, f].map((x) => x.toFixed(1)).join(' ')}>
        <div className="h-full" style={{ width: `${a}%`, background: 'rgb(var(--verteilen-ruecklage))' }} />
        <div className="h-full" style={{ width: `${b}%`, background: 'rgb(var(--verteilen-polster))' }} />
        <div className="h-full flex-1" style={{ background: 'rgb(var(--verteilen-frei))' }} />
      </div>
      {d.reserve !== null && (
        <div className={ROW} data-testid="verteilen-reserve" data-cents={reserve}>
          <span className="flex min-w-0 items-center gap-2">
            <Dot token="--verteilen-ruecklage" />
            {t('verteilen.reserve')}
            <InfoTip label={t('pull.info.label')} title={t('pull.info.title')} className="-my-3 -ml-1 shrink-0" testId="reserve-pull-info">
              {t('pull.info', { monat: monthName(sum.horizon), betrag: eur(offer.missing) })} {t('pull.info.later')}
            </InfoTip>
          </span>
          <RowCents
            value={reserveText ?? amountToInput(reserve / 100)}
            onChange={setReserveText}
            onBlur={() => reserveText !== undefined && setReserveText(amountToInput(reserve / 100))}
            testId="verteilen-reserve-input"
            label={t('pull.field')}
          />
        </div>
      )}
      {d.cushion !== null && (
        <div className={ROW} data-testid="verteilen-cushion" data-cents={cushion}>
          <span className="flex min-w-0 items-center gap-2">
            <Dot token="--verteilen-polster" />
            {t('verteilen.cushion')}
          </span>
          <RowCents
            value={cushionText ?? amountToInput(cushion / 100)}
            onChange={setCushionText}
            onBlur={() => cushionText !== undefined && setCushionText(amountToInput(cushion / 100))}
            testId="verteilen-cushion-input"
            label={t('cushion.split.amount')}
          />
        </div>
      )}
      <FreeRow period={period} free={d.free} />
      {rows && (
        <button type="button" className={`${ACTION} w-full`} onClick={() => void book()} disabled={reserve <= 0 && cushion <= 0} data-testid="verteilen-confirm">
          {t('verteilen.confirm')}
        </button>
      )}
    </section>
  );
}

/** „Frei“: what is left – not editable – with „investiert“ on the right. */
function FreeRow({ period, free }: { period: Period; free: number }) {
  return (
    <div className="num flex min-h-11 items-center justify-between gap-3 text-[15px] text-ink" data-testid="verteilen-free" data-cents={free}>
      <span className="flex min-w-0 items-center gap-2">
        <Dot token="--verteilen-frei" ring />
        {t('verteilen.free')}
      </span>
      <span className="flex items-center gap-3">
        <span className="font-bold" data-testid="verteilen-free-amount">
          {formatEUR(free / 100, { fixed: true })}
        </span>
        <InvestedSwitch period={period} free={free} />
      </span>
    </div>
  );
}

/** The one place „Dein Polster“ lives: opened via openPolster() (the card, „Dein Plan“, the settings). */
export function PolsterHost({ ds, active }: { ds: Dataset; active: Period }) {
  const [open, setOpen] = useState<OpenPolster | null>(null);
  useEffect(
    () =>
      onOpenPolster((o) => {
        closePopover();
        setOpen(o);
      }),
    [],
  );
  if (!open) return null;
  return <PolsterSheet ds={ds} active={active} period={open.period} returnFocusTo={open.returnFocusTo} move={open.move} onClose={() => setOpen(null)} />;
}

/**
 * Screen 1, „Dein Polster“: the green card (Stand, „Ziel € X“, the bar, „{p} % · fehlt € X“, the next stage and what
 * gets there), „+ Einzahlen“ / „− Entnehmen“ (polster-feinschliff), „Damit zahlst du“ (months of fixed costs and of
 * fixed costs plus Spielgeld, today and at the goal), the two fields, the rule and „Verlauf“.
 */
export function PolsterSheet({
  ds,
  active,
  onClose,
  returnFocusTo,
  move,
  period,
}: {
  ds: Dataset;
  active: Period;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
  move?: 'in' | 'out';
  /** hero-donut: the month whose Überschuss (or gap) is shown on top; default the active month */
  period?: Period;
}) {
  const { settings } = useKonto();
  const plan = useMonthPlan(ds, active);
  const balance = settings.cushionBalance;
  const goal = settings.cushionGoal;
  const cover = useMemo(() => cushionCover(plan, balance ?? 0, goal), [plan, balance, goal]);
  const [dir, setDir] = useState<'in' | 'out' | null>(move ?? null);
  const [party, setParty] = useState<{ run: number; goal: boolean } | null>(null);
  const guard = useCushionWrite();
  const [clearing, setClearing] = useState<'goal' | 'balance' | null>(null);
  const [reset, setReset] = useState({ goal: 0, balance: 0 });
  // aufraeumen-2, P: „Ziel & Regel“ – goal, balance and rule folded into one row; open without a goal
  const [fold, setFold] = useState(goal === null);
  const foldId = useId();
  const celebrate = (stages: number[]) => {
    if (stages.length) setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: stages.includes(100) }));
  };
  return (
    <BottomSheet title={t('cushion.title')} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col gap-5 pb-2" data-testid="polster-sheet">
        {goal !== null && <GoalCard settings={settings} party={party} />}
        {/* hero-donut: what to do with the month's Überschuss (or its gap) – moved here from the month card */}
        <MonthSplit ds={ds} period={period ?? active} active={active} plan={plan} />
        <div className="flex flex-col gap-2.5" data-testid="polster-moves">
          <MoveButtons onMove={(d) => setDir((x) => (x === d ? null : d))} testId="polster" active={dir} />
          {dir && <MoveForm key={dir} dir={dir} balance={balance ?? 0} onDone={() => setDir(null)} onStages={celebrate} />}
        </div>
        {balance !== null && cover.months !== null && (
          <section className="flex flex-col gap-2.5 rounded-2xl border border-edge bg-raised p-4" data-testid="polster-pays">
            <h3 className="flex items-center text-[15px] font-semibold text-ink">
              {t('cushion.pays')}
              <InfoTip label={t('cushion.pays.info.label')} title={t('cushion.pays')} className="-my-3 -ml-1 shrink-0" testId="polster-pays-info">
                <span className="num" data-testid="polster-pays-avg">
                  {cover.spielgeld > 0
                    ? t('cushion.avgSpielgeld', { fix: eurRound(cover.fixed), spielgeld: eurRound(cover.spielgeld) })
                    : t('cushion.avg', { fix: eurRound(cover.fixed) })}
                </span>
              </InfoTip>
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Cover n={cover.months} label={t('cushion.months')} atGoal={cover.atGoal} testId="polster-pays-fixed" />
              <Cover n={cover.monthsWithSpielgeld!} label={t('cushion.monthsSpielgeld')} atGoal={cover.atGoalWithSpielgeld} testId="polster-pays-spielgeld" />
            </div>
          </section>
        )}
        <section className="flex flex-col gap-2.5" data-testid="polster-fold" data-open={fold ? '' : undefined}>
          <button
            type="button"
            onClick={() => setFold((f) => !f)}
            aria-expanded={fold}
            aria-controls={foldId}
            className="focus-ring press flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-edge bg-raised px-4 text-left"
            data-testid="polster-fold-toggle"
          >
            <span className="text-[15px] font-semibold text-ink">{t('cushion.fold')}</span>
            <span className="num flex min-w-0 items-center gap-1 text-[14px] text-ink-soft" data-testid="polster-fold-summary">
              <span className="truncate">
                {t('cushion.fold.summary', {
                  ziel: goal === null ? '–' : eur(goal),
                  regel: settings.cushionRule === 'share' ? t('cushion.rule.shareShort', { prozent: settings.cushionShare }) : t('cushion.rule.allShort'),
                })}
              </span>
              <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${fold ? 'rotate-90' : ''}`} aria-hidden="true" />
            </span>
          </button>
          {fold && (
            <div id={foldId} className="flex flex-col gap-5" data-testid="polster-fold-body">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-ink-soft">
                {t('cushion.goalField')}
                <CentsField
                  key={`goal-${reset.goal}`}
                  cents={goal}
                  onCommit={(v) => guard(setCushionGoal(db, v)).then(() => undefined)}
                  onClear={() => setClearing('goal')}
                  testId="polster-goal-input"
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-ink-soft">
                {t('cushion.balanceField')}
                <CentsField
                  key={`balance-${reset.balance}`}
                  cents={balance}
                  onCommit={(v) => guard(setCushionBalance(db, v)).then(() => undefined)}
                  onClear={() => setClearing('balance')}
                  testId="polster-balance-input"
                />
              </label>
            </div>
            {clearing && (
              <ClearConfirm
                key={clearing}
                which={clearing}
                onConfirm={() => {
                  const which = clearing;
                  setClearing(null);
                  void guard(which === 'balance' ? setCushionBalance(db, null) : setCushionGoal(db, null));
                }}
                onCancel={() => {
                  // the field shows the stored value again (a fresh field), nothing is written
                  const which = clearing;
                  setClearing(null);
                  setReset((r) => ({ ...r, [which]: r[which] + 1 }));
                }}
              />
            )}
            <fieldset className="flex flex-col gap-2" data-testid="polster-rule" data-rule={settings.cushionRule}>
              <legend className="mb-2 text-[14px] font-semibold text-ink">{t('cushion.rule')}</legend>
              {(['all', 'share'] as const).map((rule) => (
                <label
                  key={rule}
                  className={`flex min-h-11 items-center gap-2.5 rounded-xl border bg-raised px-3 text-[14px] text-ink ${settings.cushionRule === rule ? 'border-accent' : 'border-edge'}`}
                >
                  <input
                    type="radio"
                    name="polster-rule"
                    checked={settings.cushionRule === rule}
                    onChange={() => void setCushionRule(db, rule)}
                    className="h-[18px] w-[18px] accent-accent"
                    data-testid={`polster-rule-${rule}`}
                  />
                  {rule === 'all' ? t('cushion.rule.all') : t('cushion.rule.share', { prozent: settings.cushionShare })}
                </label>
              ))}
              {settings.cushionRule === 'share' && (
                <label className="flex items-center justify-between gap-3 px-1 text-[13px] font-medium text-ink-soft">
                  {t('cushion.share')}
                  <input
                    type="number"
                    min={1}
                    max={99}
                    inputMode="numeric"
                    defaultValue={settings.cushionShare}
                    key={settings.cushionShare}
                    onBlur={(e) => {
                      const v = Number(e.currentTarget.value);
                      if (Number.isInteger(v) && v >= 1 && v <= 99) void setCushionRule(db, 'share', v);
                    }}
                    className="num h-11 w-20 rounded-xl border border-edge bg-field px-3 text-right text-[16px] font-semibold text-ink"
                    data-testid="polster-share-input"
                  />
                </label>
              )}
            </fieldset>
            </div>
          )}
        </section>
        <History moves={settings.cushionMoves} />
      </div>
    </BottomSheet>
  );
}

/** „+ Einzahlen“ / „− Entnehmen“: amount (cents), an optional note (≤ 40 characters), today. Rückgängig via the hint. */
function MoveForm({ dir, balance, onDone, onStages }: { dir: 'in' | 'out'; balance: number; onDone: () => void; onStages: (s: number[]) => void }) {
  const toast = useToast();
  const guard = useCushionWrite();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [fromSalary, setFromSalary] = useState(true);
  const value = parseAmount(text);
  const cents = value === null || value <= 0 ? 0 : toCents(value);
  const valid = cents > 0 && (dir === 'in' || balance > 0);
  const save = async () => {
    if (!valid) return;
    const r = await guard(addCushionMove(db, dir === 'in' ? cents : -cents, note, undefined, fromSalary));
    if (!r) return;
    onStages(r.stages);
    onDone();
    toast({
      message: t(r.amount > 0 ? 'cushion.toast.moveIn' : 'cushion.toast.moveOut', { betrag: eur(Math.abs(r.amount)) }),
      actionLabel: t('cushion.undo'),
      onAction: () => void guard(removeCushionMove(db, r.id)),
      durationMs: 5000,
    });
  };
  return (
    <form
      className="flex flex-col gap-2.5 rounded-2xl border border-edge bg-raised p-3.5"
      data-testid="polster-move-form"
      data-dir={dir}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-soft">
        {t('cushion.move.amount')}
        <TextCents value={text} onChange={setText} testId="polster-move-amount" autoFocus />
      </label>
      <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-soft">
        {t('cushion.move.note')}
        <input
          type="text"
          value={note}
          maxLength={CUSHION_NOTE_MAX}
          onChange={(e) => setNote(e.currentTarget.value)}
          className="h-12 rounded-2xl border border-edge bg-field px-3 text-[16px] text-ink"
          data-testid="polster-move-note"
        />
      </label>
      <SwitchField label={t('cushion.move.fromSalary')} checked={fromSalary} onChange={setFromSalary} info={t('cushion.move.fromSalary.info')} testId="polster-move-salary" />
      <div className="flex items-center gap-2">
        <button type="submit" className={`${ACTION} flex-1`} disabled={!valid} data-testid="polster-move-save">
          {t(dir === 'in' ? 'cushion.move.in.save' : 'cushion.move.out.save')}
        </button>
        <button type="button" className={`${BUTTON} text-ink-soft`} onClick={onDone} data-testid="polster-move-cancel">
          {t('cushion.move.cancel')}
        </button>
      </div>
    </form>
  );
}

/** „Verlauf“: the last 5 moves (Datum · Notiz/Quelle · ±Betrag), „Alle anzeigen ›“. */
function History({ moves }: { moves: CushionMove[] }) {
  const [all, setAll] = useState(false);
  const [entry, setEntry] = useState<{ id: string; from: HTMLElement } | null>(null);
  const open = entry ? moves.find((m) => m.id === entry.id) : undefined;
  const list = useMemo(() => movesNewestFirst(moves), [moves]);
  const shown = all ? list : list.slice(0, 5);
  return (
    <section className="flex flex-col gap-1.5" data-testid="polster-history" data-count={moves.length}>
      <h3 className="text-[15px] font-semibold text-ink">{t('cushion.history')}</h3>
      {list.length === 0 ? (
        <p className="text-[14px] text-ink-mute">{t('cushion.history.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {shown.map((m) => {
            const salary = fromSalaryOf(m);
            return (
              <li key={m.id} data-testid="polster-history-row" data-source={m.source} data-cents={m.amount} data-salary={salary ? '' : undefined}>
                <button
                  type="button"
                  className="focus-ring num -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-baseline justify-between gap-3 rounded-xl px-2 py-2 text-left text-[14px] hover:bg-control"
                  onClick={(e) => setEntry({ id: m.id, from: e.currentTarget })}
                  data-testid="polster-history-open"
                >
                  <span className="min-w-0 text-ink-soft">
                    <span className="text-ink-mute">{formatDate(m.date)}</span> · <span className="break-words text-ink">{moveLabel(m)}</span>
                    {!salary && (
                      <span className="block text-[12px] text-ink-mute" data-testid="polster-history-not-salary">
                        {t('cushion.history.notFromSalary')}
                      </span>
                    )}
                  </span>
                  <span className={`shrink-0 font-semibold ${m.amount < 0 ? 'text-ink' : 'text-paid-ink'}`}>
                    {m.amount < 0 ? '−' : '+'}
                    {eur(Math.abs(m.amount))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 5 && (
        <button type="button" className={`${BUTTON} self-start -ml-2 text-accent-ink`} onClick={() => setAll((a) => !a)} aria-expanded={all} data-testid="polster-history-all">
          {t(all ? 'cushion.history.less' : 'cushion.history.all')}
        </button>
      )}
      {open && entry && <MoveSheet move={open} returnFocusTo={entry.from} onClose={() => setEntry(null)} />}
    </section>
  );
}

/**
 * sparquote: one entry of „Verlauf“ – amount, date and note only shown (a correction goes via „Aktueller Stand“),
 * „Vom Gehalt“ changeable, saved at once.
 */
function MoveSheet({ move, returnFocusTo, onClose }: { move: CushionMove; returnFocusTo: HTMLElement; onClose: () => void }) {
  const ROW = 'num flex justify-between gap-3 py-2 text-[15px]';
  return (
    <BottomSheet title={moveLabel(move)} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col pb-2" data-testid="polster-entry" data-id={move.id}>
        <dl className="flex flex-col divide-y divide-line">
          <div className={ROW}>
            <dt className="text-ink-soft">{t('cushion.move.amount')}</dt>
            <dd className="font-semibold text-ink" data-testid="polster-entry-amount">
              {move.amount < 0 ? '−' : '+'}
              {eur(Math.abs(move.amount))}
            </dd>
          </div>
          <div className={ROW}>
            <dt className="text-ink-soft">{t('amount.date')}</dt>
            <dd className="text-ink" data-testid="polster-entry-date">
              {formatDate(move.date)}
            </dd>
          </div>
          {move.note && (
            <div className={ROW}>
              <dt className="text-ink-soft">{t('cushion.entry.note')}</dt>
              <dd className="min-w-0 break-words text-right text-ink" data-testid="polster-entry-note">
                {move.note}
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-2 border-t border-line pt-1">
          <SwitchField
            label={t('cushion.move.fromSalary')}
            checked={fromSalaryOf(move)}
            onChange={(v) => void setMoveFromSalary(db, move.id, v)}
            info={t('cushion.move.fromSalary.info')}
            testId="polster-entry-salary"
          />
        </div>
      </div>
    </BottomSheet>
  );
}

/** The note, else where the move came from („Polster aufgefüllt · Dezember“, „Eingezahlt“, „Stand eingetragen“). */
function moveLabel(m: CushionMove): string {
  if (m.note) return m.note;
  const month = /^m-(\d{4}-\d{2})/.exec(m.id)?.[1];
  const of = month ? ` · ${monthName(month)}` : '';
  if (m.id.includes('-diff')) return `${t('cushion.src.diff')}${of}`;
  if (m.source === 'split') return `${t('cushion.src.split')}${of}`;
  if (m.source === 'gap') return `${t('cushion.src.gap')}${of}`;
  if (m.source === 'start') return t('cushion.src.start');
  if (m.source === 'fix') return t('cushion.src.fix');
  return t(m.amount < 0 ? 'cushion.src.out' : 'cushion.src.in');
}

function Cover({ n, label, atGoal, testId }: { n: number; label: string; atGoal: number | null; testId: string }) {
  return (
    <div className="rounded-xl bg-control p-3" data-testid={testId}>
      <p className="num text-[26px] font-bold leading-tight text-ink" data-testid={`${testId}-n`}>
        {dec(n)}
      </p>
      <p className="text-[13px] leading-snug text-ink-mute">{label}</p>
      {atGoal !== null && (
        <p className="num mt-1 text-[12px] text-ink-mute" data-testid={`${testId}-goal`}>
          {t('cushion.atGoal', { n: dec(atGoal) })}
        </p>
      )}
    </div>
  );
}

/** The green card of „Dein Polster“: Stand, „Ziel € X“, the bar, the next stage and „Noch € X bis {Etappe} %.“ */
function GoalCard({
  settings,
  party,
}: {
  settings: KontoSettings;
  party: { run: number; goal: boolean } | null;
}) {
  const goal = settings.cushionGoal!;
  const balance = settings.cushionBalance ?? 0;
  const pct = cushionPercent(balance, goal) ?? 0;
  const next = nextStage(pct);
  return (
    <section className="hero surface flex flex-col gap-2.5 p-5" data-testid="polster-goal-card" data-percent={pct} data-done={party ? '' : undefined}>
      {/* a stage crossed by a move: the confetti in the strip at the bottom of the card */}
      {party && <Confetti key={`polster-${party.run}`} seed={`polster-${party.run}`} falling />}
      <p className="num flex items-baseline justify-between text-[15px] text-ink-soft">
        <span>{t('cushion.done')}</span>
        <span data-testid="polster-goal">{t('cushion.goal', { betrag: eur(goal) })}</span>
      </p>
      <p className="num text-[40px] font-bold leading-tight tracking-[-0.03em] text-ink" data-testid="polster-balance">
        {eur(balance)}
      </p>
      <CushionBar balance={balance} goal={goal} height={14} testId="polster-bar" />
      <p className="num flex flex-wrap justify-between gap-x-3 text-[14px]">
        <span className="font-semibold text-ink" data-testid="polster-progress">
          {progressText(balance, goal)}
        </span>
        {next !== null && next < 100 && <span className="text-ink-soft" data-testid="polster-next">{t('cushion.nextStage', { prozent: next })}</span>}
      </p>
      {balance >= goal ? (
        <p className="rounded-xl bg-white/10 p-3 text-[15px] font-semibold text-ink" data-testid="polster-reached">
          {t('cushion.reached')}
        </p>
      ) : null}
    </section>
  );
}

/** Screen 4: the Polster-Ziel line of „Dein Plan“ – the bar, „Heute € X · {p} % · {n} Monate Fixkosten“, „ändern ›“. */
export function PlanCushionLine({ plan }: { plan: MonthPlan }) {
  const { settings } = useKonto();
  const button = useRef<HTMLButtonElement>(null);
  const balance = settings.cushionBalance ?? 0;
  const goal = settings.cushionGoal;
  const cover = useMemo(() => cushionCover(plan, balance, goal), [plan, balance, goal]);
  if (!cushionActive(cushionOf(settings)) && goal === null) return null;
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openPolster({ returnFocusTo: button.current })}
      className="focus-ring flex w-full flex-col gap-2 rounded-2xl border border-edge bg-raised p-3.5 text-left"
      data-testid="plan-cushion-line"
    >
      <span className="num flex w-full justify-between gap-3 text-[15px] font-semibold text-ink">
        <span>{goal === null ? t('cushion.card') : t('plan2.cushion.goal', { betrag: eur(goal) })}</span>
        <span className="text-accent-ink">{t('plan2.cushion.change')}</span>
      </span>
      {goal !== null && <CushionBar balance={balance} goal={goal} height={10} testId="plan-cushion-bar" />}
      <span className="num text-[13px] text-ink-mute" data-testid="plan-cushion-today">
        {t('plan2.cushion.today', { betrag: eur(balance), prozent: cushionPercent(balance, goal) ?? 0, n: dec(cover.months ?? 0) })}
      </span>
    </button>
  );
}
