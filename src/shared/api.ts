import type { GameId } from './games.ts';

// ---------------------------------------------------------------------------
// Player input (what the client submits; the server recomputes everything).
// ---------------------------------------------------------------------------

/** One Spark: the cell index (y * size + x) the player lit. */
export type OneSparkInput = { game: 'onespark'; tap: number };

/** Tall Order: one entry per dropped piece, in order. */
export type Placement = {
  /** Drop position in metres, a multiple of 0.05. */
  x: number;
  /** Quarter turns, 0..3. */
  rot: number;
};
export type TallOrderInput = {
  game: 'tallorder';
  placements: Placement[];
  /** The height the client measured. Only used if the server can't replay. */
  claimedHeight: number;
};

export type GameInput = OneSparkInput | TallOrderInput;

// ---------------------------------------------------------------------------
// Results (computed by the server, stored once per user per day).
// ---------------------------------------------------------------------------

export type OneSparkResult = {
  game: 'onespark';
  tap: number;
  percent: number;
  triggered: number;
  total: number;
};

/** A settled piece, for drawing ghost towers. Angle in radians. */
export type Pose = { kind: number; x: number; y: number; a: number };

export type TallOrderResult = {
  game: 'tallorder';
  placements: Placement[];
  /** Metres, one decimal. */
  height: number;
  /** Pieces still on the tower at the end. */
  onTower: number;
  dropped: number;
  poses: Pose[];
  /** false when the server couldn't replay and accepted the client's height. */
  verified: boolean;
};

export type GameResult = OneSparkResult | TallOrderResult;

export type Attempt = {
  username: string;
  at: number;
  /** Leaderboard score (percent, or height in cm). */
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

export type OneSparkSummary = {
  game: 'onespark';
  players: number;
  /** Best percent anyone has found today. */
  best: number;
  /** Official taps per cell index. */
  heat: number[];
};

export type Tower = { username: string; height: number; poses: Pose[] };

export type TallOrderSummary = {
  game: 'tallorder';
  players: number;
  /** Tallest first, at most 10. */
  top: Tower[];
};

export type DaySummary = OneSparkSummary | TallOrderSummary;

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
