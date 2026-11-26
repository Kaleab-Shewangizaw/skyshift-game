import type { GameInput, SubmitRequest } from './api.ts';
import { isDateKey } from './day.ts';
import { SIM } from './highwater/tuning.ts';

// Everything a client sends is untrusted: check shape and ranges here before
// any game code sees it.

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Longest run we accept, ms (well beyond any real official run). */
const MAX_RUN_MS = 30 * 60 * 1000;

export const parseGameInput = (v: unknown): GameInput | null => {
  if (!isRecord(v) || v.game !== 'highwater' || !Array.isArray(v.dropTimes))
    return null;
  if (v.dropTimes.length > SIM.officialPieces) return null;
  const dropTimes: number[] = [];
  let prev = -1;
  for (const t of v.dropTimes) {
    // Integer ms, strictly increasing.
    if (!isInt(t, 0, MAX_RUN_MS) || t <= prev) return null;
    dropTimes.push(t);
    prev = t;
  }
  return { game: 'highwater', dropTimes };
};

export const parseSubmitRequest = (v: unknown): SubmitRequest | null => {
  if (!isRecord(v) || !isDateKey(v.dateKey)) return null;
  const input = parseGameInput(v.input);
  return input ? { dateKey: v.dateKey, input } : null;
};
