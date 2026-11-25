import type { SimResult } from '../../shared/sim';

// Quake timing, kept free of three.js so the HUD can use it without pulling
// the 3D engine into the first bundle.

export type QuakeMode = 'wobble' | 'official';

export type QuakeAnim = {
  mode: QuakeMode;
  result: SimResult;
  /**
   * Clock time (s) the shaking started: null starts it on the next frame,
   * -Infinity shows the end state at once.
   */
  start: number | null;
};

/** How long the ground shakes (s). */
export const SHAKE: Record<QuakeMode, number> = { wobble: 2.6, official: 5.5 };
/** When the failed storey gives way, on an official test (s). */
export const COLLAPSE_AT = 2.6;
/** When the whole show is over (s). */
export const DURATION: Record<QuakeMode, number> = { wobble: 2.8, official: 7 };

/** 0..1: how hard the ground shakes `t` seconds in. */
export const envelope = (mode: QuakeMode, t: number): number => {
  const end = SHAKE[mode];
  if (t <= 0 || t >= end) return 0;
  const up = Math.min(1, t / 0.6);
  const down = Math.min(1, (end - t) / 1.4);
  return up * down;
};

/** When each quake actually began, in render-clock seconds. */
const started = new WeakMap<QuakeAnim, number>();

/**
 * The render-clock time `anim` started, fixing it on first sight: `start: null`
 * begins now, `-Infinity` is treated as already over.
 */
export const startOf = (anim: QuakeAnim, now: number): number => {
  const known = started.get(anim);
  if (known !== undefined) return known;
  const t0 =
    anim.start === null
      ? now
      : anim.start === -Infinity
        ? now - DURATION[anim.mode]
        : anim.start;
  started.set(anim, t0);
  return t0;
};
