import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';

export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const day = dayNumber(dateKey);
  const rank = standing ? ` · #${standing.rank}` : '';
  return `Tall Order · Day ${day} · 📏 ${result.height.toFixed(1)}m · ${result.onTower}/${result.dropped} pieces${rank}`;
};
