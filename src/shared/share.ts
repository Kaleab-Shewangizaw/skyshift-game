import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';
import { dayStars, starsFor } from './outclimb/bots.ts';
import { CHASER_INFO, dailyConfig } from './outclimb/daily.ts';

/**
 * "Outclimb · Day 9 · 🦇 bats · Pip climbed 52m ⭐⭐ · survived · #4"
 * (Stars and the sub's escape progress join this in later phases.)
 */
export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const config = dailyConfig(dateKey);
  const chaser = config.chaser;
  const stars = '⭐'.repeat(starsFor(result.score, dayStars(dateKey, config)));
  const { emoji } = CHASER_INFO[chaser];
  const rank = standing ? ` · #${standing.rank}` : '';
  return `Outclimb · Day ${dayNumber(dateKey)} · ${emoji} ${chaser} · Pip climbed ${Math.round(result.height)}m${stars ? ` ${stars}` : ''} · ${result.outcome}${rank}`;
};
