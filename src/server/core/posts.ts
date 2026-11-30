import { context, reddit, redis } from '@devvit/web/server';
import { utcDateKey } from '../../shared/day';
import {
  GAME_NAMES,
  postTitle,
  type GameId,
  type PostMeta,
} from '../../shared/games';
import { DAY_TTL_S, dailyPostKey } from './keys';

const PENDING = 'pending';

export const postUrl = (postId: string) =>
  `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

export type DailyPost =
  { created: true; postId: string } | { created: false; postId: string | null };

/**
 * Create the day's post for `game` unless it already exists. A Redis NX lock
 * keeps the cron job and mod menu from making two posts for one day.
 */
export const ensureDailyPost = async (
  game: GameId,
  dateKey: string = utcDateKey()
): Promise<DailyPost> => {
  const key = dailyPostKey(dateKey);
  const expiration = new Date(Date.now() + DAY_TTL_S * 1000);
  const locked = await redis.set(key, PENDING, { nx: true, expiration });
  if (!locked) {
    const existing = await redis.get(key);
    return {
      created: false,
      postId: existing && existing !== PENDING ? existing : null,
    };
  }
  try {
    const postData: PostMeta = { game, dateKey };
    const post = await reddit.submitCustomPost({
      title: postTitle(game, dateKey),
      entry: 'default',
      postData,
      textFallback: {
        text: `${GAME_NAMES[game]}: open this post on new Reddit or the app to play.`,
      },
      // The cover's sky colour, shown before the view loads.
      styles: {
        backgroundColor: '#7a6ee0ff',
        backgroundColorDark: '#2b2140ff',
      },
    });
    await redis.set(key, post.id, { expiration });
    return { created: true, postId: post.id };
  } catch (error) {
    // Release the lock so a mod (or the next cron run) can try again.
    await redis.del(key);
    throw error;
  }
};

export const todayPostId = async (today: string): Promise<string | null> => {
  const id = await redis.get(dailyPostKey(today));
  return id && id !== PENDING ? id : null;
};
