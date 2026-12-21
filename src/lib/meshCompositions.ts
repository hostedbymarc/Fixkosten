// The Aurora-Mesh compositions and their falloff, without anything of the browser or React: used by
// src/lib/aurora.ts (the painted layers) and by the build (src/lib/bootSplash.ts: the static start
// screen in index.html draws the same fields as CSS before any script runs).
import type { Route } from './routes';

export type Hue = 'sky' | 'peach' | 'lilac' | 'mint' | 'lime';
/** One colour field: centre (share of the viewport), radius in vmax, alpha factor (× --mesh-a-{hue}). */
export interface Field {
  hue: Hue;
  x: number;
  y: number;
  r: number;
  a: number;
}
export interface Composition {
  fields: Field[];
  /** drift target in vmax (the layer moves there over 20 s) */
  drift: [number, number];
}

/**
 * redesign-1-grundlook (Variante C, Boards 28/29): ONE soft multi-colour shimmer behind every screen – blue top left,
 * peach top right, lilac right, mint bottom left, lime bottom. Places and sizes from Board 28 (390 × 844: the
 * ellipses' 70 % stop, a little wider for the bell falloff); colour and alpha per field are tokens (--mesh-{hue},
 * --mesh-a-{hue}), light and dark differ. No strong green any more.
 */
const SHIMMER: Field[] = [
  { hue: 'lime', x: 0.7, y: 1.0, r: 27, a: 1 },
  { hue: 'mint', x: 0.0, y: 0.88, r: 41, a: 1 },
  { hue: 'lilac', x: 0.92, y: 0.62, r: 33, a: 1 },
  { hue: 'peach', x: 1.0, y: 0.18, r: 37, a: 1 },
  { hue: 'sky', x: 0.08, y: 0.04, r: 33, a: 1 },
];

/** The screens' compositions (bottom field first): the same shimmer everywhere, only the gentle drift differs. */
export const COMPOSITIONS: Record<Route, Composition> = {
  monat: { fields: SHIMMER, drift: [4, 2.5] },
  positionen: { fields: SHIMMER, drift: [-3.5, 3] },
  analyse: { fields: SHIMMER, drift: [5, -2.5] },
  einstellungen: { fields: SHIMMER, drift: [-3, -2] },
};

/** Bell-shaped falloff, the same curve as the Nebel: share of the alpha at distance t (1 = rim). */
export const FADE: [number, number][] = [
  [0, 1],
  [0.15, 0.9],
  [0.3, 0.66],
  [0.45, 0.39],
  [0.6, 0.19],
  [0.75, 0.075],
  [0.9, 0.024],
  [1, 0],
];
export function bell(t: number): number {
  if (t >= 1) return 0;
  for (let i = 1; i < FADE.length; i++) {
    const [t1, s1] = FADE[i]!;
    if (t <= t1) {
      const [t0, s0] = FADE[i - 1]!;
      return s0 + ((s1 - s0) * (t - t0)) / (t1 - t0);
    }
  }
  return 0;
}

/** Under the status bar the mesh fades to the base colour (iOS samples the body colour for the bar). */
export const TOP_FADE = 220;
