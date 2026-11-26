import type { GameInput, GameResult } from './api.ts';
import { dailyConfig } from './highwater/daily.ts';
import { simulate } from './highwater/sim.ts';

export type Scored =
  | { ok: true; score: number; result: GameResult }
  | { ok: false; reason: string };

/**
 * Recompute a result from the raw drop times. Used by the server for every
 * official run, and by the local play mode. Never trusts a client score.
 * A run with fewer drops than pieces just means the flood caught Pip; the
 * sim works out when.
 */
export const scoreInput = async (
  dateKey: string,
  input: GameInput
): Promise<Scored> => {
  const r = simulate(input.dropTimes, dailyConfig(dateKey));
  if (r.outcome === 'running')
    return { ok: false, reason: 'That run hasn’t finished yet.' };
  return {
    ok: true,
    score: Math.round(r.score * 100),
    result: {
      game: 'highwater',
      dropTimes: input.dropTimes,
      outcome: r.outcome,
      height: r.height,
      score: r.score,
      bestCombo: r.bestCombo,
      standing: r.standing,
      dropped: r.dropped,
    },
  };
};
