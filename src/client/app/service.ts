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
import { dayStars } from '../../shared/outclimb/bots';
import { dailyConfig } from '../../shared/outclimb/daily';

export type Service = {
  state(): Promise<StateResponse>;
  submit(req: SubmitRequest): Promise<SubmitResponse>;
  share(): Promise<ActionResponse>;
  join(): Promise<ActionResponse>;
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

/**
 * Local mode's leaderboard: you, plus three made-up rivals near the day's
 * star targets so the board and the high-score mark have something to show.
 */
const localSummary = (
  result: GameResult | null,
  game: GameId,
  dateKey: string
): DaySummary => {
  const [one, two, three] = dayStars(dateKey, dailyConfig(dateKey));
  const rivals = [
    { username: 'demo_ace', score: three * 0.97 },
    { username: 'demo_climber', score: two },
    { username: 'demo_rookie', score: one * 0.9 },
  ].map((r) => ({ ...r, height: r.score * 0.9 }));
  const mine =
    result?.game === 'outclimb'
      ? [{ username: 'you', height: result.height, score: result.score }]
      : [];
  const top = [...rivals, ...mine].sort((a, b) => b.score - a.score);
  return { game, players: top.length, top };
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
      summary: localSummary(attempt?.result ?? null, game, dateKey),
      streak: attempt ? { current: 1, best: 1 } : { current: 0, best: 0 },
      joined,
      shared,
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
    reset() {
      try {
        localStorage.removeItem(storeKey(game, dateKey));
      } catch {
        // Nothing stored.
      }
    },
  };
};
