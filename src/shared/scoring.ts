import type { GameInput, GameResult } from './api.ts';

export type Scored =
  | { ok: true; score: number; result: GameResult }
  | { ok: false; reason: string };

/**
 * Recompute a result from the raw input. Used by the server for every
 * official attempt, and by the local play mode. Never trusts a client score.
 */
export const scoreInput = async (
  _dateKey: string,
  input: GameInput
): Promise<Scored> => ({
  ok: false,
  reason: `${input.game} is not playable yet.`,
});
