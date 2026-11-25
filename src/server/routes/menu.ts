import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { GAME_NAMES, type GameId } from '../../shared/games';
import { ensureDailyPost, postUrl } from '../core/posts';

export const menu = new Hono();

const createToday = (game: GameId) =>
  menu.post(`/create-${game}`, async (c) => {
    try {
      const post = await ensureDailyPost(game);
      if (!post.postId)
        return c.json<UiResponse>({
          showToast: `Today's ${GAME_NAMES[game]} post is being created. Try again in a moment.`,
        });
      return c.json<UiResponse>({
        showToast: post.created
          ? `Created today's ${GAME_NAMES[game]} post`
          : `Today's ${GAME_NAMES[game]} post already exists`,
        navigateTo: postUrl(post.postId),
      });
    } catch (error) {
      console.error(`Error creating ${game} post:`, error);
      return c.json<UiResponse>({ showToast: 'Failed to create the post' });
    }
  });

createToday('onespark');
createToday('tallorder');
