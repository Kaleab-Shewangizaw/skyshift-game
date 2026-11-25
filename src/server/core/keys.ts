import type { GameId } from '../../shared/games';

// Redis is per installation, so keys don't need the subreddit name.

/** Today's post id for a game. Doubles as the "already created" lock. */
export const dailyPostKey = (game: GameId, dateKey: string) =>
  `daily:${game}:${dateKey}`;
/** userId -> JSON Attempt, written once with HSETNX. */
export const attemptsKey = (game: GameId, dateKey: string) =>
  `attempts:${game}:${dateKey}`;
/** Sorted set userId -> score. */
export const leaderboardKey = (game: GameId, dateKey: string) =>
  `lb:${game}:${dateKey}`;
/** One Spark: cell index -> official tap count. */
export const heatKey = (dateKey: string) => `heat:${dateKey}`;
/** userId -> JSON { last, current, best }. */
export const streakKey = (game: GameId) => `streak:${game}`;
export const sharedKey = (game: GameId, dateKey: string) =>
  `shared:${game}:${dateKey}`;
/** userId -> "1" once they joined through the prompt. */
export const joinedKey = 'joined';

/** Day data is kept for 60 days so old posts can still show results. */
export const DAY_TTL_S = 60 * 60 * 24 * 60;
