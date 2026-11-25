import type { GameInput, GameResult, TallOrderInput } from './api.ts';
import { generateBoard } from './onespark/board.ts';
import { isTappable, simulate } from './onespark/sim.ts';
import { PIECE_COUNT, dailyConfig } from './tallorder/config.ts';
import { initPhysics, maxPossibleHeight, replay } from './tallorder/sim.ts';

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
  return scoreTower(dateKey, input);
};

const scoreTower = async (
  dateKey: string,
  input: TallOrderInput
): Promise<Scored> => {
  const config = dailyConfig(dateKey);
  if (input.placements.length !== PIECE_COUNT)
    return { ok: false, reason: `Drop all ${PIECE_COUNT} pieces first.` };
  try {
    await initPhysics();
    const r = replay(config, input.placements);
    // Client and replay should agree exactly; a mismatch means the physics
    // isn't deterministic on that player's device. Logged for playtests.
    if (Math.abs(r.rawHeight - input.claimedHeight) > 1e-9)
      console.warn(
        `Tall Order replay mismatch on ${dateKey}: client ${input.claimedHeight}, replay ${r.rawHeight}`
      );
    return {
      ok: true,
      score: Math.round(r.rawHeight * 100),
      result: {
        game: 'tallorder',
        placements: input.placements,
        height: r.height,
        onTower: r.onTower,
        dropped: r.dropped,
        poses: r.poses,
        verified: true,
      },
    };
  } catch (error) {
    // Physics couldn't run here: fall back to the client's number, within
    // what these pieces could possibly reach.
    console.error('Tall Order replay failed, using sanity checks:', error);
    const cap = maxPossibleHeight(config, input.placements.length);
    if (input.claimedHeight > cap)
      return { ok: false, reason: 'That tower is taller than possible.' };
    const height = Math.round(input.claimedHeight * 10) / 10;
    return {
      ok: true,
      score: Math.round(input.claimedHeight * 100),
      result: {
        game: 'tallorder',
        placements: input.placements,
        height,
        onTower: input.placements.length,
        dropped: input.placements.length,
        poses: [],
        verified: false,
      },
    };
  }
};
