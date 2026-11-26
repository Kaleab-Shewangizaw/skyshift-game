// Redis is per installation, so keys don't need the subreddit name. There is
// one game, so day keys are just the UTC date.

/** Today's post id. Doubles as the "already created" lock. */
export const dailyPostKey = (dateKey: string) => `daily:${dateKey}`;
/** userId -> JSON Attempt: the one official run, written once with HSETNX. */
export const attemptsKey = (dateKey: string) => `attempts:${dateKey}`;
/** Sorted set userId -> score in cm (higher is better). */
export const leaderboardKey = (dateKey: string) => `lb:${dateKey}`;
/** userId -> JSON { last, current, best }: days in a row with an official run. */
export const streakKey = 'streak';
export const sharedKey = (dateKey: string) => `shared:${dateKey}`;
/** userId -> "1" once they joined through the prompt. */
export const joinedKey = 'joined';
/** userId -> "1" once they've seen the intro. */
export const introKey = 'intro';

/** Day data is kept for 60 days so old posts can still show results. */
export const DAY_TTL_S = 60 * 60 * 24 * 60;
