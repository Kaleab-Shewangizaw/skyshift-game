import { applyPlace, applyRemove } from '../../shared/rules';
import type { PieceSpec } from '../../shared/structure';
import type { GameView } from './service';

/** One piece going in or coming out of today's build. */
export type PieceChange = {
  by: string;
  place: PieceSpec | null;
  remove: string | null;
};

/**
 * Apply a piece change to the view with the shared rules, exactly as the
 * server did. Used for other players' changes arriving over realtime, and
 * for our own taps before the server answers. Returns null if the rules say
 * no here (our view is out of date): the caller then reloads.
 */
export const applyPieceChange = (
  v: GameView,
  ch: PieceChange,
  at = Date.now()
): GameView | null => {
  const r = ch.place
    ? applyPlace(v.tower, ch.place, ch.by, at)
    : ch.remove
      ? applyRemove(v.tower, ch.remove, ch.by, at)
      : null;
  return r && !('error' in r) ? { ...v, tower: r.state } : null;
};
