import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';
import { THREAT_INFO, dailyConfig } from './highwater/daily.ts';

/**
 * "Highwater · Day 9 · 🔥 lava · Pip climbed 52m · survived · #4"
 * (Stars and the sub's escape progress join this in later phases.)
 */
export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const threat = dailyConfig(dateKey).threat;
  const { emoji } = THREAT_INFO[threat];
  const rank = standing ? ` · #${standing.rank}` : '';
  return `Highwater · Day ${dayNumber(dateKey)} · ${emoji} ${threat} · Pip climbed ${Math.round(result.height)}m · ${result.outcome}${rank}`;
};
