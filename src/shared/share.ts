import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';
import { dayStars, starsFor } from './outclimb/bots.ts';
import { ALIEN_INFO, dailyConfig } from './outclimb/daily.ts';

/** "Outclimb · Day 9 · 🦇→🗿→👁️ · Pip climbed 52m ⭐⭐ · escaped · #4" */
export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const config = dailyConfig(dateKey);
  const aliens = config.buildings
    .map((b) => ALIEN_INFO[b.chaser].emoji)
    .join('→');
  const stars = '⭐'.repeat(starsFor(result.score, dayStars(dateKey, config)));
  const rank = standing ? ` · #${standing.rank}` : '';
  const outcome = result.outcome === 'survived' ? 'escaped' : 'caught';
  return `Outclimb · Day ${dayNumber(dateKey)} · ${aliens} · Pip climbed ${Math.round(result.height)}m${stars ? ` ${stars}` : ''} · ${outcome}${rank}`;
};
