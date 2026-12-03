// Redis is per installation, so keys don't need the subreddit name. There is
// one game, so day keys are just the UTC date.

/** Today's post id. Doubles as the "already created" lock. */
export const dailyPostKey = (dateKey: string) => `daily:${dateKey}`;
/** userId -> JSON Attempt: the user's best official run of the day. */
export const attemptsKey = (dateKey: string) => `attempts:${dateKey}`;
/**
 * Official runs per user: `userId` counts runs started, `userId:done` runs
 * submitted. A run counts when it starts, so leaving mid-run still uses it.
 */
export const runsKey = (dateKey: string) => `runs:${dateKey}`;
/** Sorted set userId -> best score (higher is better). */
export const leaderboardKey = (dateKey: string) => `lb:${dateKey}`;
/** userId -> JSON { last, current, best }: days in a row with an official run. */
export const streakKey = 'streak';
/** userId -> the score they last shared (they can share again after a new best). */
export const sharedKey = (dateKey: string) => `shared:${dateKey}`;
/** userId -> "1" once they joined through the prompt. */
export const joinedKey = 'joined';

/** Day data is kept for 60 days so old posts can still show results. */
export const DAY_TTL_S = 60 * 60 * 24 * 60;
/** The id of the app's pinned comment that shared scores reply to. */
export const scoresThreadKey = (dateKey: string) => `scores:${dateKey}`;
