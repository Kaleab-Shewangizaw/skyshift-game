import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';
import { dayStars, starsFor } from './outclimb/bots.ts';
import { ALIEN_INFO, dailyConfig } from './outclimb/daily.ts';

/** "Outclimb · Day 9 · vs the Swarm · Pip climbed 52m · 2/3 stars · combo x7 · #4" */
export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const config = dailyConfig(dateKey);
  const alien = ALIEN_INFO[config.chaser].name;
  const stars = starsFor(result.score, dayStars(dateKey, config));
  const rank = standing ? ` · #${standing.rank}` : '';
  return `Outclimb · Day ${dayNumber(dateKey)} · vs the ${alien} · Pip climbed ${Math.round(result.height)}m${stars ? ` · ${stars}/3 stars` : ''} · combo x${result.bestCombo}${rank}`;
};
