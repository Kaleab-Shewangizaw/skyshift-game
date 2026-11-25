import { redis } from '@devvit/web/server';
import type {
  Attempt,
  DaySummary,
  GameResult,
  Pose,
  Standing,
  Streak,
  Tower,
} from '../../shared/api';
import { addDays } from '../../shared/day';
import type { GameId } from '../../shared/games';
import { ONESPARK_CELLS } from '../../shared/validate';
import {
  DAY_TTL_S,
  attemptsKey,
  heatKey,
  leaderboardKey,
  streakKey,
} from './keys';

// Generic per-game services: one official attempt per user per day, the day's
// leaderboard, streaks. Game-specific bits (heatmap, ghost towers) are small
// branches at the end.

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
  isRecord(v) && (v.game === 'onespark' || v.game === 'tallorder');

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
  game: GameId,
  dateKey: string,
  userId: string
): Promise<Attempt | null> =>
  parseAttempt(await redis.hGet(attemptsKey(game, dateKey), userId));

/**
 * Store the official attempt. HSETNX means that if two submits race, only
 * the first ever counts; returns false if the user already had one.
 */
export const recordAttempt = async (
  game: GameId,
  dateKey: string,
  userId: string,
  attempt: Attempt
): Promise<boolean> => {
  const key = attemptsKey(game, dateKey);
  const wrote = await redis.hSetNX(key, userId, JSON.stringify(attempt));
  if (!wrote) return false;
  const lb = leaderboardKey(game, dateKey);
  await redis.zAdd(lb, { member: userId, score: attempt.score });
  await Promise.all([
    redis.expire(key, DAY_TTL_S),
    redis.expire(lb, DAY_TTL_S),
  ]);
  if (attempt.result.game === 'onespark') {
    const heat = heatKey(dateKey);
    await redis.hIncrBy(heat, String(attempt.result.tap), 1);
    await redis.expire(heat, DAY_TTL_S);
  }
  await bumpStreak(game, dateKey, userId);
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

const bumpStreak = async (game: GameId, dateKey: string, userId: string) => {
  const key = streakKey(game);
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
  game: GameId,
  today: string,
  userId: string | undefined
): Promise<Streak> => {
  if (!userId) return { current: 0, best: 0 };
  const row = parseStreak(await redis.hGet(streakKey(game), userId));
  if (!row) return { current: 0, best: 0 };
  // A streak survives until the end of the day after the last play.
  const alive = row.last === today || row.last === addDays(today, -1);
  return { current: alive ? row.current : 0, best: row.best };
};

// ---------------------------------------------------------------------------
// Leaderboard views.
// ---------------------------------------------------------------------------

const allScores = async (game: GameId, dateKey: string) =>
  // Prototype scale: read the whole board and count in JS.
  await redis.zRange(leaderboardKey(game, dateKey), 0, -1, { by: 'rank' });

export const readStanding = async (
  game: GameId,
  dateKey: string,
  score: number
): Promise<Standing> => {
  const rows = await allScores(game, dateKey);
  const players = Math.max(1, rows.length);
  const higher = rows.filter((r) => r.score > score).length;
  const lower = rows.filter((r) => r.score < score).length;
  return {
    rank: higher + 1,
    players,
    beatPct: players > 1 ? Math.round((lower / (players - 1)) * 100) : 100,
  };
};

const isPose = (v: unknown): v is Pose =>
  isRecord(v) &&
  typeof v.kind === 'number' &&
  typeof v.x === 'number' &&
  typeof v.y === 'number' &&
  typeof v.a === 'number';

export const readSummary = async (
  game: GameId,
  dateKey: string
): Promise<DaySummary> => {
  const lb = leaderboardKey(game, dateKey);
  if (game === 'onespark') {
    const [players, top, heatRaw] = await Promise.all([
      redis.zCard(lb),
      redis.zRange(lb, 0, 0, { by: 'rank', reverse: true }),
      redis.hGetAll(heatKey(dateKey)),
    ]);
    const heat = Array.from({ length: ONESPARK_CELLS }, (_, i) =>
      Number(heatRaw[String(i)] ?? 0)
    );
    return { game, players, best: top[0]?.score ?? 0, heat };
  }
  const [players, top] = await Promise.all([
    redis.zCard(lb),
    redis.zRange(lb, 0, 9, { by: 'rank', reverse: true }),
  ]);
  const raws = top.length
    ? await redis.hMGet(
        attemptsKey(game, dateKey),
        top.map((t) => t.member)
      )
    : [];
  const towers: Tower[] = [];
  for (const raw of raws) {
    const a = parseAttempt(raw);
    if (a?.result.game !== 'tallorder') continue;
    towers.push({
      username: a.username,
      height: a.result.height,
      poses: a.result.poses.filter(isPose),
    });
  }
  return { game, players, top: towers };
};
