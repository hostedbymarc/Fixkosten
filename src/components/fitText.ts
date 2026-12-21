// Width of an amount in the display numerals (Outfit 300, tabular digits, letter-spacing −0.02em;
// redesign-1-grundlook, measured from @fontsource/outfit), in em. A large number gets
// `font-size: min(<its clamp>, 100cqi / <this>)` (index.css .fit): long amounts shrink to the
// width of their tile instead of being cut off or ending in an ellipsis. Presentation only.

import { EURO_SIGN, MINUS } from '../lib/format';

const WIDE = 0.73; // tabular digits 590, euro sign 730, minus 537 (of 1000): the widest
const WIDE_CHAR = new RegExp(`[0-9${EURO_SIGN}${MINUS}-]`);
const NARROW = 0.29; // . , and spaces (289 / 1000)
const TRACKING = 0.02;

/** Estimated width of `text` in em, with 4 % headroom. */
export function fitEm(text: string): number {
  let em = 0;
  for (const ch of text) {
    if (WIDE_CHAR.test(ch)) em += WIDE;
    else if (/[.,\s   ]/.test(ch)) em += NARROW;
    else if (ch === '%') em += 0.67;
    else em += 0.66;
    em -= TRACKING;
  }
  return Math.max(1, em * 1.04);
}

/** Inline style for a `.fit` number: its width in em as `--fit-em`. */
export const fitStyle = (text: string) => ({ '--fit-em': fitEm(text).toFixed(3) }) as React.CSSProperties;
