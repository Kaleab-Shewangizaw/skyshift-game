import type { GameId } from './games.ts';

// ---------------------------------------------------------------------------
// Player input (what the client submits; the server recomputes everything).
// ---------------------------------------------------------------------------

/** Outclimb: when each piece was dropped, integer ms since the run began. */
export type OutclimbInput = { game: 'outclimb'; dropTimes: number[] };

export type GameInput = OutclimbInput;

// ---------------------------------------------------------------------------
// Results (computed by the server; each player's best of the day is kept).
// ---------------------------------------------------------------------------

export type OutclimbResult = {
  game: 'outclimb';
  dropTimes: number[];
  /** Always 'caught' now (the run is endless); 'survived' is from old runs. */
  outcome: 'survived' | 'caught';
  /** Pip's final height, metres. */
  height: number;
  /** Height plus the combo bonus, metres. */
  score: number;
  bestCombo: number;
  /** Pieces still on the tower at the end. */
  standing: number;
  dropped: number;
};

export type GameResult = OutclimbResult;

export type Attempt = {
  username: string;
  at: number;
  /** Leaderboard score (score in cm). */
  score: number;
  result: GameResult;
};

// ---------------------------------------------------------------------------
// Day summaries: the day's top towers (sent before and after playing).
// ---------------------------------------------------------------------------

export type Standing = {
  /** 1-based; ties share a rank. */
  rank: number;
  players: number;
  /** Share of other players with a strictly lower score, 0..100. */
  beatPct: number;
};

export type Tower = { username: string; height: number; score: number };

export type OutclimbSummary = {
  game: 'outclimb';
  players: number;
  /** Tallest first, at most 10. */
  top: Tower[];
};

export type DaySummary = OutclimbSummary;

export type Streak = { current: number; best: number };

/** GET /api/state */
export type StateResponse = {
  game: GameId;
  /** The post's day. */
  dateKey: string;
  /** The server's current UTC day. */
  today: string;
  /** Past days are read-only. */
  isToday: boolean;
  /** Today's post for this game, when this post is an older one. */
  todayPostUrl: string | null;
  /** null when logged out. */
  username: string | null;
  /** The viewer's best official run today (their leaderboard score). */
  attempt: Attempt | null;
  /** Official runs the viewer can still start today (0 on past days). */
  runsLeft: number;
  standing: Standing | null;
  summary: DaySummary | null;
  streak: Streak;
  /** Whether the viewer already joined through the prompt. */
  joined: boolean;
  /** Whether the viewer already shared their current best. */
  shared: boolean;
};

/** POST /api/start: uses up one of today's official runs. */
export type StartResponse =
  | { ok: true; state: StateResponse }
  | { ok: false; reason: string; state: StateResponse | null };

/** POST /api/submit */
export type SubmitRequest = { dateKey: string; input: GameInput };
export type SubmitResponse =
  | {
      ok: true;
      state: StateResponse;
      /** This run, as the server scored it. */
      result: GameResult;
      /** It beat the viewer's earlier best today (or was the first). */
      newBest: boolean;
    }
  | { ok: false; reason: string; state: StateResponse | null };

/** POST /api/share and POST /api/join */
export type ActionResponse = { ok: boolean; message: string };

/** Non-2xx responses: malformed request, missing context, server error. */
export type ApiError = {
  status: 'error';
  message: string;
};
