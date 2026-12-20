// polster-ziel (Design-Canvas „Erbse – Polster-Ziel Mockups“, Screens 1–5): the Polster and its goal. Every number
// comes from src/lib/polster.ts (cents), which reads the month cards (monthCard) and the plan (monthPlan). The
// Polster changes only when the user confirms („Polster aufgefüllt“ / „Aus Polster genommen“) or enters it.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { db } from '../../db/db';
import {
  addCushionMove,
  balanceWithout,
  confirmCushion,
  deleteCushionMove,
  moveDeletable,
  removeCushionMove,
  restoreCushionMove,
  setCushionBalance,
  setCushionGoal,
  setCushionRule,
  setMoveFromSalary,
  settleCushionDiff,
  undoCushion,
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
  type CushionCover,
  type CushionRow,
} from '../../lib/polster';
import { onOpenPolster, openPolster, type OpenPolster } from '../../lib/polsterBus';
import { closePopover } from '../../lib/popoverBus';
import type { Dataset, Period } from '../../lib/types';
import { useMonthStart } from '../../lib/useToday';
import { BottomSheet } from '../BottomSheet';
import { Confetti } from '../Confetti';
import { AmountInput, SwitchField } from '../form';
import { defaultFromSalary, fromSalaryOf } from '../../lib/sparquote';
import { CheckIcon, ChevronRight, TrashIcon } from '../Icons';
import { useToast } from '../Toast';
import { historyDate, polsterHead, polsterInfo, polsterSentence, ruleText } from '../../lib/polsterText';
import { useMonthPlan } from './DeinMonatCard';
import { reserveSummary } from '../../lib/reserveSummary';
import { chipOffer, type SurplusOffer } from '../../lib/verteilen';
import { openVerteilen } from '../../lib/verteilenBus';
import { InfoTip } from '../InfoTip';

/** cents → „€ 14.000“ (cents only when there are any) */
const eur = (cents: number) => formatEUR(cents / 100);
/** months with one decimal („4,1“) */
const dec = (n: number) => n.toLocaleString('de-AT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const BUTTON = 'focus-ring inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-semibold';
/** the action of the green card (as „Überwiesen“ there) */
export const ACTION =
  'focus-ring press inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-100 px-5 text-center text-[15px] font-semibold leading-snug text-brand-700 shadow-card disabled:opacity-40';
/** „ca. € 3.425“: whole euros */

/** The plan with the Polster: the rows of „Dein Plan“ (month cards) and the projection from today's Polster on. */
export function useCushionPlan(ds: Dataset, plan: MonthPlan): { c: Cushion; rows: PlanRow[]; proj: CushionRow[] } {
  const { settings } = useKonto();
  const start = useMonthStart();
  const c = useMemo(() => cushionOf(settings), [settings]);
  const rows = useMemo(() => planRows(ds, plan, start), [ds, plan, start]);
  const proj = useMemo(() => projectCushion(rows, c), [rows, c]);
  return { c, rows, proj };
}

/** hero-donut / chip-verteilt: what the chip at the bottom of the month card offers (chipOffer, src/lib/verteilen.ts). */
export function useSurplusOffer(ds: Dataset, period: Period, active: Period, left: number | null): SurplusOffer {
  const { settings } = useKonto();
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const { c, proj } = useCushionPlan(ds, plan);
  const sum = useMemo(() => reserveSummary({ ds, plan, settings, start }), [ds, plan, settings, start]);
  return chipOffer({ settings, c, proj, sum, period, active, left });
}

/** „Verteilen ›“ / „✓ Verteilt ›“ / „€ Z aus dem Polster ›“: opens „{Monat}-Überschuss“ (verteilen-sheet). */
export function SurplusChip({ ds, period, active, left }: { ds: Dataset; period: Period; active: Period; left: number | null }) {
  const offer = useSurplusOffer(ds, period, active, left);
  const button = useRef<HTMLButtonElement>(null);
  if (offer === null) return null;
  const done = offer.kind === 'done';
  const label = done ? t('donut.chip.done') : offer.kind === 'split' ? t('donut.chip.split') : t('donut.chip.out', { betrag: eur(offer.amount) });
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openVerteilen({ returnFocusTo: button.current, period })}
      className="hero-chip focus-ring num inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full px-3 text-[13px] font-semibold"
      data-testid="dein-monat-chip"
      data-kind={offer.kind}
    >
      {done && <CheckIcon size={14} strokeWidth={2.6} className="mr-1 shrink-0" aria-hidden="true" />}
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
export function SurplusDiff({ period, surplus, remembered, onStages }: { period: Period; surplus: number; remembered: number | undefined; onStages: (s: number[]) => void }) {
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
export function useCushionWrite() {
  const toast = useToast();
  return <T,>(p: Promise<T>): Promise<T | undefined> =>
    p.catch((e: unknown) => {
      if (!(e instanceof CushionWriteError)) throw e;
      toast({ message: t('cushion.saveFailed'), durationMs: 5000 });
      return undefined;
    });
}

/** The one place „Dein Polster“ lives: opened via openPolster() (the card, the settings). */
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
  return <PolsterSheet ds={ds} active={active} returnFocusTo={open.returnFocusTo} move={open.move} onClose={() => setOpen(null)} />;
}

/**
 * Screen 18, „Dein Polster“ (verteilen-sheet): the head card (Stand with „Korrigieren“, the goal, the bar),
 * „+ Einzahlen“ / „− Entnehmen“, „Damit zahlst du“, „Ziel & Regel“ (goal and rule) and „Verlauf“. The month's
 * Überschuss is distributed in its own sheet („{Monat}-Überschuss“, VerteilenSheet.tsx).
 */
export function PolsterSheet({
  ds,
  active,
  onClose,
  returnFocusTo,
  move,
}: {
  ds: Dataset;
  active: Period;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
  move?: 'in' | 'out';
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
  // „Korrigieren“: the field „Aktueller Stand“ (open without a Polster)
  const [correcting, setCorrecting] = useState(balance === null);
  // aufraeumen-2, P: „Ziel & Regel“ – folded into one row; open without a goal
  const [fold, setFold] = useState(goal === null);
  const foldId = useId();
  const correctId = useId();
  const celebrate = (stages: number[]) => {
    if (stages.length) setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: stages.includes(100) }));
  };
  const clear = (which: 'goal' | 'balance') => (
    <ClearConfirm
      key={which}
      which={which}
      onConfirm={() => {
        setClearing(null);
        void guard(which === 'balance' ? setCushionBalance(db, null) : setCushionGoal(db, null));
      }}
      onCancel={() => {
        // the field shows the stored value again (a fresh field), nothing is written
        setClearing(null);
        setReset((r) => ({ ...r, [which]: r[which] + 1 }));
      }}
    />
  );
  return (
    <BottomSheet title={t('cushion.title')} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col gap-5 pb-2" data-testid="polster-sheet">
        <div className="flex flex-col gap-2.5">
          <GoalCard settings={settings} party={party} cover={cover} correct={{ open: correcting, id: correctId, toggle: () => setCorrecting((x) => !x) }} />
          {correcting && (
            <div id={correctId} className="flex flex-col gap-2.5" data-testid="polster-correct-body">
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
              {clearing === 'balance' && clear('balance')}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2.5" data-testid="polster-moves">
          <MoveButtons onMove={(d) => setDir((x) => (x === d ? null : d))} testId="polster" active={dir} />
          {dir && <MoveForm key={dir} dir={dir} balance={balance ?? 0} onDone={() => setDir(null)} onStages={celebrate} />}
        </div>
        {/* aufraeumen-3, Board 21: „Ziel und Regel“ as a card – title, „Ändern“, the rule in plain words */}
        <section className="flex flex-col gap-2.5 rounded-2xl border border-edge bg-raised p-4" data-testid="polster-fold" data-open={fold ? '' : undefined}>
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink">{t('cushion4.fold')}</span>
              <span className="num block text-[13px] leading-5 text-ink-mute" data-testid="polster-fold-summary">
                {ruleText(settings.cushionRule, settings.cushionShare)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setFold((f) => !f)}
              aria-expanded={fold}
              aria-controls={foldId}
              className="focus-ring -my-2 -mr-2 min-h-11 shrink-0 rounded-xl px-2 text-[15px] font-semibold text-accent-ink hover:bg-accent-soft"
              data-testid="polster-fold-toggle"
            >
              {t('cushion4.change')}
            </button>
          </div>
          {fold && (
            <div id={foldId} className="flex flex-col gap-5" data-testid="polster-fold-body">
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
              {clearing === 'goal' && clear('goal')}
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

/**
 * „+ Einzahlen“ / „− Entnehmen“: amount (cents), an optional note (≤ 40 characters), today. Rückgängig via the hint.
 * „Vom Gehalt“ starts as defaultFromSalary: on for „Einzahlen“, off for „Entnehmen“ (verteilen-sheet, Y).
 */
function MoveForm({ dir, balance, onDone, onStages }: { dir: 'in' | 'out'; balance: number; onDone: () => void; onStages: (s: number[]) => void }) {
  const toast = useToast();
  const guard = useCushionWrite();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [fromSalary, setFromSalary] = useState(() => defaultFromSalary('manual', dir === 'in' ? 1 : -1));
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
                  {/* aufraeumen-3, Board 21: kind left, amount right, the date below („19.12.“ this year); „vom Gehalt“ only for those from the salary */}
                  <span className="min-w-0">
                    <span className="block break-words text-ink">{moveLabel(m)}</span>
                    <span className="block text-[13px] leading-5 text-ink-mute" data-testid="polster-history-date">
                      {historyDate(m.date)}
                      {salary && (
                        <span data-testid="polster-history-salary">
                          {', '}
                          {t('cushion4.fromSalary')}
                        </span>
                      )}
                    </span>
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
      {open && entry && <MoveSheet move={open} moves={moves} returnFocusTo={entry.from} onClose={() => setEntry(null)} />}
    </section>
  );
}

/**
 * sparquote: one entry of „Verlauf“ – amount, date and note only shown, „Vom Gehalt“ changeable, saved at once.
 * verteilen-sheet, X: „Eintrag löschen“ for „+ Einzahlen“ / „− Entnehmen“ and a difference, after a question; the
 * others name where they change (ⓘ). A Stand below 0 is refused.
 */
function MoveSheet({ move, moves, returnFocusTo, onClose }: { move: CushionMove; moves: CushionMove[]; returnFocusTo: HTMLElement; onClose: () => void }) {
  const toast = useToast();
  const guard = useCushionWrite();
  const [asking, setAsking] = useState(false);
  const deletable = moveDeletable(move);
  const after = balanceWithout(moves, move.id) ?? 0;
  const ROW = 'num flex justify-between gap-3 py-2 text-[15px]';
  const remove = async () => {
    const r = await guard(deleteCushionMove(db, move.id));
    if (r === undefined || r === null || r === 'locked') return;
    if (r === 'negative') {
      setAsking(false);
      return;
    }
    onClose();
    toast({
      message: t('cushion.toast.deleted', { betrag: `${r.amount < 0 ? '−' : '+'}${eur(Math.abs(r.amount))}` }),
      actionLabel: t('cushion.undo'),
      onAction: () => void guard(restoreCushionMove(db, r)),
      durationMs: 5000,
    });
  };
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
        <div className="mt-3 border-t border-line pt-3">
          {!deletable ? (
            <p className="flex items-center text-[14px] text-ink-soft" data-testid="polster-entry-locked">
              {t('cushion.entry.delete')}
              <InfoTip label={t('cushion.entry.locked.label')} title={t('cushion.entry.delete')} className="-my-3 shrink-0" testId="polster-entry-locked-info">
                {t('cushion.entry.locked')}
              </InfoTip>
            </p>
          ) : after < 0 ? (
            <p className="text-[14px] font-medium text-ink" role="status" data-testid="polster-entry-negative">
              {t('cushion.entry.negative')}
            </p>
          ) : asking ? (
            <div role="alertdialog" aria-modal="false" aria-labelledby={`${move.id}-del`} className="flex flex-col gap-3 rounded-2xl border border-edge bg-raised p-4" data-testid="polster-entry-confirm">
              <h3 id={`${move.id}-del`} className="text-[16px] font-semibold text-ink">
                {t('cushion.entry.delete.title')}
              </h3>
              <p className="num text-[14px] text-ink-soft" data-testid="polster-entry-after">
                {t('cushion.entry.delete.text', { betrag: eur(after) })}
              </p>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => void remove()} className={`${BUTTON} h-12 w-full rounded-2xl bg-danger text-[16px] text-white hover:bg-danger-hover`} data-testid="polster-entry-delete-confirm">
                  {t('cushion.clear.confirm')}
                </button>
                <button type="button" onClick={() => setAsking(false)} className={`${BUTTON} h-12 w-full rounded-2xl text-[16px] font-medium text-ink-soft hover:bg-zinc-100`} data-testid="polster-entry-delete-cancel">
                  {t('cushion.clear.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAsking(true)}
              className={`${BUTTON} h-12 w-full gap-2 rounded-2xl border-2 border-danger text-[16px] text-danger`}
              data-testid="polster-entry-delete"
            >
              <TrashIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('cushion.entry.delete')}
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}

/** The note, else where the move came from („Polster aufgefüllt, Dezember“, „Eingezahlt“, „Stand eingetragen“). */
function moveLabel(m: CushionMove): string {
  if (m.note) return m.note;
  const month = /^m-(\d{4}-\d{2})/.exec(m.id)?.[1];
  const of = month ? `, ${monthName(month)}` : '';
  if (m.id.includes('-diff')) return `${t('cushion.src.diff')}${of}`;
  if (m.source === 'split') return `${t('cushion.src.split')}${of}`;
  if (m.source === 'gap') return `${t('cushion.src.gap')}${of}`;
  if (m.source === 'start') return t('cushion.src.start');
  if (m.source === 'fix') return t('cushion.src.fix');
  return t(m.amount < 0 ? 'cushion.src.out' : 'cushion.src.in');
}

/**
 * aufraeumen-3, Board 21: the green card of „Dein Polster“ – top left „€ {fehlt} bis zum Ziel“ (reached: „Ziel
 * erreicht“), top right „Ziel € {Ziel}“; the Stand large, the bar, „Reicht für {n} Monate Fixkosten.“ with an ⓘ (the
 * numbers of the former card „Damit zahlst du“), and one button „Stand korrigieren“ (full width, ≥ 44 px).
 * Without a goal: „Geschafft“ and the Stand (polster-head).
 */
function GoalCard({
  settings,
  party,
  cover,
  correct,
}: {
  settings: KontoSettings;
  party: { run: number; goal: boolean } | null;
  cover: CushionCover;
  correct: { open: boolean; id: string; toggle: () => void };
}) {
  const goal = settings.cushionGoal;
  const balance = settings.cushionBalance ?? 0;
  const pct = goal === null ? 0 : (cushionPercent(balance, goal) ?? 0);
  const head = polsterHead(balance, goal);
  const sentence = settings.cushionBalance === null ? null : polsterSentence(cover);
  const info = polsterInfo(cover);
  return (
    <section
      className="hero surface flex flex-col gap-2.5 p-5"
      data-testid={goal === null ? 'polster-head' : 'polster-goal-card'}
      data-percent={goal === null ? undefined : pct}
      data-done={party ? '' : undefined}
      data-reached={head.reached || undefined}
    >
      {/* a stage crossed by a move: the confetti in the strip at the bottom of the card */}
      {party && <Confetti key={`polster-${party.run}`} seed={`polster-${party.run}`} falling />}
      <p className="num flex flex-wrap items-baseline justify-between gap-x-3 text-[15px] text-ink-soft">
        <span className={head.reached ? 'font-semibold text-ink' : ''} data-testid="polster-progress">
          {head.left}
        </span>
        {head.right && <span data-testid="polster-goal">{head.right}</span>}
      </p>
      <span className="num text-[40px] font-bold leading-tight tracking-[-0.03em] text-ink" data-testid="polster-balance">
        {eur(balance)}
      </span>
      {goal !== null && <CushionBar balance={balance} goal={goal} height={14} testId="polster-bar" />}
      {sentence && (
        <p className="num flex items-center text-[15px] text-ink" data-testid="polster-pays">
          <span data-testid="polster-pays-sentence" data-months={cover.months ?? undefined}>
            {sentence}
          </span>
          {info && (
            <InfoTip label={t('cushion4.info.label')} title={t('cushion4.info.title')} className="-my-3 shrink-0" testId="polster-pays-info">
              <span className="num" data-testid="polster-pays-more">
                {info}
              </span>
            </InfoTip>
          )}
        </p>
      )}
      <button
        type="button"
        onClick={correct.toggle}
        aria-expanded={correct.open}
        aria-controls={correct.id}
        className="focus-ring press mt-1 flex min-h-11 w-full items-center justify-center rounded-xl hero-outline text-[15px] font-semibold"
        data-testid="polster-correct"
      >
        {t('cushion4.correct')}
      </button>
    </section>
  );
}
