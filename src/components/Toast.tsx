import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { entersAnimated, SHEET_OPEN } from './BottomSheet';

interface ToastOptions {
  message: string;
  /** optional, before the message (e.g. the pea of a milestone) */
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastState extends ToastOptions {
  id: number;
}

/** a sheet opening this soon after the toast belongs to the same tap: the toast stays */
const SAME_TAP_MS = 300;
/** a swipe further than this closes the toast; up to TAP_PX it counts as a tap (closes too) */
const SWIPE_PX = 40;
const TAP_PX = 8;

const ToastContext = createContext<(t: ToastOptions) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number>();
  const counter = useRef(0);

  const show = useCallback((t: ToastOptions) => {
    counter.current += 1;
    setToast({ ...t, id: counter.current });
  }, []);

  // a sheet opens: the toast of the screen behind would cover its controls. A timer, not the clock:
  // a toast shown SAME_TAP_MS before belongs to the screen behind, one shown with the sheet stays
  const behind = useRef(false);
  useEffect(() => {
    behind.current = false;
    if (!toast) return;
    const id = window.setTimeout(() => (behind.current = true), SAME_TAP_MS);
    return () => window.clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const onSheet = () => {
      if (behind.current) setToast(null);
    };
    window.addEventListener(SHEET_OPEN, onSheet);
    return () => window.removeEventListener(SHEET_OPEN, onSheet);
  }, []);

  useEffect(() => {
    if (!toast) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), toast.durationMs ?? 5000);
    return () => window.clearTimeout(timer.current);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* portal: stays usable while a sheet makes #root inert */}
      {createPortal(
      <div
        className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4 lg:pl-[240px]"
        style={{ bottom: 'calc(var(--tabbar-space) + 12px)' }}
        aria-live="polite"
        role="status"
      >
        {toast && <ToastBox key={toast.id} toast={toast} onDone={() => setToast(null)} />}
      </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

function ToastBox({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  // glass without blur while it slides in; the blur comes when it rests
  const [moving, setMoving] = useState(entersAnimated);
  // a tap closes it; a swipe (any direction) drags it along and closes it past SWIPE_PX
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const onAction = (e: PointerEvent) => (e.target as HTMLElement).closest('button') !== null;
  return (
    <div
      className="glass-strong anim-toast pointer-events-auto flex min-h-[48px] w-full max-w-sm touch-none select-none items-center gap-3 rounded-2xl py-2 pl-4 pr-2 text-[15px] text-ink"
      data-animating={moving ? '' : undefined}
      data-testid="toast"
      onAnimationEnd={() => setMoving(false)}
      style={drag.x || drag.y ? { transform: `translate(${drag.x}px, ${drag.y}px)`, opacity: Math.max(0.2, 1 - Math.hypot(drag.x, drag.y) / 120) } : undefined}
      onPointerDown={(e) => {
        if (onAction(e)) return;
        start.current = { x: e.clientX, y: e.clientY };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // a pointer the browser does not track (synthetic): the moves still reach the toast
        }
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        setDrag({ x: e.clientX - start.current.x, y: Math.max(0, e.clientY - start.current.y) });
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const moved = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y);
        start.current = null;
        setDrag({ x: 0, y: 0 });
        // a plain tap or a swipe past the threshold closes it; a swipe given up halfway snaps back
        if (moved <= TAP_PX || moved >= SWIPE_PX) onDone();
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag({ x: 0, y: 0 });
      }}
    >
      {toast.icon && (
        <span className="shrink-0" aria-hidden="true">
          {toast.icon}
        </span>
      )}
      <span className="flex-1">{toast.message}</span>
      {toast.actionLabel && (
        <button
          type="button"
          className="focus-ring min-h-[44px] rounded-xl px-3 font-semibold text-accent-ink hover:bg-accent-soft"
          onClick={() => {
            toast.onAction?.();
            onDone();
          }}
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
}
