import { dayNumber, isDateKey } from './day.ts';
import { alienLine, dailyConfig } from './outclimb/daily.ts';

export const GAME_IDS = ['outclimb'] as const;
export type GameId = (typeof GAME_IDS)[number];

export const isGameId = (v: unknown): v is GameId => v === 'outclimb';

/** Official runs per player per day; the best one is their score. */
export const OFFICIAL_RUNS_PER_DAY = 3;

export const GAME_NAMES: Record<GameId, string> = {
  outclimb: 'Outclimb',
};

export const GAME_TAGLINES: Record<GameId, string> = {
  outclimb: 'Aliens are climbing after Pip. Work the crane. Build the way up.',
};

/** "Outclimb · Day 9 · The Swarm" */
export const postTitle = (game: GameId, dateKey: string): string =>
  `${GAME_NAMES[game]} · Day ${dayNumber(dateKey)} · ${alienLine(dailyConfig(dateKey))}`;

/** Stored as the post's postData when the post is created. */
export type PostMeta = { game: GameId; dateKey: string };

export const parsePostMeta = (v: unknown): PostMeta | null => {
  if (typeof v !== 'object' || v === null) return null;
  const game: unknown = 'game' in v ? v.game : undefined;
  const dateKey: unknown = 'dateKey' in v ? v.dateKey : undefined;
  return isGameId(game) && isDateKey(dateKey) ? { game, dateKey } : null;
};
