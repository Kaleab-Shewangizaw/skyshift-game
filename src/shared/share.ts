import type { GameResult, Standing } from './api.ts';
import { dayNumber } from './day.ts';

/** "top 3%": the share of players at or above your rank. */
export const topPct = (s: Standing): number =>
  Math.max(1, Math.ceil((s.rank / Math.max(1, s.players)) * 100));

export const shareText = (
  dateKey: string,
  result: GameResult,
  standing: Standing | null
): string => {
  const day = dayNumber(dateKey);
  if (result.game === 'onespark') {
    const top = standing ? ` · top ${topPct(standing)}%` : '';
    return `One Spark · Day ${day} · 💥 ${result.percent}%${top}`;
  }
  const rank = standing ? ` · #${standing.rank}` : '';
  return `Tall Order · Day ${day} · 📏 ${result.height.toFixed(1)}m · ${result.onTower}/${result.dropped} pieces${rank}`;
};
