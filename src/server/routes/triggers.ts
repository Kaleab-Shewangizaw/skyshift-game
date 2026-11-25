import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { GAME_IDS } from '../../shared/games';
import { ensureDailyPost } from '../core/posts';

export const triggers = new Hono();

/** On install, create today's posts right away instead of waiting for the cron. */
triggers.post('/on-app-install', async (c) => {
  try {
    for (const game of GAME_IDS) await ensureDailyPost(game);
    return c.json<TriggerResponse>({
      status: 'success',
      message: "Created today's posts",
    });
  } catch (error) {
    console.error('Error creating posts on install:', error);
    return c.json<TriggerResponse>(
      { status: 'error', message: 'Failed to create posts' },
      400
    );
  }
});
