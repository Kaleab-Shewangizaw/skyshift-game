import type { GameInput, GameResult } from './api.ts';
import { generateBoard } from './onespark/board.ts';
import { isTappable, simulate } from './onespark/sim.ts';

export type Scored =
  | { ok: true; score: number; result: GameResult }
  | { ok: false; reason: string };

/**
 * Recompute a result from the raw input. Used by the server for every
 * official attempt, and by the local play mode. Never trusts a client score.
 */
export const scoreInput = async (
  dateKey: string,
  input: GameInput
): Promise<Scored> => {
  if (input.game === 'onespark') {
    const board = generateBoard(dateKey);
    if (!isTappable(board, input.tap))
      return { ok: false, reason: 'Pick a piece to light.' };
    const r = simulate(board, input.tap);
    return {
      ok: true,
      score: r.percent,
      result: {
        game: 'onespark',
        tap: input.tap,
        percent: r.percent,
        triggered: r.triggered,
        total: r.total,
      },
    };
  }
  return { ok: false, reason: 'Tall Order is not playable yet.' };
};
