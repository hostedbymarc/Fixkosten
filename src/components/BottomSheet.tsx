import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

/**
 * Locks page scroll while a sheet is open. iOS Safari ignores overflow:hidden
 * on body for touch scrolling, so the body is pinned with position:fixed and
 * the scroll offset restored on close.
 */
function useScrollLock() {
  useEffect(() => {
    const { body, documentElement } = document;
    const scrollY = window.scrollY;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: documentElement.style.overflow,
    };
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';
    documentElement.style.overflow = 'hidden';
    // glass behind the scrim needs no live blur (see index.css); counted for nested sheets
    body.dataset.sheets = String(Number(body.dataset.sheets ?? 0) + 1);
    return () => {
      const open = Number(body.dataset.sheets ?? 1) - 1;
      if (open > 0) body.dataset.sheets = String(open);
      else delete body.dataset.sheets;
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.width = prev.width;
      documentElement.style.overflow = prev.overflow;
      window.scrollTo(0, scrollY);
    };
  }, []);
}

/**
 * Measures how much of the layout viewport is covered by the on-screen
 * keyboard (visualViewport shrinks, layout viewport does not on iOS).
 */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      setInset(covered > 1 ? Math.round(covered) : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

const FOCUSABLE = 'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])';

/** Open sheets, the newest last: only the top one reacts to Esc and Tab; the app stays inert until the last closes. */
const openSheets: object[] = [];

interface Props {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** element to focus after closing (Safari does not focus buttons on tap) */
  returnFocusTo?: HTMLElement | null;
  /** redesign-2-grafiken: one glass surface without cards, title 24/500, a round close button */
  flat?: boolean;
}

/** False when the entry animation is switched off (reduced motion): then no animationend comes. */
export function entersAnimated(): boolean {
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** fired when a sheet opens; a toast shown before closes, so it never covers the sheet's controls */
export const SHEET_OPEN = 'erbse:sheet-open';

export function BottomSheet({ title, subtitle, onClose, children, returnFocusTo, flat = false }: Props) {
  useScrollLock();
  const keyboard = useKeyboardInset();
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [moving, setMoving] = useState(entersAnimated);

  const returnFocus = useRef(returnFocusTo);
  const self = useRef({});
  // a sheet on top of another: opaque, so the one below does not show through
  const [nested] = useState(() => openSheets.length > 0);
  useEffect(() => {
    const me = self.current;
    openSheets.push(me);
    // a toast from the screen behind would lie over the sheet's controls: it closes (Toast.tsx)
    window.dispatchEvent(new Event(SHEET_OPEN));
    const previouslyFocused = returnFocus.current ?? (document.activeElement as HTMLElement | null);
    // the app behind the sheet is unreachable for focus and screen readers
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    root?.setAttribute('aria-hidden', 'true');
    panel.current?.focus();
    return () => {
      openSheets.splice(openSheets.indexOf(me), 1);
      if (openSheets.length === 0) {
        root?.removeAttribute('inert');
        root?.removeAttribute('aria-hidden');
      }
      previouslyFocused?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a sheet on top of this one handles the key
      if (openSheets[openSheets.length - 1] !== self.current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      // keep focus inside the sheet
      const nodes = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (n) => !n.hasAttribute('disabled'),
      );
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div className="anim-fade absolute inset-0 bg-scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="absolute inset-x-0 flex justify-center lg:inset-0 lg:items-center lg:p-6"
        style={{ bottom: keyboard }}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="glass-strong anim-sheet relative flex w-full max-w-lg flex-col overflow-hidden !rounded-b-none !rounded-t-[22px] [--glass-shadow:var(--shadow-sheet)] outline-none lg:!rounded-[22px]"
          // the sheet slides in via transform: no blur while it moves (see .glass[data-animating])
          data-animating={moving ? '' : undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && setMoving(false)}
          style={{ maxHeight: `calc(100dvh - ${keyboard}px - var(--safe-top) - 24px)` }}
          data-testid="bottom-sheet"
          data-nested={nested ? '' : undefined}
          data-flat={flat ? '' : undefined}
        >
          <div className="relative flex justify-center pt-2 lg:hidden" aria-hidden="true">
            <div className="h-1 w-9 rounded-full bg-zinc-200" />
          </div>
          <div className={`relative flex gap-3 px-5 pb-2 pt-3 ${flat ? 'items-center' : 'items-start'}`}>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className={`truncate text-ink ${flat ? 't-sheet-title' : 'text-[19px] font-semibold'}`}>
                {title}
              </h2>
              {subtitle && <div className="mt-0.5 text-[14px] text-ink-mute">{subtitle}</div>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className={
                flat
                  ? 'sheet-x focus-ring press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink'
                  : 'focus-ring -mr-2 -mt-1 flex h-11 w-11 items-center justify-center rounded-full text-ink-mute hover:bg-zinc-100'
              }
              data-testid={flat ? 'sheet-close' : undefined}
            >
              <CloseIcon />
            </button>
          </div>
          <div
            className="overflow-y-auto overscroll-contain px-5 pt-2"
            style={{ paddingBottom: keyboard > 0 ? 16 : 'calc(var(--safe-bottom) + 20px)' }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
