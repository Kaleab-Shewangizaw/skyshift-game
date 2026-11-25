import type { PieceSpec } from './structure.ts';
import type { TowerState } from './rules.ts';

/** GET /api/state */
export type StateResponse = {
  /** The server's current UTC day. The client derives the day's blueprint from it. */
  dateKey: string;
  tower: TowerState;
  /** null when the viewer is logged out. */
  username: string | null;
};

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
