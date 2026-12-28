// verteilen-sheet (Design-Canvas „Erbse – Polster-Ziel Mockups“, Screen 17 Q–T): „{Monat}-Überschuss“, its own sheet
// from the chip of the month card. Three rows – Rücklage, Polster, Investiert – each with a tick; nothing is ticked
// when it opens and only what is ticked is booked (bookSurplus, one transaction). „Rückgängig“ per row, in a past month
// too (rueckgaengig-vormonat) – but a Rücklage booked stays fixed there. A gap and a later month: the Polster block as before (CushionSplit). Every number in cents.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { db } from '../../db/db';
import { bookSurplus, setInvested, undoCushion, undoReserve } from '../../db/kontoActions';
import { useKonto } from '../../db/useKonto';
import { amountToInput, currencySymbol, formatEUR, parseAmount } from '../../lib/format';
import { t } from '../../lib/kontoTexts';
import { monthCard } from '../../lib/monthCard';
import type { MonthPlan } from '../../lib/monthPlan';
import { monthName } from '../../lib/period';
import { cushionOf, toCents } from '../../lib/polster';
import { closePopover } from '../../lib/popoverBus';
import { reserveSummary } from '../../lib/reserveSummary';
import type { Dataset, Period } from '../../lib/types';
import { useMonthStart } from '../../lib/useToday';
import { bookedOf, monthGap, sheetChanged, sheetDraft, sheetMissing, sheetShares, type SheetRow, type SheetRowKey } from '../../lib/verteilen';
import { onOpenVerteilen, type OpenVerteilen } from '../../lib/verteilenBus';
import { BottomSheet } from '../BottomSheet';
import { Confetti } from '../Confetti';
import { CheckIcon, PencilIcon } from '../Icons';
import { AmountInput } from '../form';
import { useMonthPlan } from './DeinMonatCard';
import { splitBar } from '../../lib/grafiken';
import { ACTION, BUTTON, CushionSplit, SurplusDiff, useCushionWrite } from './Polster';

const fixed = (cents: number) => formatEUR(cents / 100, { fixed: true });

/** redesign-2-grafiken (Board 28): Rücklage and Polster green, Investiert in the colour of Vermögensaufbau */
const SPLIT_COLOR: Record<SheetRowKey, string> = { reserve: '--hero-progress', cushion: '--hero-progress', invested: '--donut-vermoegen' };

/** The one place „{Monat}-Überschuss“ lives: opened via openVerteilen() (the chip of the month card). */
export function VerteilenHost({ ds, active }: { ds: Dataset; active: Period }) {
  const [open, setOpen] = useState<OpenVerteilen | null>(null);
  useEffect(
    () =>
      onOpenVerteilen((o) => {
        closePopover();
        setOpen(o);
      }),
    [],
  );
  if (!open) return null;
  return <VerteilenSheet ds={ds} active={active} period={open.period} returnFocusTo={open.returnFocusTo} onClose={() => setOpen(null)} />;
}

export function VerteilenSheet({ ds, active, period, returnFocusTo, onClose }: { ds: Dataset; active: Period; period: Period; returnFocusTo?: HTMLElement | null; onClose: () => void }) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const plan = useMonthPlan(ds, active);
  const left = useMemo(() => monthCard(ds, period, plan, start).left, [ds, period, plan, start]);
  const confirmed = settings.cushionConfirmed[period];
  const booked = bookedOf(settings, period);
  const rows = period <= active && (confirmed === undefined || confirmed > 0) && left !== null && toCents(left) + booked.reserve > 0;
  return (
    <BottomSheet flat title={t('cushion.surplus.title', { monat: monthName(period) })} onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="flex flex-col gap-4 pb-2" data-testid="verteilen-sheet" data-period={period}>
        {rows ? <Rows ds={ds} period={period} active={active} plan={plan} left={left!} /> : left !== null && <CushionSplit ds={ds} period={period} active={active} left={left} />}
      </div>
    </BottomSheet>
  );
}

/** Screen 17: the Überschuss, the bar in three colours, the rows with their ticks and „{n} buchen“. */
function Rows({ ds, period, active, plan, left }: { ds: Dataset; period: Period; active: Period; plan: MonthPlan; left: number }) {
  const { settings } = useKonto();
  const start = useMonthStart();
  const guard = useCushionWrite();
  const c = useMemo(() => cushionOf(settings), [settings]);
  const sum = useMemo(() => reserveSummary({ ds, plan, settings, start }), [ds, plan, settings, start]);
  const cents = toCents(left);
  const [checked, setChecked] = useState<Partial<Record<SheetRowKey, boolean>>>({});
  const [typed, setTyped] = useState<{ reserve?: string; cushion?: string }>({});
  const [party, setParty] = useState<{ run: number; goal: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const booked = bookedOf(settings, period);
  const parse = (text: string | undefined) => {
    if (text === undefined) return undefined;
    const v = parseAmount(text);
    return v === null || v < 0 ? 0 : toCents(v);
  };
  const missing = sheetMissing(settings, sum, period, active, cents, monthGap(ds, plan, start));
  const input = { left: cents, missing, c, booked, checked, typed: { reserve: parse(typed.reserve), cushion: parse(typed.cushion) } };
  const d = sheetDraft(input);
  if (!d) return null;
  const [a, b, f] = sheetShares(d, checked);
  const parts = splitBar(d, checked).filter((p) => p.cents > 0);
  const changed = sheetChanged(input);
  // rueckgaengig-vormonat: Polster and Investiert in every month with rows; the Rücklage only in the active one
  const canUndoReserve = period === active;
  const tick = (key: SheetRowKey, on: boolean) => setChecked((x) => ({ ...x, [key]: on }));
  const book = async () => {
    if (d.count === 0 || busy) return;
    const take = (r: SheetRow | null) => (r && !r.booked && checked[r.key] ? r.amount : 0);
    setBusy(true);
    const r = await guard(bookSurplus(db, period, { reserve: take(d.reserve), cushion: take(d.cushion), invested: take(d.invested) }, cents));
    setBusy(false);
    if (!r) return;
    setChecked({});
    setTyped({});
    if (r.stages.length) setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: r.stages.includes(100) }));
  };
  const undo = (key: SheetRowKey) => {
    setParty(null);
    if (key === 'reserve') void undoReserve(db, period);
    else if (key === 'cushion') void guard(undoCushion(db, period));
    else void setInvested(db, period, null);
  };
  const pending = [d.reserve, d.cushion, d.invested].some((r) => r && !r.booked);
  return (
    <section className="confetti-host flex flex-col gap-3" data-testid="verteilen" data-surplus={d.surplus} data-confetti={party ? '' : undefined} aria-label={t('cushion.surplus.title', { monat: monthName(period) })}>
      {party && <Confetti key={`cushion-${party.run}`} seed={`cushion-${period}-${party.run}`} falling />}
      <span className="num t-balance text-ink" data-testid="verteilen-surplus">
        {fixed(d.surplus)}
      </span>
      <p className="-mt-2 text-[14px] leading-snug text-ink-soft" data-testid="verteilen-hint">
        {t('verteilen.hint')}
      </p>
      {/* redesign-2-grafiken: three parts as long as their rows, live; ticked or booked in full colour, the rest pale */}
      <div className="mt-1 flex h-3 w-full gap-[3px]" aria-hidden="true" data-testid="verteilen-bar" data-shares={[a, b, f].map((x) => x.toFixed(1)).join(' ')}>
        {parts.map((p) => (
          <span
            key={p.key}
            className="h-full rounded-md"
            style={{ flex: `${Math.max(p.cents, 0)} 1 0`, background: `rgb(var(${SPLIT_COLOR[p.key]}))`, opacity: p.strong ? 1 : 0.3 }}
            data-testid="verteilen-bar-part"
            data-key={p.key}
            data-cents={p.cents}
            data-strong={p.strong || undefined}
          />
        ))}
      </div>
      <ul className="flex flex-col">
        {d.reserve && (
          <Row
            row={d.reserve}
            label={t('verteilen.reserve')}
            dot={SPLIT_COLOR.reserve}
            checked={!!checked.reserve}
            onTick={(on) => tick('reserve', on)}
            text={typed.reserve}
            onText={(v) => {
              setTyped((x) => ({ ...x, reserve: v }));
              tick('reserve', true);
            }}
            onBlur={() => typed.reserve !== undefined && setTyped((x) => ({ ...x, reserve: amountToInput(d.reserve!.amount / 100) }))}
            fieldLabel={t('pull.field')}
            canUndo={canUndoReserve}
            onUndo={() => undo('reserve')}
            changed={changed.reserve}
            onReset={() => setTyped((x) => ({ ...x, reserve: undefined }))}
          />
        )}
        {d.cushion && (
          <Row
            row={d.cushion}
            label={t('verteilen.cushion')}
            dot={SPLIT_COLOR.cushion}
            checked={!!checked.cushion}
            onTick={(on) => tick('cushion', on)}
            text={typed.cushion}
            onText={(v) => {
              setTyped((x) => ({ ...x, cushion: v }));
              tick('cushion', true);
            }}
            onBlur={() => typed.cushion !== undefined && setTyped((x) => ({ ...x, cushion: amountToInput(d.cushion!.amount / 100) }))}
            fieldLabel={t('cushion.split.amount')}
            changed={changed.cushion}
            onReset={() => setTyped((x) => ({ ...x, cushion: undefined }))}
            canUndo
            onUndo={() => undo('cushion')}
            extra={
              d.cushion.booked ? (
                <SurplusDiff
                  period={period}
                  surplus={cents}
                  remembered={c.surplus?.[period]}
                  onStages={(s) => s.length && setParty((p) => ({ run: (p?.run ?? 0) + 1, goal: s.includes(100) }))}
                />
              ) : null
            }
          />
        )}
        <Row row={d.invested} label={t('verteilen.invested')} note={t('verteilen.rest')} dot={SPLIT_COLOR.invested} checked={!!checked.invested} onTick={(on) => tick('invested', on)} canUndo onUndo={() => undo('invested')} />
      </ul>
      {party?.goal && (
        <p className="text-[15px] font-semibold text-ink" data-testid="cushion-split-reached">
          {t('cushion.reached')}
        </p>
      )}
      {pending && (
        <button type="button" className={`${ACTION} w-full`} onClick={() => void book()} disabled={d.count === 0 || busy} data-testid="verteilen-confirm" data-count={d.count}>
          {d.count === 0 ? t('verteilen.none') : t('verteilen.book', { n: d.count })}
        </button>
      )}
    </section>
  );
}

/** One row: the tick (≥ 44 px), the colour dot, the name, the amount (a field for Rücklage and Polster); booked: „✓ Gebucht“ · „Rückgängig“. */
function Row({
  row,
  label,
  dot,
  note,
  checked,
  onTick,
  text,
  onText,
  onBlur,
  fieldLabel,
  changed = false,
  onReset,
  canUndo,
  onUndo,
  extra,
}: {
  row: SheetRow;
  label: string;
  dot: string;
  /** muted after the name („der Rest“) */
  note?: string;
  checked: boolean;
  onTick: (on: boolean) => void;
  text?: string;
  onText?: (v: string) => void;
  onBlur?: () => void;
  fieldLabel?: string;
  changed?: boolean;
  onReset?: () => void;
  canUndo: boolean;
  onUndo: () => void;
  extra?: ReactNode;
}) {
  const on = row.booked || checked;
  const tone = on ? 'text-ink' : 'text-ink-soft';
  const field = useRef<HTMLInputElement>(null);
  const editable = !row.booked && !!onText;
  return (
    <li
      className="flex flex-col border-t border-line py-1"
      data-testid={`verteilen-${row.key}`}
      data-cents={row.amount}
      data-checked={on ? '' : undefined}
      data-booked={row.booked ? '' : undefined}
      data-changed={changed ? '' : undefined}
      // a tap anywhere in the row (not on the tick or a button) puts the cursor in the field
      onClick={(e) => {
        if (!editable || (e.target as HTMLElement).closest('button, input')) return;
        field.current?.focus();
      }}
    >
      <div className={`num flex min-h-11 items-center gap-2 text-[15px] ${tone}`}>
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          aria-label={label}
          disabled={row.booked}
          onClick={() => onTick(!checked)}
          className="focus-ring -ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:cursor-default"
          data-testid={`verteilen-${row.key}-tick`}
        >
          <span aria-hidden="true" className={`flex h-[26px] w-[26px] items-center justify-center rounded-lg border-[1.5px] ${on ? 'border-transparent bg-btn text-btn-on' : 'border-check-open'}`}>
            {on && <CheckIcon size={14} strokeWidth={3} />}
          </span>
        </button>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: `rgb(var(${dot}))` }} data-testid={`verteilen-${row.key}-swatch`} />
          <span>{label}</span>
          {note && (
            <span className="text-[13px] text-ink-soft" data-testid={`verteilen-${row.key}-note`}>
              {note}
            </span>
          )}
        </span>
        {row.booked || !onText ? (
          <span className="shrink-0 pr-3 text-[16px]" data-testid={`verteilen-${row.key}-amount`}>
            {fixed(row.amount)}
          </span>
        ) : (
          <span className="flex h-11 w-36 shrink-0 cursor-text items-center rounded-xl amt-field px-3 focus-within:ring-2 focus-within:ring-focus/25">
            <PencilIcon size={14} aria-hidden="true" className="mr-1.5 shrink-0 text-ink-mute" data-testid={`verteilen-${row.key}-pencil`} />
            <span className="mr-1 text-[15px] text-ink-mute">{currencySymbol()}</span>
            <AmountInput
              ref={field}
              value={text ?? amountToInput(row.amount / 100)}
              onChange={onText}
              onBlur={onBlur}
              aria-label={fieldLabel}
              className={`num h-full w-full min-w-0 bg-transparent text-right text-[16px] outline-none ${tone}`}
              data-testid={`verteilen-${row.key}-input`}
            />
          </span>
        )}
      </div>
      {changed && onReset && (
        <div className="-mt-1 flex items-center justify-end text-[13px] text-ink-soft" data-testid={`verteilen-${row.key}-changed`}>
          <span className="whitespace-pre">{`${t('verteilen.changed')}, `}</span>
          <button type="button" className="focus-ring -my-2 min-h-11 rounded-lg px-1 font-semibold text-accent-ink" onClick={onReset} aria-label={t('verteilen.reset.label')} data-testid={`verteilen-${row.key}-reset`}>
            {t('verteilen.reset')}
          </button>
        </div>
      )}
      {row.booked && (
        <div className="flex min-h-11 items-center justify-between gap-2 pl-9">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-paid-ink" data-testid={`verteilen-${row.key}-booked`}>
            <CheckIcon size={14} strokeWidth={2.6} aria-hidden="true" />
            {t('verteilen.booked')}
          </span>
          {canUndo && (
            <button type="button" className={`${BUTTON} -mr-3 text-accent-ink`} onClick={onUndo} data-testid={`verteilen-${row.key}-undo`}>
              {t('cushion.undo')}
            </button>
          )}
        </div>
      )}
      {extra}
    </li>
  );
}
