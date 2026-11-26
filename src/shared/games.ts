import { dayNumber, isDateKey } from './day.ts';
import { chapterLabel, dailyConfig } from './highwater/daily.ts';

export const GAME_IDS = ['highwater'] as const;
export type GameId = (typeof GAME_IDS)[number];

export const isGameId = (v: unknown): v is GameId => v === 'highwater';

export const GAME_NAMES: Record<GameId, string> = {
  highwater: 'Highwater',
};

export const GAME_TAGLINES: Record<GameId, string> = {
  highwater: 'Something is climbing after Pip. Stack blocks, fast and true.',
};

/** "Highwater · Day 9 · 🦇 Bat Day" */
export const postTitle = (game: GameId, dateKey: string): string =>
  `${GAME_NAMES[game]} · Day ${dayNumber(dateKey)} · ${chapterLabel(dailyConfig(dateKey).chaser)}`;

/** Stored as the post's postData when the post is created. */
export type PostMeta = { game: GameId; dateKey: string };

export const parsePostMeta = (v: unknown): PostMeta | null => {
  if (typeof v !== 'object' || v === null) return null;
  const game: unknown = 'game' in v ? v.game : undefined;
  const dateKey: unknown = 'dateKey' in v ? v.dateKey : undefined;
  return isGameId(game) && isDateKey(dateKey) ? { game, dateKey } : null;
};
