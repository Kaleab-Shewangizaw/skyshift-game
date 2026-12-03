import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ActionResponse,
  ApiError,
  Attempt,
  StartResponse,
  StateResponse,
  SubmitResponse,
} from '../../shared/api';
import { utcDateKey } from '../../shared/day';
import {
  OFFICIAL_RUNS_PER_DAY,
  parsePostMeta,
  type PostMeta,
} from '../../shared/games';
import { scoreInput } from '../../shared/scoring';
import { shareText } from '../../shared/share';
import { parseSubmitRequest } from '../../shared/validate';
import { DAY_TTL_S, joinedKey, sharedKey } from '../core/keys';
import { ensureScoresThread, postUrl, todayPostId } from '../core/posts';
import {
  finishRun,
  readAttempt,
  readRunsLeft,
  readStanding,
  readStreak,
  readSummary,
  recordAttempt,
  startRun,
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
  const [username, attempt, runsLeft, streak, todayId, joined, shared] =
    await Promise.all([
      userId ? reddit.getCurrentUsername() : Promise.resolve(undefined),
      userId ? readAttempt(meta.dateKey, userId) : Promise.resolve(null),
      userId
        ? readRunsLeft(meta.dateKey, userId)
        : Promise.resolve(OFFICIAL_RUNS_PER_DAY),
      readStreak(today, userId),
      isToday ? Promise.resolve(null) : todayPostId(today),
      userId ? redis.hGet(joinedKey, userId) : Promise.resolve(undefined),
      userId
        ? redis.hGet(sharedKey(meta.dateKey), userId)
        : Promise.resolve(undefined),
    ]);
  // The top towers are shown before you play too: the best height is the
  // target to beat (the star meter marks it).
  const [standing, summary] = await Promise.all([
    attempt ? readStanding(meta.dateKey, attempt.score) : Promise.resolve(null),
    readSummary(meta.dateKey),
  ]);
  return {
    game: meta.game,
    dateKey: meta.dateKey,
    today,
    isToday,
    todayPostUrl: todayId ? postUrl(todayId) : null,
    username: username ?? null,
    attempt,
    runsLeft: isToday ? runsLeft : 0,
    standing,
    summary,
    streak,
    joined: joined === '1',
    shared: attempt !== null && Number(shared ?? 0) >= attempt.score,
  };
};

api.get('/state', async (c) => {
  const meta = postMeta();
  if (!meta) return c.json(fail(NOT_A_GAME_POST), 400);
  return c.json<StateResponse>(await buildState(meta));
});

api.post('/start', async (c) => {
  const meta = postMeta();
  if (!meta) return c.json(fail(NOT_A_GAME_POST), 400);
  const { userId } = context;
  const refuse = async (reason: string) =>
    c.json<StartResponse>({
      ok: false,
      reason,
      state: await buildState(meta),
    });
  if (!userId) return refuse('Log in to Reddit to play the official round.');
  if (meta.dateKey !== utcDateKey())
    return refuse('This day is over. Head to today’s post to play.');
  if (!(await startRun(meta.dateKey, userId)))
    return refuse('No official runs left today. Come back tomorrow!');
  return c.json<StartResponse>({ ok: true, state: await buildState(meta) });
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

  // Always recompute from the raw input.
  const scored = await scoreInput(meta.dateKey, req.input);
  if (!scored.ok) return refuse(scored.reason);
  // Each started run is scored once.
  if (!(await finishRun(meta.dateKey, userId)))
    return refuse('That run wasn’t started as an official run.');
  const attempt: Attempt = {
    username: (await reddit.getCurrentUsername()) ?? 'someone',
    at: Date.now(),
    score: scored.score,
    result: scored.result,
  };
  const newBest = await recordAttempt(meta.dateKey, userId, attempt);
  return c.json<SubmitResponse>({
    ok: true,
    state: await buildState(meta),
    result: scored.result,
    newBest,
  });
});

/** Post the viewer's result as a reply to the scores thread, from their own account. */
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
  // One share per best: a new best can be shared again.
  const key = sharedKey(meta.dateKey);
  const before = await redis.hGet(key, userId);
  if (Number(before ?? 0) >= attempt.score)
    return c.json<ActionResponse>({
      ok: false,
      message: 'Already shared your best.',
    });
  await redis.hSet(key, { [userId]: String(attempt.score) });
  await redis.expire(key, DAY_TTL_S);
  const standing = await readStanding(meta.dateKey, attempt.score);
  try {
    // A reply to the app's pinned scores comment, not a top-level comment.
    const threadId = await ensureScoresThread(postId, meta.dateKey);
    // The text is rebuilt here from the stored result, never taken from the client.
    await reddit.submitComment({
      id: threadId,
      text: shareText(meta.dateKey, attempt.result, standing),
      runAs: 'USER',
    });
  } catch (error) {
    if (before === undefined) await redis.hDel(key, [userId]);
    else await redis.hSet(key, { [userId]: before });
    throw error;
  }
  return c.json<ActionResponse>({ ok: true, message: 'Shared in the scores thread!' });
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
