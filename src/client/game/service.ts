import type {
  ApiError,
  Attempt,
  StateResponse,
  TestRequest,
  TestResponse,
} from '../../shared/api';
import { utcDateKey } from '../../shared/challenge';
import { dailyConfig } from '../../shared/daily';
import { layoutProblem, simulate, type SimPiece } from '../../shared/sim';
import {
  parseAttemptJson,
  parseLayout,
  parseStateResponse,
  parseTestResponse,
} from '../../shared/validate';

export type GameService = {
  load(): Promise<StateResponse>;
  /** Today's official quake test. The server reruns the sim; one per day. */
  test(dateKey: string, layout: readonly SimPiece[]): Promise<TestResponse>;
};

// ---------------------------------------------------------------------------
// Server-backed service: the real game.
// ---------------------------------------------------------------------------

const isApiError = (v: unknown): v is ApiError =>
  typeof v === 'object' &&
  v !== null &&
  'status' in v &&
  v.status === 'error' &&
  'message' in v;

/** Fetch and validate. Throws with a player-friendly message on any failure. */
const request = async <T>(
  path: string,
  parse: (v: unknown) => T | null,
  init?: RequestInit
): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error(
      "Can't reach the site. Check your connection and try again."
    );
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(
      isApiError(body) && typeof body.message === 'string'
        ? body.message
        : `The site said no (${res.status}).`
    );
  const parsed = parse(body);
  if (!parsed)
    throw new Error('The site sent back something unexpected. Try reloading.');
  return parsed;
};

export const createServerService = (): GameService => ({
  load: () => request('/api/state', parseStateResponse),
  test: (dateKey, layout) => {
    const body: TestRequest = { dateKey, layout: [...layout] };
    return request('/api/test', parseTestResponse, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
});

// ---------------------------------------------------------------------------
// Local, single-browser implementation for UI work without the Devvit server.
// Enabled only when built with VITE_LOCAL_DEMO=1 (`npm run play`).
// ---------------------------------------------------------------------------

const attemptKey = (dateKey: string) => `skyshift:local:attempt:${dateKey}`;

export const createLocalService = () => {
  const dateKey = utcDateKey();
  const readAttempt = (): Attempt | null => {
    try {
      return parseAttemptJson(localStorage.getItem(attemptKey(dateKey)));
    } catch {
      return null;
    }
  };
  const service = {
    async load(): Promise<StateResponse> {
      return { dateKey, username: 'you', attempt: readAttempt() };
    },
    async test(
      day: string,
      layout: readonly SimPiece[]
    ): Promise<TestResponse> {
      const had = readAttempt();
      if (had)
        return {
          ok: false,
          reason: 'You already ran today’s test.',
          attempt: had,
        };
      const config = dailyConfig(day);
      const problem = layoutProblem(layout, config);
      if (problem) return { ok: false, reason: problem, attempt: null };
      const r = simulate(layout, config);
      const attempt: Attempt = {
        layout: [...layout],
        score: r.score,
        budgetLeft: r.budgetLeft,
        failureFloor: r.failureFloor,
        cost: r.cost,
        at: Date.now(),
      };
      try {
        localStorage.setItem(attemptKey(dateKey), JSON.stringify(attempt));
      } catch {
        // Storage blocked: the result just won't persist.
      }
      return { ok: true, attempt };
    },
    /** Dev only: forget today's attempt. */
    reset() {
      try {
        localStorage.removeItem(attemptKey(dateKey));
      } catch {
        // Nothing stored.
      }
    },
  };
  return service;
};

export type LocalService = ReturnType<typeof createLocalService>;

// ---------------------------------------------------------------------------
// The tower in progress, kept in this browser until it's tested.
// ---------------------------------------------------------------------------

const draftKey = (dateKey: string) => `skyshift:draft:${dateKey}`;

export const loadDraft = (dateKey: string): SimPiece[] => {
  try {
    const raw = localStorage.getItem(draftKey(dateKey));
    return (raw ? parseLayout(JSON.parse(raw)) : null) ?? [];
  } catch {
    return [];
  }
};

export const saveDraft = (dateKey: string, layout: readonly SimPiece[]) => {
  try {
    localStorage.setItem(draftKey(dateKey), JSON.stringify(layout));
  } catch {
    // Storage blocked: the draft just won't survive a reload.
  }
};
