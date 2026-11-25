import type { GameInput, Placement, SubmitRequest } from './api.ts';
import { isDateKey } from './day.ts';

// Everything a client sends is untrusted: check shape and ranges here before
// any game code sees it.

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const isFiniteNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

export const ONESPARK_CELLS = 49;
export const MAX_PLACEMENTS = 20;
/** Furthest a piece may be dropped from the centre, metres. */
export const MAX_DROP_X = 3;
export const DROP_STEP = 0.05;

/** Snap to the 5 cm drop grid; returns null if `x` isn't on it. */
export const onDropGrid = (x: number): number | null => {
  const steps = Math.round(x / DROP_STEP);
  const snapped = steps / 20;
  return Math.abs(snapped - x) < 1e-6 ? snapped : null;
};

const parsePlacement = (v: unknown): Placement | null => {
  if (!isRecord(v) || !isFiniteNum(v.x) || !isInt(v.rot, 0, 3)) return null;
  const x = onDropGrid(v.x);
  if (x === null || Math.abs(x) > MAX_DROP_X) return null;
  return { x, rot: v.rot };
};

export const parseGameInput = (v: unknown): GameInput | null => {
  if (!isRecord(v)) return null;
  if (v.game === 'onespark')
    return isInt(v.tap, 0, ONESPARK_CELLS - 1)
      ? { game: 'onespark', tap: v.tap }
      : null;
  if (v.game === 'tallorder') {
    if (!Array.isArray(v.placements) || v.placements.length > MAX_PLACEMENTS)
      return null;
    const placements: Placement[] = [];
    for (const p of v.placements) {
      const parsed = parsePlacement(p);
      if (!parsed) return null;
      placements.push(parsed);
    }
    if (!isFiniteNum(v.claimedHeight) || v.claimedHeight < 0) return null;
    return { game: 'tallorder', placements, claimedHeight: v.claimedHeight };
  }
  return null;
};

export const parseSubmitRequest = (v: unknown): SubmitRequest | null => {
  if (!isRecord(v) || !isDateKey(v.dateKey)) return null;
  const input = parseGameInput(v.input);
  return input ? { dateKey: v.dateKey, input } : null;
};
