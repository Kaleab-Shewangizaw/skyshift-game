import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ActionResponse,
  ApiError,
  Attempt,
  StateResponse,
  SubmitResponse,
} from '../../shared/api';
import { utcDateKey } from '../../shared/day';
import { parsePostMeta, type PostMeta } from '../../shared/games';
import { scoreInput } from '../../shared/scoring';
import { shareText } from '../../shared/share';
import { parseSubmitRequest } from '../../shared/validate';
import { DAY_TTL_S, introKey, joinedKey, sharedKey } from '../core/keys';
import { postUrl, todayPostId } from '../core/posts';
import {
  readAttempt,
  readStanding,
  readStreak,
  readSummary,
  recordAttempt,
} from '../core/results';

export const api = new Hono();

const fail = (message: string): ApiError => ({ status: 'error', message });

api.onError((error, c) => {
  console.error(`API error on ${c.req.method} ${c.req.path}:`, error);
  return c.json(fail('Something went wrong. Please try again.'), 500);
});

const NOT_A_GAME_POST = 'This post is not a daily game post.';

/** The post's game and day, from the postData set when it was created. */
const postMeta = (): PostMeta | null => parsePostMeta(context.postData);

const buildState = async (meta: PostMeta): Promise<StateResponse> => {
  const { userId } = context;
  const today = utcDateKey();
  const isToday = meta.dateKey === today;
  const [username, attempt, streak, todayId, joined, shared, intro] =
    await Promise.all([
      userId ? reddit.getCurrentUsername() : Promise.resolve(undefined),
      userId ? readAttempt(meta.dateKey, userId) : Promise.resolve(null),
      readStreak(today, userId),
      isToday ? Promise.resolve(null) : todayPostId(today),
      userId ? redis.hGet(joinedKey, userId) : Promise.resolve(undefined),
      userId
        ? redis.hGet(sharedKey(meta.dateKey), userId)
        : Promise.resolve(undefined),
      userId ? redis.hGet(introKey, userId) : Promise.resolve(undefined),
    ]);
  // Results (the top towers) are spoilers: only after you've played,
  // or on past days.
  const reveal = attempt !== null || !isToday;
  const [standing, summary] = await Promise.all([
    attempt ? readStanding(meta.dateKey, attempt.score) : Promise.resolve(null),
    reveal ? readSummary(meta.dateKey) : Promise.resolve(null),
  ]);
  return {
    game: meta.game,
    dateKey: meta.dateKey,
    today,
    isToday,
    todayPostUrl: todayId ? postUrl(todayId) : null,
    username: username ?? null,
    attempt,
    standing,
    summary,
    streak,
    joined: joined === '1',
    shared: shared === '1',
    // Logged-out viewers see it every time; it's short and skippable.
    seenIntro: intro === '1',
  };
};

api.get('/state', async (c) => {
  const meta = postMeta();
  if (!meta) return c.json(fail(NOT_A_GAME_POST), 400);
  return c.json<StateResponse>(await buildState(meta));
});

api.post('/submit', async (c) => {
  const meta = postMeta();
  if (!meta) return c.json(fail(NOT_A_GAME_POST), 400);
  const body: unknown = await c.req.json().catch(() => null);
  const req = parseSubmitRequest(body);
  if (!req || req.input.game !== meta.game)
    return c.json(fail("Couldn't read that move."), 400);
  const { userId } = context;
  const refuse = async (reason: string) =>
    c.json<SubmitResponse>({
      ok: false,
      reason,
      state: await buildState(meta),
    });
  if (!userId) return refuse('Log in to Reddit to play the official round.');
  if (meta.dateKey !== utcDateKey() || req.dateKey !== meta.dateKey)
    return refuse('This day is over. Head to today’s post to play.');
  if (await readAttempt(meta.dateKey, userId))
    return refuse('You already played today. Come back tomorrow!');

  // Always recompute from the raw input.
  const scored = await scoreInput(meta.dateKey, req.input);
  if (!scored.ok) return refuse(scored.reason);
  const attempt: Attempt = {
    username: (await reddit.getCurrentUsername()) ?? 'someone',
    at: Date.now(),
    score: scored.score,
    result: scored.result,
  };
  const wrote = await recordAttempt(meta.dateKey, userId, attempt);
  if (!wrote) return refuse('You already played today. Come back tomorrow!');
  return c.json<SubmitResponse>({ ok: true, state: await buildState(meta) });
});

/** Post the viewer's result as a comment, from their own account. */
api.post('/share', async (c) => {
  const meta = postMeta();
  const { userId, postId } = context;
  if (!meta || !postId) return c.json(fail(NOT_A_GAME_POST), 400);
  if (!userId)
    return c.json<ActionResponse>({ ok: false, message: 'Log in to share.' });
  const attempt = await readAttempt(meta.dateKey, userId);
  if (!attempt)
    return c.json<ActionResponse>({
      ok: false,
      message: 'Play first, then share.',
    });
  const key = sharedKey(meta.dateKey);
  if (!(await redis.hSetNX(key, userId, '1')))
    return c.json<ActionResponse>({ ok: false, message: 'Already shared.' });
  await redis.expire(key, DAY_TTL_S);
  const standing = await readStanding(meta.dateKey, attempt.score);
  try {
    // The text is rebuilt here from the stored result, never taken from the client.
    await reddit.submitComment({
      id: postId,
      text: shareText(meta.dateKey, attempt.result, standing),
      runAs: 'USER',
    });
  } catch (error) {
    await redis.hDel(key, [userId]);
    throw error;
  }
  return c.json<ActionResponse>({ ok: true, message: 'Shared as a comment!' });
});

/** The viewer finished (or skipped) the intro: don't show it again. */
api.post('/intro-seen', async (c) => {
  const { userId } = context;
  if (userId) await redis.hSet(introKey, { [userId]: '1' });
  return c.json<ActionResponse>({ ok: true, message: '' });
});

api.post('/join', async (c) => {
  const { userId, subredditName } = context;
  if (!userId)
    return c.json<ActionResponse>({ ok: false, message: 'Log in to join.' });
  await reddit.subscribeToCurrentSubreddit();
  await redis.hSet(joinedKey, { [userId]: '1' });
  return c.json<ActionResponse>({
    ok: true,
    message: `Joined r/${subredditName}. See you tomorrow!`,
  });
});
