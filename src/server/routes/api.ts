import { Hono } from 'hono';
import type { ApiError } from '../../shared/api';

export const api = new Hono();

const fail = (message: string): ApiError => ({ status: 'error', message });

api.onError((error, c) => {
  console.error(`API error on ${c.req.method} ${c.req.path}:`, error);
  return c.json(fail('Something went wrong. Please try again.'), 500);
});
