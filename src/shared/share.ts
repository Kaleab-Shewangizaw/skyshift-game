import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';

export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const day = dayNumber(dateKey);
  const rank = standing ? ` · #${standing.rank}` : '';
  const combo = result.bestCombo > 1 ? ` · combo x${result.bestCombo}` : '';
  return `Tall Order · Day ${day} · 📏 ${result.score.toFixed(1)}m${combo}${rank}`;
};
