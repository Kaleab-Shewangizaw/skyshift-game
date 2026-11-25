import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ApiError, StateResponse, TestResponse } from '../../shared/api';
import { utcDateKey } from '../../shared/challenge';
import { parseTestRequest } from '../../shared/validate';
import { readAttempt, runOfficialTest } from '../core/attempts';

export const api = new Hono();

const fail = (message: string): ApiError => ({ status: 'error', message });

api.onError((error, c) => {
  console.error(`API error on ${c.req.method} ${c.req.path}:`, error);
  return c.json(
    fail('Something went wrong on the site. Please try again.'),
    500
  );
});

api.get('/state', async (c) => {
  const { postId, userId, subredditName } = context;
  if (!postId || !subredditName)
    return c.json(fail('This only works inside a Skyshift post.'), 400);
  const dateKey = utcDateKey();
  const username = userId
    ? ((await reddit.getCurrentUsername()) ?? null)
    : null;
  const attempt = userId
    ? await readAttempt(subredditName, dateKey, userId)
    : null;
  return c.json<StateResponse>({ dateKey, username, attempt });
});

api.post('/test', async (c) => {
  const { postId, userId, subredditName } = context;
  if (!postId || !subredditName)
    return c.json(fail('This only works inside a Skyshift post.'), 400);
  const body: unknown = await c.req.json().catch(() => null);
  const req = parseTestRequest(body);
  if (!req) return c.json(fail("The inspector couldn't read that tower."), 400);
  if (!userId)
    return c.json<TestResponse>({
      ok: false,
      reason: 'Log in to Reddit to run the official test.',
      attempt: null,
    });
  const dateKey = utcDateKey();
  if (req.dateKey !== dateKey)
    return c.json<TestResponse>({
      ok: false,
      reason:
        'A new quake is on its way: today’s lot just opened. Reload to start fresh.',
      attempt: null,
    });
  return c.json<TestResponse>(
    await runOfficialTest({
      sub: subredditName,
      dateKey,
      userId,
      layout: req.layout,
      now: Date.now(),
    })
  );
});
