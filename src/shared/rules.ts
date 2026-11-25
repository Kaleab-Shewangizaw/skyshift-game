import {
  canPlace,
  canRemove,
  describePiece,
  type Piece,
  type PieceSpec,
} from './structure.ts';

// ---------- State ----------

/** Freeform building: placing or taking down a piece. */
export type ContributionKind = 'place' | 'remove';

/** One line in the site's activity feed. */
export type Contribution = {
  user: string;
  kind: ContributionKind;
  summary: string;
  at: number;
};

export type TowerState = {
  /** Most recent first, capped at RECENT_LIMIT. */
  recent: Contribution[];
  /** Site tiles with a buildable foundation pad ("x,z" keys, in order). */
  pads: string[];
  /** Freeform pieces on the build grid, in the order they were placed. */
  pieces: Piece[];
};

export const RECENT_LIMIT = 12;

export const emptyTower = (): TowerState => ({
  recent: [],
  pads: [],
  pieces: [],
});

// ---------- Freeform building ----------

type Applied = { state: TowerState; summary: string } | { error: string };

const logged = (
  s: TowerState,
  next: Partial<TowerState>,
  entry: Contribution
): TowerState => ({
  ...s,
  ...next,
  recent: [entry, ...s.recent].slice(0, RECENT_LIMIT),
});

/** Place one piece on the build grid. Unlimited. */
export const applyPlace = (
  s: TowerState,
  spec: PieceSpec,
  user: string,
  at: number
): Applied => {
  const check = canPlace(s.pieces, s.pads, spec);
  if (!check.ok) return { error: check.reason };
  const piece: Piece = { ...spec, by: user, at };
  const summary = `placed ${describePiece(spec)}`;
  return {
    summary,
    state: logged(
      s,
      { pieces: [...s.pieces, piece] },
      { user, kind: 'place', summary, at }
    ),
  };
};

/** Take down one of your own pieces, if nothing rests on it. */
export const applyRemove = (
  s: TowerState,
  slot: string,
  user: string,
  at: number
): Applied => {
  const check = canRemove(s.pieces, slot, user);
  if (!check.ok) return { error: check.reason };
  const summary = `took down ${describePiece(check.piece)}`;
  return {
    summary,
    state: logged(
      s,
      { pieces: s.pieces.filter((p) => p !== check.piece) },
      { user, kind: 'remove', summary, at }
    ),
  };
};
