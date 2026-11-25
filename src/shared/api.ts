import type { SimPiece } from './sim.ts';

/** One player's official quake test for a day. Stored once, never overwritten. */
export type Attempt = {
  layout: SimPiece[];
  score: number;
  budgetLeft: number;
  failureFloor: number | null;
  cost: number;
  at: number;
};

/** GET /api/state */
export type StateResponse = {
  /** The server's current UTC day; the client derives the day's quake from it. */
  dateKey: string;
  /** null when the viewer is logged out. */
  username: string | null;
  /** Today's official test, if this player already ran it. */
  attempt: Attempt | null;
};

/** POST /api/test: run today's official test on this tower. */
export type TestRequest = { dateKey: string; layout: SimPiece[] };

/**
 * `ok: false` is a friendly refusal (already tested today, new day started,
 * logged out); it carries the stored attempt when there is one.
 */
export type TestResponse =
  | { ok: true; attempt: Attempt }
  | { ok: false; reason: string; attempt: Attempt | null };

/** Non-2xx responses: malformed request, missing context, server error. */
export type ApiError = {
  status: 'error';
  message: string;
};
