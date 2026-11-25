import { redis } from '@devvit/web/server';
import type { Attempt } from '../../shared/api';
import { dailyConfig } from '../../shared/daily';
import { layoutProblem, simulate, type SimPiece } from '../../shared/sim';
import { parseAttemptJson } from '../../shared/validate';

// Redis layout (subreddit scope, one day at a time):
//   attempts:{sub}:{dateKey}  hash  userId -> JSON Attempt (written once: HSETNX)
// Kept for 30 days so archives and streaks can read recent days.

const ATTEMPT_TTL_S = 60 * 60 * 24 * 30;

export const attemptsKey = (sub: string, dateKey: string) =>
  `attempts:${sub}:${dateKey}`;

export const readAttempt = async (
  sub: string,
  dateKey: string,
  userId: string
): Promise<Attempt | null> =>
  parseAttemptJson(await redis.hGet(attemptsKey(sub, dateKey), userId));

export type RunResult =
  | { ok: true; attempt: Attempt }
  | { ok: false; reason: string; attempt: Attempt | null };

/**
 * The official test: check the tower against today's rules, run the sim
 * here (never trusting the client's numbers) and keep the first result only.
 */
export const runOfficialTest = async (p: {
  sub: string;
  dateKey: string;
  userId: string;
  layout: SimPiece[];
  now: number;
}): Promise<RunResult> => {
  const had = await readAttempt(p.sub, p.dateKey, p.userId);
  if (had)
    return { ok: false, reason: 'You already ran today’s test.', attempt: had };
  const day = dailyConfig(p.dateKey);
  const problem = layoutProblem(p.layout, day);
  if (problem) return { ok: false, reason: problem, attempt: null };
  const r = simulate(p.layout, day);
  const attempt: Attempt = {
    layout: p.layout,
    score: r.score,
    budgetLeft: r.budgetLeft,
    failureFloor: r.failureFloor,
    cost: r.cost,
    at: p.now,
  };
  const key = attemptsKey(p.sub, p.dateKey);
  // HSETNX: if two taps race, only the first result ever counts.
  const wrote = await redis.hSetNX(key, p.userId, JSON.stringify(attempt));
  await redis.expire(key, ATTEMPT_TTL_S);
  if (!wrote) {
    const first = await readAttempt(p.sub, p.dateKey, p.userId);
    return {
      ok: false,
      reason: 'You already ran today’s test.',
      attempt: first,
    };
  }
  return { ok: true, attempt };
};
