import type { DueItem } from '../lib/calc';
import { formatDelta, formatEUR } from '../lib/format';
import { t } from '../lib/kontoTexts';
import { positionNote } from '../lib/positionNote';
import type { OneOff } from '../lib/types';
import { openAmount } from '../lib/amountBus';
import { monthName } from '../lib/period';
import { Pea, PeaOpen } from './Pea';

interface Props {
  item: DueItem;
  onToggle: () => void;
  onOpen: () => void;
  onToggleOneOff: (oneOff: OneOff) => void;
  onOpenOneOff: (oneOff: OneOff) => void;
}

function CheckCircle({ state, small }: { state: 'open' | 'paid' | 'skipped'; small?: boolean }) {
  const px = small ? 22 : 28;
  if (state === 'paid') {
    // gefüllte Soft-3D-Erbse mit geprägtem Häkchen; pops once (1 → 1.15 → 1) when it is ticked
    return <Pea size={px} state="checked" className="anim-check" pressable />;
  }
  if (state === 'skipped') {
    const size = small ? 'h-[22px] w-[22px]' : 'h-[28px] w-[28px]';
    return (
      <span className={`flex ${size} items-center justify-center rounded-full bg-zinc-200 text-ink-mute`}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return <PeaOpen size={px} className="transition-colors group-hover:border-solid group-hover:border-accent-ink" />;
}

export function PositionRow({ item, onToggle, onOpen, onToggleOneOff, onOpenOneOff }: Props) {
  const { position, payment, status } = item;
  const done = status !== 'open';
  const amount = status === 'paid' ? payment!.actualAmount : item.planned;
  const note = item.due ? positionNote(item) : null;

  return (
    <li data-testid="position-row" data-position={position.id} data-paid={status === 'paid'} data-status={status} data-unplanned={item.unplanned || undefined}>
      <div className="flex items-stretch">
        {item.due ? (
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={done}
            aria-label={
              status === 'paid'
                ? `${position.name}: Haken entfernen`
                : status === 'skipped'
                  ? `${position.name}: entfallen – zurücksetzen`
                  : `${position.name} als bezahlt markieren`
            }
            className="focus-ring group flex w-14 shrink-0 items-center justify-center rounded-xl"
            data-testid="toggle-paid"
          >
            <CheckCircle state={status} />
          </button>
        ) : (
          <span className="w-14 shrink-0" aria-hidden="true" />
        )}
        {item.due ? (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${position.name} – Details`}
            className="focus-ring flex min-h-[56px] min-w-0 flex-1 items-start gap-3 rounded-xl py-3 pr-1 text-left hover:bg-zinc-50/60"
          >
            <span className="min-w-0 flex-1">
              {/* title: at most 2 lines, then an ellipsis; German hyphenation */}
              <span
                lang="de"
                className={`line-clamp-2 hyphens-auto break-words text-[16px] font-medium leading-6 transition-colors ${done || item.unplanned ? 'text-ink-mute' : 'text-ink'}`}
                data-testid="position-title"
              >
                {position.name}
              </span>
              {/* aufraeumen-3, Board 19: at most ONE line under the name, its parts joined with „, “ */}
              {note && (
                <span
                  className="num mt-1 block text-[13px] leading-5 text-ink-mute"
                  data-testid="position-note"
                  data-not-from-net={!item.fromNet || undefined}
                  data-unplanned={item.unplanned || undefined}
                  data-paid-from-off={item.paidFromOff}
                >
                  {note}
                </span>
              )}
            </span>
          </button>
        ) : null}
        {item.due && (
          // polster-feinschliff: the amount on the title line (aufraeumen-3: no delta chip) – a tap opens „Betrag für {Monat}“
          <button
            type="button"
            onClick={(e) => openAmount({ target: { kind: 'position', positionId: position.id, period: item.period }, returnFocusTo: e.currentTarget })}
            aria-label={`${position.name}: ${t('amount.edit', { monat: monthName(item.period) })}`}
            className="focus-ring flex min-h-[56px] shrink-0 flex-col items-end gap-1 rounded-xl py-3 pl-2 pr-4 hover:bg-zinc-50/60"
            data-testid="position-amount-edit"
          >
            <span
              className={`num whitespace-nowrap text-[16px] font-semibold leading-6 ${done || item.unplanned ? 'text-ink-soft' : 'text-ink'} ${status === 'skipped' ? 'line-through' : ''}`}
              data-testid="position-amount"
            >
              {formatEUR(amount)}
            </span>
          </button>
        )}
        {!item.due && (
          <div className="flex min-h-[48px] min-w-0 flex-1 items-center pr-4">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium text-ink-mute">{position.name}</span>
              <span className="block text-[13px] text-ink-faint">diesen Monat nicht fällig</span>
            </span>
          </div>
        )}
      </div>

      {item.oneOffs.map((o) => (
        <div key={o.id} className="flex items-stretch pb-1 pl-6" data-testid="oneoff-row" data-paid={!!o.paidAt}>
          <button
            type="button"
            onClick={() => onToggleOneOff(o)}
            aria-pressed={!!o.paidAt}
            aria-label={o.paidAt ? `${o.label}: Haken entfernen` : `${o.label} als bezahlt markieren`}
            className="focus-ring group flex w-11 shrink-0 items-center justify-center rounded-xl"
          >
            <CheckCircle state={o.paidAt ? 'paid' : 'open'} small />
          </button>
          <button
            type="button"
            onClick={() => onOpenOneOff(o)}
            aria-label={`${o.label} – bearbeiten`}
            className="focus-ring flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-xl py-1.5 pr-4 text-left hover:bg-zinc-50/60"
          >
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-[14px] font-medium ${o.paidAt ? 'text-ink-mute' : 'text-ink-soft'}`}>{o.label}</span>
              <span className="text-[12px] text-ink-mute">{o.amount < 0 ? 'Gutschrift' : 'Nachzahlung'}, einmalig</span>
            </span>
            <span className={`num shrink-0 text-[14px] font-semibold ${o.amount < 0 ? 'text-paid-ink' : 'text-ink-soft'}`}>
              {formatDelta(o.amount)}
            </span>
          </button>
        </div>
      ))}
    </li>
  );
}
