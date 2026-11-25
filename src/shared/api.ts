import type { PieceSpec } from './structure.ts';
import type {
  Action,
  Contribution,
  ShiftKind,
  TowerState,
} from './rules.ts';

/** GET /api/state */
export type StateResponse = {
  /** The server's current UTC day. The client derives the challenge from it. */
  dateKey: string;
  tower: TowerState;
  /** This player's shift today, if they already took one. */
  myShift: Contribution | null;
  /** null when the viewer is logged out. */
  username: string | null;
};

/** POST /api/shift body. `dateKey` is the day the client was looking at. */
export type ShiftRequest = {
  dateKey: string;
  action: Action;
  /** What this builder asks the next one to do. */
  ask: ShiftKind | null;
};

/**
 * Game-level outcomes come back with HTTP 200. `ok: false` is a friendly
 * rejection (already shifted, new day started, nothing to brace...), and
 * always carries fresh state so the client can resync.
 */
export type ShiftResponse =
  | { ok: true; state: StateResponse; floorIndex: number }
  | { ok: false; reason: string; state: StateResponse };

/** Building is unlimited; the answer always carries fresh state. */
export type BuildResponse =
  | { ok: true; state: StateResponse }
  | { ok: false; reason: string; state: StateResponse };

/** POST /api/build body: place a piece, or take down your own piece by its slot. */
export type BuildRequest =
  | { dateKey: string; op: 'place'; piece: PieceSpec }
  | { dateKey: string; op: 'remove'; slot: string };

/** Non-2xx responses: malformed request, missing context, server busy. */
export type ApiError = {
  status: 'error';
  message: string;
};
