import { Hono } from 'hono';
import { GAME_IDS } from '../../shared/games';
import { ensureDailyPost } from '../core/posts';

export const scheduler = new Hono();

/** Cron 00:05 UTC: today's post for each game (skips ones that exist). */
scheduler.post('/daily-posts', async (c) => {
  const results: string[] = [];
  for (const game of GAME_IDS) {
    try {
      const post = await ensureDailyPost(game);
      results.push(`${game}: ${post.created ? 'created' : 'exists'}`);
    } catch (error) {
      console.error(`Daily ${game} post failed:`, error);
      results.push(`${game}: failed`);
    }
  }
  console.log(`Daily posts: ${results.join(', ')}`);
  return c.json({ status: 'ok', results });
});
