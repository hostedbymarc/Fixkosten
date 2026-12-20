import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { answerMonthCheck, markPlanSalaryHintSeen } from '../../db/kontoActions';
import { saveMonthClose } from '../../db/repo';
import { useKonto } from '../../db/useKonto';
import { localToday } from '../../lib/activeMonth';
import { amountToInput, currencySymbol, formatEUR, parseAmount } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { inclLine, monthPlan, type MonthPlan } from '../../lib/monthPlan';
import { monthCard, type CardItem, type CardRow } from '../../lib/monthCard';
import { monthFigures, monthItems } from '../../lib/calc';
import { monthDone } from '../../lib/celebration';
import { reducedMotion } from '../../lib/entrance';
import { salaryWhen } from '../../lib/salaryMonth';
import { useCelebration } from '../useCelebration';
import { monthName } from '../../lib/period';
import { openPlan } from '../../lib/planBus';
import { amountTargetOf, openAmount, type AmountTarget } from '../../lib/amountBus';
import type { Dataset, Period } from '../../lib/types';
import { useActiveMonth, useMonthStart } from '../../lib/useToday';
import { CheckIcon, ChevronDown, ChevronRight } from '../Icons';
import { AmountInput } from '../form';
import { KontoSetup, useKontoEffects } from './KontoTile';
import { FehlbetragSwatch, HeroDonut, segmentColor, segmentName } from './HeroDonut';
import { SurplusChip } from './Polster';
import { donut, pct1, ringAmounts, ringFigures, ringProgress, type RingAmounts, type RingFigures, type Segment, type SegmentKey } from '../../lib/heroDonut';
import { quoteText, sparquote } from '../../lib/sparquote';
import { InfoTip } from '../InfoTip';

const money = (v: number) => formatEUR(v, { fixed: true });
const minus = (v: number) => `− ${money(v)}`;

/** monthPlan with the stored settings – recomputed on every change of the data or the settings. */
export function useMonthPlan(ds: Dataset, active: Period): MonthPlan {
  const { settings } = useKonto();
  const start = useMonthStart();
  return useMemo(() => monthPlan(ds, active, settings, start), [ds, active, settings, start]);
}

/**
 * „Dein Monat“ (alle-monate-gleich): ONE card for EVERY month – past, active, future – the same component in the
 * same order. The period of the month, paid by the salary that came at its start: Netto, ① to the
 * Fixkostenkonto (or set aside), ② paid directly, ③ Vermögensaufbau, ④ Spielgeld, then „Überschuss in diesem
 * Monat“ as the biggest number of the screen, over the limit „Spielgeld € X drüber“ and, in the active month, the one action of the
 * month. The bills row and the confetti at the bottom. Under the card, in the active month only: the next
 * salary and „Plan ansehen“. Every number: monthCard() with the plan of the active month.
 */
export function DeinMonatCard({ ds, period, onOpenSalary }: { ds: Dataset; period: Period; onOpenSalary: () => void }) {
  const { settings } = useKonto();
  const active = useActiveMonth();
  const [setup, setSetup] = useState(false);
  return (
    <>
      {settings.setupDone ? (
        <>
          <Card ds={ds} period={period} active={active} onOpenSalary={onOpenSalary} />
          {period === active && <NextSalaryLine ds={ds} active={active} />}
        </>
      ) : (
        <section className="hero surface flex flex-col items-start gap-3 p-5 md:p-6" data-testid="dein-monat" data-state="setup" aria-labelledby="dein-monat-title">
          <h2 id="dein-monat-title" className="text-[13px] font-medium text-ink-mute">
            {t('month.title')}
          </h2>
          <p className="text-[17px] font-semibold leading-snug text-ink">{t('month.setup')}</p>
          <button type="button" onClick={() => setSetup(true)} className={ACTION} data-testid="dein-monat-setup">
            {t('month.setup.action')}
          </button>
        </section>
      )}
      {/* outside the switch: once saved the card shows the month, the sheet stays until it closes itself and opens „Dein Plan“ */}
      {setup && <KontoSetup ds={ds} active={active} restart onClose={() => setSetup(false)} />}
    </>
  );
}

/** the one main action of the card: the filled button (redesign-1-grundlook, B5) */
const ACTION = 'focus-ring press btn-primary';

/** the value in a muted line, bright (as the amounts of the card) */
function bright(text: string, value: string) {
  const at = text.lastIndexOf(value);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-semibold text-ink">{value}</span>
      {text.slice(at + value.length)}
    </>
  );
}

function Card({ ds, period, active, onOpenSalary }: { ds: Dataset; period: Period; active: Period; onOpenSalary: () => void }) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const card = useMemo(() => monthCard(ds, period, plan, start), [ds, period, plan, start]);
  const figures = useMemo(() => monthFigures(ds, period, start), [ds, period, start]);
  const allPaid = monthDone(figures);
  // the live fall is FeierHost (over the screen); the hook still remembers the celebrated month
  useCelebration(period, allPaid);
  useKontoEffects(plan.state);
  const isActive = period === active;
  const current = plan.current;
  const account = plan.hasAccount;
  // the monthly transfer: an action of the active month only
  const check = isActive ? settings.checks.find((c) => c.period === active && c.deposited) : undefined;
  const canConfirm = isActive && !plan.state.monthDone;
  const p = card.spielgeld;
  const status = p === null ? 'none' : p.over > 0 ? 'over' : 'ok';
  const [splitOpen, setSplitOpen] = useSplitOpen();
  const noSalary = card.salary.value === null;
  const ring = useMemo(() => donut(card), [card]);
  const quote = useMemo(() => sparquote(card, settings.cushionMoves, settings.investedConfirmed, start), [card, settings.cushionMoves, settings.investedConfirmed, start]);
  // rücklage-quelle-und-ring: the middle counts every bill and the Vermögensaufbau from the net; a later month with
  // nothing paid yet shows „€ X GEPLANT · davon € Y VERMÖGENSAUFBAU“ (its salary entered or still planned)
  const rf = useMemo(() => ringFigures(monthItems(ds, period, start)), [ds, period, start]);
  const progress = ringProgress(rf);
  const amounts = ringAmounts(rf, period > active && rf.paidCount === 0);
  // a segment tapped: the legend opens on its row
  const [selected, setSelected] = useState<SegmentKey | null>(null);
  useEffect(() => setSelected(null), [period]);
  const legendOpen = splitOpen || selected !== null;

  return (
    <section
      className="hero hero-sheen surface flex flex-col p-5 md:p-6"
      data-done={allPaid || undefined}
      data-testid="dein-monat"
      data-period={period}
      data-when={isActive ? 'active' : period < active ? 'past' : 'future'}
      data-state={noSalary ? 'no-salary' : status === 'over' ? 'short' : status}
      aria-labelledby="dein-monat-title"
    >
      {/* redesign-1-grundlook, C3: no resting row of peas at the card's edge any more (the celebration is unchanged) */}
      <h2 id="dein-monat-title" className="sr-only">
        {t('month.title')}
      </h2>
      {/* the salary at the start of the period: „ausgezahlt am …“ once the day is reached, else „kommt am …“ */}
      <div className="flex items-start justify-between gap-3" data-testid="dein-monat-salary">
        <p className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug text-ink" data-testid="dein-monat-salary-title">
            {card.salary.title}
          </span>
          <span className="block text-[12px] leading-4 text-ink-mute" data-testid="dein-monat-salary-when">
            {/* gehalt-zum-planen: no entry → the planned salary, „geplant · kommt am 25.11.“ (short: one line on the iPhone SE) */}
            {card.salary.fallback ? t('month.salary.planned', { wann: salaryWhen(period, start, localToday(), true) }) : salaryWhen(period, start)}
          </span>
        </p>
        {card.salary.value !== null && <SalaryEdit period={period} salary={card.salary.value} fallback={card.salary.fallback} />}
      </div>
      {isActive && settings.planSalary === null && !settings.planSalaryHintSeen && <PlanSalaryHint />}

      {/* hero-donut: where the salary goes (outside) and how many bills are paid (inside) */}
      <HeroDonut donut={ring} progress={progress} planned={amounts.kind === 'planned'} selected={selected} onSelect={setSelected} />

      {noSalary ? (
        <div className="flex flex-col items-center gap-2" data-testid="dein-monat-no-salary">
          <button type="button" onClick={onOpenSalary} className="focus-ring inline-flex min-h-11 items-center gap-0.5 rounded-xl px-3 text-[15px] font-semibold text-accent-ink" data-testid="dein-monat-enter-salary">
            {t('donut.enter')}
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          {/* „So teilt sich dein Gehalt“: the legend of the ring, folded away by default, the state kept per device */}
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              void setSplitOpen(!legendOpen);
            }}
            aria-expanded={legendOpen}
            aria-controls="dein-monat-split"
            className="focus-ring -mx-2 flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-left text-[14px] font-medium text-ink-soft hover:bg-white/5"
            data-testid="dein-monat-split-toggle"
          >
            {t('month.split')}
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${legendOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <div id="dein-monat-split" className="fold grid" data-open={legendOpen || undefined} data-testid="dein-monat-split" aria-hidden={!legendOpen} {...(!legendOpen ? { inert: '' } : {})}>
            <div className="min-h-0 overflow-hidden">
              <ol className="num flex flex-col">
                {ring.rows.map((seg) => {
                  const common = { key: seg.key, ds, seg, net: ring.net!, focused: selected === seg.key };
                  if (seg.key === 'ruecklage')
                    return (
                      <Row
                        {...common}
                        row={card.reserve}
                        testId="dein-monat-transfer"
                        sub={isActive && current.period === plan.first.period ? inclText(plan) : undefined}
                        note={card.fromReserve > 0 ? t('month.fromReserve', { betrag: money(card.fromReserve) }) : undefined}
                      />
                    );
                  if (seg.key === 'direkt') return <Row {...common} row={card.direct} testId="dein-monat-direct" />;
                  if (seg.key === 'vermoegen')
                    return (
                      <Row
                        {...common}
                        row={card.wealth}
                        testId="dein-monat-wealth"
                        sub={card.wealth.notFromNet > 0 ? t('month.wealth.notFromNet', { betrag: money(card.wealth.notFromNet) }) : undefined}
                      />
                    );
                  if (seg.key === 'spielgeld')
                    return <Row {...common} row={card.unplanned} testId="dein-monat-unplanned" spielgeld={p === null ? undefined : { period, limit: p.limit }} />;
                  return <Row {...common} testId={seg.key === 'ueberschuss' ? 'dein-monat-surplus-row' : 'dein-monat-shortfall-row'} />;
                })}
              </ol>
              <p className="num mt-1 flex justify-between gap-3 border-t border-dashed border-edge pt-2.5 text-[13px] text-ink-soft" data-testid="dein-monat-split-sum">
                <span>{t('donut.sum')}</span>
                <span className="font-semibold text-ink" data-testid="dein-monat-split-sum-value">
                  {money(ring.net!)}
                </span>
              </p>
              {quote && (
                <div className="num flex items-start gap-1 pb-1 pt-1.5 text-[13px] leading-5 text-ink-soft" data-testid="dein-monat-sparquote" data-q1={quote.q1} data-q2={quote.q2 ?? undefined}>
                  <p className="min-w-0 flex-1 pt-[3px]">
                    <span data-testid="dein-monat-sparquote-q1">{bright(t('sparquote.line', { monat: monthName(period), q1: quoteText(quote.q1) }), `${quoteText(quote.q1)} %`)}</span>
                    {quote.q2 !== null && (
                      <>
                        {', '}
                        <span data-testid="dein-monat-sparquote-q2">{bright(t('sparquote.more', { q2: quoteText(quote.q2) }), `${quoteText(quote.q2)} %`)}</span>
                      </>
                    )}
                  </p>
                  <InfoTip label={`Erklärung: ${t('sparquote.info.title')}`} title={t('sparquote.info.title')} className="-my-2.5 shrink-0" testId="dein-monat-sparquote-info">
                    <p>{t('sparquote.info')}</p>
                  </InfoTip>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* redesign-1-grundlook, C2: what page 2 of the ring showed – paid / still open (or planned) – folded away */}
      {!noSalary && amounts.kind !== 'none' && <AmountsFold amounts={amounts} />}

      {/* the status of the month in one line (C1): the bills, and once confirmed the Rücklage */}
      <BillsLine figures={rf} period={period} reserve={check ? (account ? 'account' : 'aside') : null} />

      {/* the one action of the month: the transfer (replaces the monthly check) */}
      {canConfirm && current.transfer > 0 && (
        <button
          type="button"
          onClick={() => void answerMonthCheck(db, active, true, localToday(), current.transfer)}
          className={`${ACTION} mt-4 w-full`}
          data-testid="dein-monat-confirm"
        >
          {t(account ? 'month.confirm.account' : 'month.confirm.aside', { betrag: money(current.transfer) })}
        </button>
      )}

      {/* hero-donut: the Überschuss steps back to the bottom; the chip leads to „Dein Polster“ */}
      {!noSalary && (
        <div className="mt-4 border-t border-edge pt-3" data-testid="dein-monat-free">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="num text-[13px] text-ink-soft">
              {t('donut.surplus')}{' '}
              <span className={`font-semibold ${card.left! < 0 ? 'hero-warn' : 'text-ink'}`} data-testid="dein-monat-free-value" data-negative={card.left! < 0 || undefined}>
                {signed(card.left!)}
              </span>
            </p>
            <SurplusChip ds={ds} period={period} active={active} left={card.left} />
          </div>
          {/* only over the limit: a muted line in the warn token (spielgeld-pille-rechenfehler) */}
          {p !== null && p.over > 0 && (
            <p className="num hero-warn mt-0.5 text-[13px] leading-5" data-testid="dein-monat-over">
              {t('month.over', { betrag: money(p.over) })}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * „{Monat}-Gehalt · kommt am 25.11. · Plan ansehen ›“ under the card of the active month: „Dein Plan“ plans from
 * the next salary. One line down to the iPhone SE: the short date, nothing wraps.
 */
function NextSalaryLine({ ds, active }: { ds: Dataset; active: Period }) {
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const card = useMemo(() => monthCard(ds, active, plan, start), [ds, active, plan, start]);
  const button = useRef<HTMLButtonElement>(null);
  const when = salaryWhen(card.next.period, start, localToday(), true);
  return (
    <button
      ref={button}
      type="button"
      onClick={() => openPlan({ returnFocusTo: button.current })}
      className="focus-ring flex min-h-11 w-full items-center justify-between gap-2 whitespace-nowrap rounded-2xl px-2 text-left text-[13px] tracking-[-0.01em] text-ink-soft hover:bg-zinc-50/60 sm:px-4 sm:text-[14px] sm:tracking-normal"
      data-testid="next-salary"
    >
      <span className="min-w-0" data-testid="next-salary-text">
        {t('month.next', { gehalt: card.next.title, wann: when })}
      </span>
      <span className="flex shrink-0 items-center gap-0.5 font-semibold text-accent-ink">
        {t('month.next.plan')}
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );
}

const signed = (v: number) => (v < 0 ? `−${money(-v)}` : money(v));

/** „inkl. € 326,81 für Februar · Steuerberater, Öffis“ / „inkl. € 262,00 Baurechtszins“ (monthPlan.inclLine) */
function inclText(plan: MonthPlan): string | undefined {
  const line = inclLine(plan);
  if (!line || line.names.length === 0) return undefined;
  const zahlungen = line.names.join(', ');
  return line.month
    ? t('month.incl.save', { betrag: money(line.amount), monat: monthName(line.month), zahlungen })
    : t('month.incl.due', { betrag: money(line.amount), zahlungen });
}

/**
 * „Leg dein Gehalt zum Planen fest ›“ (gehalt-zum-planen): in the active month while „Gehalt zum Planen“ is not
 * set, until it is tapped once. Opens the settings at „Gehalt“.
 */
function PlanSalaryHint() {
  return (
    <button
      type="button"
      onClick={() => {
        void markPlanSalaryHintSeen(db);
        window.location.hash = '#einstellungen';
        // once the settings are shown (they may still load): the field in view and focused
        const until = Date.now() + 3000;
        const reach = () => {
          const field = document.querySelector<HTMLInputElement>('main > :not([data-tab-hidden]) [data-testid="plan-salary"]');
          if (field) {
            field.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
            field.focus({ preventScroll: true });
          } else if (Date.now() < until) window.setTimeout(reach, 50);
        };
        window.setTimeout(reach, 50);
      }}
      className="focus-ring -mx-2 mt-1 inline-flex min-h-11 items-center gap-0.5 self-start rounded-xl px-2 text-[14px] font-semibold text-accent-ink"
      data-testid="dein-monat-plan-salary-hint"
    >
      {t('month.planSalary.hint')}
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

/**
 * The salary of the card: a tap makes it editable (decimal keyboard, cents); Enter or a tap outside saves.
 * gehalt-zum-planen: empty and confirmed, or „Gehalt entfernen“ (only with an entry), deletes the entry of the
 * month – the planned salary counts again at once. € 0 stays an entry.
 */
function SalaryEdit({ period, salary, fallback }: { period: Period; salary: number; fallback: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const removing = useRef(false);
  useEffect(() => {
    if (!editing) return;
    removing.current = false;
    field.current?.focus();
    field.current?.select();
  }, [editing]);
  function remove() {
    setEditing(false);
    void saveMonthClose(db, period, { netSalary: undefined });
  }
  function commit() {
    if (!editing || removing.current) return;
    setEditing(false);
    if (text.trim() === '') {
      if (!fallback) remove();
      return;
    }
    const value = parseAmount(text);
    // the fallback (the last salary entered) is not this month's entry yet: saving it as it is stores it
    if (value === null || value < 0 || (!fallback && Math.round(value * 100) === Math.round(salary * 100))) return;
    void saveMonthClose(db, period, { netSalary: value });
  }
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => {
          setText(amountToInput(salary));
          setEditing(true);
        }}
        aria-label={`${t('month.salary.edit')}: ${money(salary)}`}
        className={`focus-ring num -mr-2 shrink-0 whitespace-nowrap rounded-xl px-2 py-1 text-[15px] font-semibold hover:bg-white/5 ${fallback ? 'text-ink-mute' : 'text-ink'}`}
        data-testid="dein-monat-salary-value"
        data-fallback={fallback || undefined}
      >
        {money(salary)}
      </button>
    );
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span className="flex items-center rounded-xl border border-edge px-2 py-0.5">
        <span className="mr-1 text-[15px] text-ink-soft">{currencySymbol()}</span>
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
            }
          }}
          onBlur={commit}
          enterKeyHint="done"
          aria-label={t('month.salary.edit')}
          size={Math.max(5, text.length + 1)}
          className="num w-auto max-w-[11ch] bg-transparent text-right text-[17px] font-semibold text-ink outline-none"
          data-testid="dein-monat-salary-input"
        />
      </span>
      {!fallback && (
        <button
          type="button"
          // before the field loses the focus: the blur must not save what is typed
          onPointerDown={() => (removing.current = true)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={remove}
          className="focus-ring -mr-2 min-h-11 rounded-xl px-2 text-[14px] font-semibold text-accent-ink"
          data-testid="dein-monat-salary-remove"
        >
          {t('month.salary.remove')}
        </button>
      )}
    </span>
  );
}

/** „So teilt sich dein Gehalt“ open or folded – per device (a meta entry that no backup carries). */
const SPLIT_KEY = 'monthSplitOpen';
function useSplitOpen(): [boolean, (open: boolean) => Promise<void>] {
  const stored = useLiveQuery(() => db.meta.get(SPLIT_KEY), []);
  return [stored?.value === true, async (open) => void (await db.meta.put({ key: SPLIT_KEY, value: open }))];
}

/** „3.11.“ */
const shortDate = (d: string | null) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.` : '');

/**
 * hero-donut: one line of the legend, in the ring's order – colour · name · share of the net · amount, and a line
 * as long as the share. A tap opens its items (name · amount · date) as before; the Überschuss and the gap have none.
 */
function Row({
  ds,
  seg,
  net,
  row,
  sub,
  note,
  testId,
  spielgeld,
  focused = false,
}: {
  ds: Dataset;
  seg: Segment;
  net: number;
  /** rücklage-quelle-und-ring: its segment was tapped – the row opens and scrolls into view */
  focused?: boolean;
  row?: CardRow;
  sub?: string;
  note?: string;
  testId: string;
  /** ④: „Spielgeld für {Monat}“ – a tap changes it for this month or from it on */
  spielgeld?: { period: Period; limit: number };
}) {
  const [open, setOpen] = useState(false);
  const listId = `${testId}-list`;
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!focused) return;
    if (row) setOpen(true);
    // after the fold has opened; „Bewegung reduzieren“: at once, without a smooth scroll
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const id = window.setTimeout(() => item.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }), reduce ? 0 : 240);
    return () => window.clearTimeout(id);
  }, [focused, row]);
  const amount = seg.cents / 100;
  const width = Math.min(100, Math.abs(seg.share));
  const head = (
    <>
      <span className="flex min-w-0 items-start gap-2.5">
        {seg.key === 'fehlbetrag' ? (
          <FehlbetragSwatch testId={`${testId}-swatch`} />
        ) : (
          <span className="mt-[7px] h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: segmentColor(seg.key) }} aria-hidden="true" data-testid={`${testId}-swatch`} />
        )}
        <span className="min-w-0">
          <span className="block text-[15px] leading-6 text-ink" data-testid={`${testId}-name`}>
            {segmentName(seg.key)}
          </span>
          {sub && (
            <span className="block text-[13px] leading-5 text-ink-mute" data-testid={`${testId}-sub`}>
              {sub}
            </span>
          )}
          {note && (
            <span className="num block text-[13px] leading-5 text-ink-mute" data-testid={`${testId}-note`}>
              {note}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-[13px] leading-6 text-ink-soft" data-testid={`${testId}-share`}>
          {pct1(Math.abs(seg.share))}
        </span>
        <span className={`whitespace-nowrap text-right text-[15px] font-semibold leading-6 text-ink`} data-testid={`${testId}-value`}>
          {signed(amount)}
        </span>
        {row && <ChevronDown className={`h-4 w-4 shrink-0 text-ink-mute transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />}
      </span>
    </>
  );
  // the line: as long as the share of the net
  const bar = (
    <span className="mb-1.5 block h-1 w-full overflow-hidden rounded-[1px]" style={{ backgroundColor: 'var(--donut-legend-track)' }} aria-hidden="true">
      <span className="block h-full rounded-[1px]" style={{ width: `${width}%`, backgroundColor: segmentColor(seg.key) }} data-testid={`${testId}-bar`} data-width={width.toFixed(1)} />
    </span>
  );
  return (
    <li ref={item} data-testid={testId} data-key={seg.key} data-net={net} data-focused={focused || undefined}>
      {row ? (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={listId}
          className="focus-ring -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start justify-between gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/5"
          data-testid={`${testId}-toggle`}
        >
          {head}
        </button>
      ) : (
        <div className="flex min-h-11 items-start justify-between gap-3 py-1.5">{head}</div>
      )}
      {bar}
      {row && open && (
        <ul id={listId} className="mb-1 ml-5 flex flex-col border-l border-edge pl-3" data-testid={listId}>
          {spielgeld && (
            <li>
              <button
                type="button"
                onClick={(e) => openAmount({ target: { kind: 'spielgeld', period: spielgeld.period }, returnFocusTo: e.currentTarget })}
                className={`${LINE_BUTTON} items-center font-semibold text-accent-ink`}
                data-testid={`${testId}-spielgeld`}
              >
                <span className="min-w-0">{t('month.list.spielgeld', { monat: monthName(spielgeld.period) })}</span>
                <span className="num shrink-0 whitespace-nowrap">{money(spielgeld.limit)}</span>
              </button>
            </li>
          )}
          {row.items.length === 0 ? (
            <li className="py-1 text-[13px] text-ink-mute">{t('month.list.empty')}</li>
          ) : (
            row.items.map((i) => <ItemLine key={i.key} item={i} testId={testId} target={amountTargetOf(i.key, ds.positions, ds.oneOffs)} />)
          )}
        </ul>
      )}
    </li>
  );
}

/** a line of ① – ④ that opens „Betrag für {Monat}“: the whole line, at least 44 px high */
const LINE_BUTTON =
  'focus-ring -mx-2 flex min-h-11 w-[calc(100%+1rem)] justify-between gap-3 rounded-lg px-2 py-1 text-left text-[13px] leading-5 hover:bg-white/5';

function ItemLine({ item, testId, target }: { item: CardItem; testId: string; target: AmountTarget | null }) {
  const name = item.balance === 'save' ? t('month.list.save') : item.balance === 'take' ? t('month.list.take') : item.balance === 'rest' ? t('month.list.rest') : item.name;
  const note = item.note === 'notFromNet' ? t('month.list.notFromNet') : item.note === 'other' ? t('month.list.other') : null;
  const body = item.plan ? (
    <>
      <span className="min-w-0">
        <span className="break-words" data-testid={`${testId}-item-name`}>{name}</span>
        <span className="text-ink-mute">, {t(item.plan.kind === 'due' ? 'month.list.due' : 'month.list.for', { monat: monthName(item.plan.period) })}</span>
        {item.plan.saved > 0 && (
          <span className="num text-ink-mute" data-testid={`${testId}-item-saved`}>
            {' '}
            {t('month.list.saved', { betrag: money(item.plan.saved) })}
          </span>
        )}
      </span>
      <span className="num shrink-0 whitespace-nowrap font-medium" data-testid={`${testId}-item-amount`}>
        {money(item.amount)}
      </span>
    </>
  ) : (
    <>
      <span className="min-w-0">
        <span className="break-words" data-testid={`${testId}-item-name`}>{name}</span>
        {(item.date || note) && <span className="text-ink-mute">, {[shortDate(item.date), note].filter(Boolean).join(', ')}</span>}
      </span>
      <span className="num shrink-0 whitespace-nowrap font-medium" data-testid={`${testId}-item-amount`}>
        {item.amount < 0 ? minus(-item.amount) : money(item.amount)}
      </span>
    </>
  );
  const tone = item.muted ? 'text-ink-mute' : 'text-ink-soft';
  const data = { 'data-testid': `${testId}-item`, 'data-kind': item.plan?.kind, 'data-period': item.plan?.period, 'data-muted': item.muted || undefined };
  // polster-feinschliff: a position or a one-off of the month → „Betrag für {Monat}“
  if (target)
    return (
      <li {...data}>
        <button
          type="button"
          onClick={(e) => openAmount({ target, returnFocusTo: e.currentTarget })}
          aria-label={`${name}: ${t('amount.edit', { monat: monthName(target.period) })}`}
          className={`${LINE_BUTTON} items-center ${tone}`}
          data-testid={`${testId}-item-edit`}
        >
          {body}
        </button>
      </li>
    );
  return (
    <li className={`flex items-baseline justify-between gap-3 py-1 text-[13px] leading-5 ${tone}`} {...data}>
      {body}
    </li>
  );
}

/**
 * The status of the month in ONE line (redesign-1-grundlook, C1): „{x} von {n} bezahlt“ (a tap scrolls to the
 * categories) or, when everything is paid, a check and „Alle {n} bezahlt“ – with „, Rücklage überwiesen“ (or „zur
 * Seite gelegt“) once the Rücklage of the month is confirmed. It counts what the ring's middle counts (bills +
 * Vermögensaufbau from the net salary).
 */
function BillsLine({ figures: rf, reserve }: { figures: RingFigures; period: Period; reserve: 'account' | 'aside' | null }) {
  const paid = rf.paidCount;
  const allPaid = rf.count > 0 && rf.paidCount >= rf.count;
  const tail = reserve === null ? '' : `, ${t(reserve === 'account' ? 'status.reserve.account' : 'status.reserve.aside')}`;
  return (
    <div className="mt-4 border-t border-edge pt-3" data-testid="dein-monat-bills" data-done={allPaid || undefined} data-reserve={reserve ?? undefined}>
      {allPaid ? (
        <p className="flex min-h-11 items-center gap-2.5 text-[15px] text-ink" data-testid="dein-monat-status">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-btn text-btn-on" aria-hidden="true">
            <CheckIcon size={12} strokeWidth={3} />
          </span>
          <span className="min-w-0" data-testid="dein-monat-status-text">
            {(rf.count === 1 ? t('status.done.one') : t('status.done', { n: rf.count })) + tail}
          </span>
        </p>
      ) : (
        <button
          type="button"
          onClick={() => document.querySelector('[data-testid="categories-label"]')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })}
          className="focus-ring -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 text-left text-[15px] text-ink hover:bg-white/5"
          data-testid="dein-monat-bills-open"
        >
          <span className="num" data-testid="dein-monat-status-text">
            {rf.count === 0 ? t('bills.none') : t('bills.count', { x: paid, n: rf.count })}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-mute" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * redesign-1-grundlook, C2: page 2 of the ring as a fold, closed by default (kept per device like „So teilt sich dein
 * Gehalt“): „Bezahlt € X / Noch offen € Y“; a later month with nothing paid: „Geplant € X / davon Vermögensaufbau € Y“.
 */
function AmountsFold({ amounts }: { amounts: RingAmounts }) {
  const [open, setOpen] = useAmountsOpen();
  const planned = amounts.kind === 'planned';
  // amounts in cents
  const rows: [string, number][] =
    amounts.kind === 'planned'
      ? [
          [t('amounts.planned'), amounts.total],
          [t('amounts.wealth'), amounts.wealth],
        ]
      : amounts.kind === 'open'
        ? [
            [t('amounts.paid'), amounts.paid],
            [t('amounts.open'), amounts.open],
          ]
        : amounts.kind === 'all'
          ? [[t('amounts.paid'), amounts.paid]]
          : [];
  return (
    <>
      <button
        type="button"
        onClick={() => void setOpen(!open)}
        aria-expanded={open}
        aria-controls="dein-monat-amounts"
        className="focus-ring -mx-2 flex min-h-11 items-center justify-between gap-2 rounded-xl px-2 text-left text-[14px] font-medium text-ink-soft hover:bg-white/5"
        data-testid="dein-monat-amounts-toggle"
      >
        {t(planned ? 'month.amounts.planned' : 'month.amounts')}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id="dein-monat-amounts" className="fold grid" data-open={open || undefined} data-testid="dein-monat-amounts" aria-hidden={!open} {...(!open ? { inert: '' } : {})}>
        <div className="min-h-0 overflow-hidden">
          <ul className="num flex flex-col">
            {rows.map(([name, value]) => (
              <li key={name} className="flex min-h-12 items-center justify-between gap-3 border-t border-edge text-[15px] first:border-t-0" data-testid="dein-monat-amounts-row">
                <span className="min-w-0 text-ink-soft">{name}</span>
                <span className="whitespace-nowrap text-ink">{money(value / 100)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

const AMOUNTS_KEY = 'heroAmountsOpen';
function useAmountsOpen(): [boolean, (open: boolean) => Promise<void>] {
  const stored = useLiveQuery(() => db.meta.get(AMOUNTS_KEY), []);
  return [stored?.value === true, async (open) => void (await db.meta.put({ key: AMOUNTS_KEY, value: open }))];
}
