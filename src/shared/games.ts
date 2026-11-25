import { dayNumber, isDateKey } from './day.ts';

export const GAME_IDS = ['onespark', 'tallorder'] as const;
export type GameId = (typeof GAME_IDS)[number];

export const isGameId = (v: unknown): v is GameId =>
  v === 'onespark' || v === 'tallorder';

export const GAME_NAMES: Record<GameId, string> = {
  onespark: 'One Spark',
  tallorder: 'Tall Order',
};

export const GAME_TAGLINES: Record<GameId, string> = {
  onespark: 'One tap. One chain reaction. How much can you set off?',
  tallorder: '20 pieces. One tower. How tall can you stack it?',
};

export const postTitle = (game: GameId, dateKey: string): string =>
  `${GAME_NAMES[game]} · Day ${dayNumber(dateKey)}`;

/** Stored as the post's postData when the post is created. */
export type PostMeta = { game: GameId; dateKey: string };

export const parsePostMeta = (v: unknown): PostMeta | null => {
  if (typeof v !== 'object' || v === null) return null;
  const game: unknown = 'game' in v ? v.game : undefined;
  const dateKey: unknown = 'dateKey' in v ? v.dateKey : undefined;
  return isGameId(game) && isDateKey(dateKey) ? { game, dateKey } : null;
};
