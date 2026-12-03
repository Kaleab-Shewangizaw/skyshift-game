import { redis } from '@devvit/web/server';
import type {
  Attempt,
  DaySummary,
  GameResult,
  Standing,
  Streak,
  Tower,
} from '../../shared/api';
import { addDays } from '../../shared/day';
import { OFFICIAL_RUNS_PER_DAY } from '../../shared/games';
import {
  DAY_TTL_S,
  attemptsKey,
  leaderboardKey,
  runsKey,
  streakKey,
} from './keys';

// Per-game services: OFFICIAL_RUNS_PER_DAY official runs per user per day
// (the best one counts), the day's leaderboard, streaks, and the day's top
// towers.

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

const parseJson = (raw: string | null | undefined): unknown => {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v;
  } catch {
    return null;
  }
};

const isResult = (v: unknown): v is GameResult =>
  isRecord(v) && v.game === 'outclimb';

const parseAttempt = (raw: string | null | undefined): Attempt | null => {
  const v = parseJson(raw);
  if (
    !isRecord(v) ||
    typeof v.username !== 'string' ||
    typeof v.at !== 'number' ||
    typeof v.score !== 'number' ||
    !isResult(v.result)
  )
    return null;
  return { username: v.username, at: v.at, score: v.score, result: v.result };
};

export const readAttempt = async (
  dateKey: string,
  userId: string
): Promise<Attempt | null> =>
  parseAttempt(await redis.hGet(attemptsKey(dateKey), userId));

// ---------------------------------------------------------------------------
// Official runs: counted when they start, so leaving mid-run still uses one.
// ---------------------------------------------------------------------------

const toCount = (raw: string | undefined) => {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Official runs the user can still start on this day. */
export const readRunsLeft = async (
  dateKey: string,
  userId: string
): Promise<number> =>
  Math.max(
    0,
    OFFICIAL_RUNS_PER_DAY - toCount(await redis.hGet(runsKey(dateKey), userId))
  );

/** Use up one official run; false if none are left. */
export const startRun = async (
  dateKey: string,
  userId: string
): Promise<boolean> => {
  const key = runsKey(dateKey);
  const started = await redis.hIncrBy(key, userId, 1);
  await redis.expire(key, DAY_TTL_S);
  if (started <= OFFICIAL_RUNS_PER_DAY) return true;
  await redis.hIncrBy(key, userId, -1);
  return false;
};

/**
 * Match a submitted run to one that was started; false if every started run
 * was already submitted (so each start scores at most once).
 */
export const finishRun = async (
  dateKey: string,
  userId: string
): Promise<boolean> => {
  const key = runsKey(dateKey);
  const done = await redis.hIncrBy(key, `${userId}:done`, 1);
  const started = toCount(await redis.hGet(key, userId));
  if (done <= started) return true;
  await redis.hIncrBy(key, `${userId}:done`, -1);
  return false;
};

/**
 * Store an official run. It becomes the user's attempt (and leaderboard
 * score) if it beats their best so far today. Returns whether it did.
 */
export const recordAttempt = async (
  dateKey: string,
  userId: string,
  attempt: Attempt
): Promise<boolean> => {
  const key = attemptsKey(dateKey);
  const best = await readAttempt(dateKey, userId);
  await bumpStreak(dateKey, userId);
  if (best && best.score >= attempt.score) return false;
  const lb = leaderboardKey(dateKey);
  await redis.hSet(key, { [userId]: JSON.stringify(attempt) });
  await redis.zAdd(lb, { member: userId, score: attempt.score });
  await Promise.all([
    redis.expire(key, DAY_TTL_S),
    redis.expire(lb, DAY_TTL_S),
  ]);
  return true;
};

// ---------------------------------------------------------------------------
// Streaks: consecutive UTC days with an official attempt, per game.
// ---------------------------------------------------------------------------

type StreakRow = { last: string; current: number; best: number };

const parseStreak = (raw: string | undefined): StreakRow | null => {
  const v = parseJson(raw);
  return isRecord(v) &&
    typeof v.last === 'string' &&
    typeof v.current === 'number' &&
    typeof v.best === 'number'
    ? { last: v.last, current: v.current, best: v.best }
    : null;
};

const bumpStreak = async (dateKey: string, userId: string) => {
  const key = streakKey;
  const row = parseStreak(await redis.hGet(key, userId));
  if (row?.last === dateKey) return;
  const current = row?.last === addDays(dateKey, -1) ? row.current + 1 : 1;
  const next: StreakRow = {
    last: dateKey,
    current,
    best: Math.max(current, row?.best ?? 0),
  };
  await redis.hSet(key, { [userId]: JSON.stringify(next) });
};

export const readStreak = async (
  today: string,
  userId: string | undefined
): Promise<Streak> => {
  if (!userId) return { current: 0, best: 0 };
  const row = parseStreak(await redis.hGet(streakKey, userId));
  if (!row) return { current: 0, best: 0 };
  // A streak survives until the end of the day after the last play.
  const alive = row.last === today || row.last === addDays(today, -1);
  return { current: alive ? row.current : 0, best: row.best };
};

// ---------------------------------------------------------------------------
// Leaderboard views.
// ---------------------------------------------------------------------------

const allScores = async (dateKey: string) =>
  // Prototype scale: read the whole board and count in JS.
  await redis.zRange(leaderboardKey(dateKey), 0, -1, { by: 'rank' });

export const readStanding = async (
  dateKey: string,
  score: number
): Promise<Standing> => {
  const rows = await allScores(dateKey);
  const players = Math.max(1, rows.length);
  const higher = rows.filter((r) => r.score > score).length;
  const lower = rows.filter((r) => r.score < score).length;
  return {
    rank: higher + 1,
    players,
    beatPct: players > 1 ? Math.round((lower / (players - 1)) * 100) : 100,
  };
};

export const readSummary = async (dateKey: string): Promise<DaySummary> => {
  const lb = leaderboardKey(dateKey);
  const [players, top] = await Promise.all([
    redis.zCard(lb),
    redis.zRange(lb, 0, 9, { by: 'rank', reverse: true }),
  ]);
  const raws = top.length
    ? await redis.hMGet(
        attemptsKey(dateKey),
        top.map((t) => t.member)
      )
    : [];
  const towers: Tower[] = [];
  for (const raw of raws) {
    const a = parseAttempt(raw);
    if (a?.result.game !== 'outclimb') continue;
    towers.push({
      username: a.username,
      height: a.result.height,
      score: a.result.score,
    });
  }
  return { game: 'outclimb', players, top: towers };
};
