import type { GameId } from './games.ts';

// ---------------------------------------------------------------------------
// Player input (what the client submits; the server recomputes everything).
// ---------------------------------------------------------------------------

/** Outclimb: when each piece was dropped, integer ms since the run began. */
export type OutclimbInput = { game: 'outclimb'; dropTimes: number[] };

export type GameInput = OutclimbInput;

// ---------------------------------------------------------------------------
// Results (computed by the server, stored once per user per day).
// ---------------------------------------------------------------------------

export type OutclimbResult = {
  game: 'outclimb';
  dropTimes: number[];
  /** Survived all the pieces, or caught by the flood. */
  outcome: 'survived' | 'caught';
  /** Pip's final height, metres. */
  height: number;
  /** Height, plus combo and survival bonuses if Pip survived, metres. */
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
// Day summaries (only sent once the viewer has played, or for past days).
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
  attempt: Attempt | null;
  standing: Standing | null;
  summary: DaySummary | null;
  streak: Streak;
  /** Whether the viewer already joined through the prompt. */
  joined: boolean;
  /** Whether the viewer has seen the intro (shown once per user). */
  seenIntro: boolean;
  shared: boolean;
};

/** POST /api/submit */
export type SubmitRequest = { dateKey: string; input: GameInput };
export type SubmitResponse =
  | { ok: true; state: StateResponse }
  | { ok: false; reason: string; state: StateResponse | null };

/** POST /api/share and POST /api/join */
export type ActionResponse = { ok: boolean; message: string };

/** Non-2xx responses: malformed request, missing context, server error. */
export type ApiError = {
  status: 'error';
  message: string;
};
