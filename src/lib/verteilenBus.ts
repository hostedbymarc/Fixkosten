// verteilen-sheet: „{Monat}-Überschuss“ opens from the chip at the bottom of the month card („Verteilen ›“,
// „✓ Verteilt ›“, „€ X aus dem Polster ›“); the one host (src/components/konto/VerteilenSheet.tsx) shows the sheet.
import type { Period } from './types';

export interface OpenVerteilen {
  /** the month whose Überschuss (or gap) the sheet shows */
  period: Period;
  /** focus goes back here when the sheet closes */
  returnFocusTo?: HTMLElement | null;
}

type Listener = (open: OpenVerteilen) => void;
const listeners = new Set<Listener>();

export function openVerteilen(open: OpenVerteilen): void {
  for (const l of listeners) l(open);
}

export function onOpenVerteilen(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
