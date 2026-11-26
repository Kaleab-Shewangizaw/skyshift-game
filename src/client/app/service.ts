import type {
  ActionResponse,
  ApiError,
  Attempt,
  DaySummary,
  GameResult,
  StateResponse,
  SubmitRequest,
  SubmitResponse,
} from '../../shared/api';
import { isDateKey, utcDateKey } from '../../shared/day';
import { isGameId, type GameId } from '../../shared/games';
import { scoreInput } from '../../shared/scoring';

export type Service = {
  state(): Promise<StateResponse>;
  submit(req: SubmitRequest): Promise<SubmitResponse>;
  share(): Promise<ActionResponse>;
  join(): Promise<ActionResponse>;
  /** Remember that the intro was seen. */
  introSeen(): Promise<ActionResponse>;
};

// ---------------------------------------------------------------------------
// The real backend.
// ---------------------------------------------------------------------------

const isApiError = (v: unknown): v is ApiError =>
  typeof v === 'object' &&
  v !== null &&
  'status' in v &&
  v.status === 'error' &&
  'message' in v &&
  typeof v.message === 'string';

/** Our own server's JSON; throws a player-friendly message on failure. */
const request = async <T>(path: string, body?: unknown): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(
      path,
      body === undefined
        ? undefined
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
    );
  } catch {
    throw new Error("Can't reach the server. Check your connection.");
  }
  const text = await res.text().catch(() => '');
  let data: T | null;
  try {
    // Our own server's response: JSON.parse's result is taken at face value.
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err: unknown = data;
    throw new Error(
      isApiError(err) ? err.message : `The server said no (${res.status}).`
    );
  }
  if (data === null) throw new Error('The server sent back nothing.');
  return data;
};

export const createServerService = (): Service => ({
  state: () => request('/api/state'),
  submit: (req) => request('/api/submit', req),
  share: () => request('/api/share', {}),
  join: () => request('/api/join', {}),
  introSeen: () => request('/api/intro-seen', {}),
});

// ---------------------------------------------------------------------------
// Local play mode (`npm run play`): one browser, localStorage, same scoring.
// Pick the day with ?date=2026-11-24.
// ---------------------------------------------------------------------------

const params = () => new URLSearchParams(globalThis.location?.search ?? '');

export const localGame = (): GameId => {
  const g = params().get('game');
  return isGameId(g) ? g : 'outclimb';
};

const localDate = (): string => {
  const d = params().get('date');
  return isDateKey(d) ? d : utcDateKey();
};

const INTRO_KEY = 'outclimb:local:intro';
const readIntro = (): boolean => {
  try {
    return localStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return false;
  }
};

const storeKey = (game: GameId, dateKey: string) =>
  `bakeoff:local:${game}:${dateKey}`;

const readLocal = (game: GameId, dateKey: string): Attempt | null => {
  try {
    const raw = localStorage.getItem(storeKey(game, dateKey));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    return isLocalAttempt(v) ? v : null;
  } catch {
    return null;
  }
};

const isLocalAttempt = (v: unknown): v is Attempt =>
  typeof v === 'object' &&
  v !== null &&
  'score' in v &&
  'result' in v &&
  typeof v.result === 'object' &&
  v.result !== null &&
  'game' in v.result;

const localSummary = (result: GameResult | null, game: GameId): DaySummary => {
  return {
    game,
    players: result ? 1 : 0,
    top:
      result?.game === 'outclimb'
        ? [{ username: 'you', height: result.height, score: result.score }]
        : [],
  };
};

export const createLocalService = (): Service & { reset(): void } => {
  const game = localGame();
  const dateKey = localDate();
  const today = utcDateKey();
  let shared = false;
  let joined = false;
  const state = (): StateResponse => {
    const attempt = readLocal(game, dateKey);
    const isToday = dateKey === today;
    return {
      game,
      dateKey,
      today,
      isToday,
      todayPostUrl: isToday ? null : `?game=${game}`,
      username: 'you',
      attempt,
      standing: attempt ? { rank: 1, players: 1, beatPct: 100 } : null,
      summary:
        attempt || !isToday
          ? localSummary(attempt?.result ?? null, game)
          : null,
      streak: attempt ? { current: 1, best: 1 } : { current: 0, best: 0 },
      joined,
      shared,
      seenIntro: readIntro(),
    };
  };
  return {
    state: async () => state(),
    async submit(req) {
      if (readLocal(game, dateKey))
        return { ok: false, reason: 'Already played today.', state: state() };
      if (dateKey !== today)
        return { ok: false, reason: 'This day is over.', state: state() };
      const scored = await scoreInput(req.dateKey, req.input);
      if (!scored.ok)
        return { ok: false, reason: scored.reason, state: state() };
      const attempt: Attempt = {
        username: 'you',
        at: Date.now(),
        score: scored.score,
        result: scored.result,
      };
      try {
        localStorage.setItem(storeKey(game, dateKey), JSON.stringify(attempt));
      } catch {
        // Storage blocked: the result won't persist.
      }
      return { ok: true, state: state() };
    },
    async share() {
      shared = true;
      return { ok: true, message: '(local mode) Would comment as you.' };
    },
    async join() {
      joined = true;
      return { ok: true, message: '(local mode) Would join the sub.' };
    },
    async introSeen() {
      try {
        localStorage.setItem(INTRO_KEY, '1');
      } catch {
        // Storage blocked: the intro shows again next time.
      }
      return { ok: true, message: '' };
    },
    reset() {
      try {
        localStorage.removeItem(storeKey(game, dateKey));
      } catch {
        // Nothing stored.
      }
    },
  };
};
