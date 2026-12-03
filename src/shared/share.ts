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

/** The app's pinned comment on each day's post. Shared scores reply to it. */
export const scoresThreadText = (dateKey: string): string => {
  const alien = ALIEN_INFO[dailyConfig(dateKey).chaser].name;
  return `**Day ${dayNumber(dateKey)}: today's climbs go here.** Share your run from the game and it lands as a reply to this comment. How did you get past the ${alien}? Tips, close calls and near misses welcome.`;
};
