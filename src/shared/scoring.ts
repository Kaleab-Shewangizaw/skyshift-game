import type { GameInput, GameResult } from './api.ts';
import { officialConfig, simulate } from './highwater/sim.ts';
import { SIM } from './highwater/tuning.ts';

export type Scored =
  | { ok: true; score: number; result: GameResult }
  | { ok: false; reason: string };

/**
 * Recompute a result from the raw drop times. Used by the server for every
 * official run, and by the local play mode. Never trusts a client score.
 */
export const scoreInput = async (
  dateKey: string,
  input: GameInput
): Promise<Scored> => {
  if (input.dropTimes.length !== SIM.officialPieces)
    return {
      ok: false,
      reason: `Drop all ${SIM.officialPieces} pieces first.`,
    };
  const r = simulate(input.dropTimes, officialConfig(dateKey));
  return {
    ok: true,
    score: Math.round(r.score * 100),
    result: {
      game: 'highwater',
      dropTimes: input.dropTimes,
      height: r.height,
      score: r.score,
      bestCombo: r.bestCombo,
      standing: r.standing,
      dropped: r.dropped,
    },
  };
};
