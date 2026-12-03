// Every PERFECT fights back, and each one with a different move, so a combo
// keeps surprising: the first few climb a ladder (a wrench, a slingshot, a
// drop kick, a wrecking ball, a rocket, an anvil), then it's a surprise pick
// among the big ones. Purely visual: the sim decides how far the alien is
// knocked back; a move only decides how that looks and sounds.

export type MoveKind =
  'wrench' | 'slingshot' | 'dropkick' | 'wreckingball' | 'rocket' | 'anvil';

type MoveInfo = {
  /** The word under "PERFECT!". */
  label: string;
  /** From launch to hitting the alien, s. */
  hitS: number;
  /** How long it stays on screen in all, s. */
  lifeS: number;
};

export const MOVES: Record<MoveKind, MoveInfo> = {
  wrench: { label: 'WRENCH!', hitS: 0.42, lifeS: 0.42 },
  slingshot: { label: 'SLINGSHOT!', hitS: 0.22, lifeS: 0.22 },
  dropkick: { label: 'DROP KICK!', hitS: 0.28, lifeS: 0.28 },
  wreckingball: { label: 'WRECKING BALL!', hitS: 0.6, lifeS: 1.2 },
  rocket: { label: 'ROCKET!', hitS: 0.5, lifeS: 0.5 },
  anvil: { label: 'ANVIL!', hitS: 0.45, lifeS: 1.2 },
};

/** The fixed opening: combo 1, 2, 3... */
const LADDER: readonly MoveKind[] = [
  'wrench',
  'slingshot',
  'dropkick',
  'wreckingball',
  'rocket',
  'anvil',
];
/** After the ladder, a surprise pick among these. */
const BIG: readonly MoveKind[] = [
  'dropkick',
  'wreckingball',
  'rocket',
  'anvil',
  'slingshot',
];

/** A small, stable hash: the same drop always picks the same surprise. */
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** The move for a PERFECT at this combo count, on drop `index`. */
export const moveFor = (combo: number, index: number): MoveKind => {
  // Every fifth in a row (a life, a grapple burst) is the big one.
  if (combo % 5 === 0) return 'rocket';
  const ladder = LADDER[combo - 1];
  if (ladder) return ladder;
  const prev = combo - 1 >= 1 ? moveFor(combo - 1, index - 1) : null;
  // Never the same move twice in a row (the next fifth is a rocket).
  const next = (combo + 1) % 5 === 0 ? 'rocket' : null;
  let i = hash(index) % BIG.length;
  while (BIG[i] === prev || BIG[i] === next) i = (i + 1) % BIG.length;
  return BIG[i]!;
};

type Point = { x: number; y: number };

/** Where a flying move is drawn, k = seconds since launch / its hitS. */
export type MovePose = {
  x: number;
  y: number;
  /** Rotation about the view axis, radians. */
  rot: number;
  /** For the wrecking ball: where its chain hangs from. */
  pivot?: Point;
};

/**
 * The pose of a move in flight from `from` (Pip) to `to` (the alien), at
 * k = 0..1 before the hit and past 1 after it.
 */
export const movePose = (
  kind: MoveKind,
  k: number,
  from: Point,
  to: Point
): MovePose => {
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  switch (kind) {
    case 'wrench': {
      // A lobbed, spinning throw.
      const t = Math.min(1, k);
      return {
        x: lerp(from.x, to.x, t),
        y: lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * 1.4,
        rot: t * 20,
      };
    }
    case 'slingshot': {
      const t = Math.min(1, k);
      return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), rot: 0 };
    }
    case 'rocket': {
      // Up out of the launcher first, then it dives onto the alien.
      const at = (t: number) => ({
        x: lerp(from.x + 0.6, to.x, t),
        y: lerp(from.y, to.y, t) + Math.sin(t * Math.PI) * 1.8,
      });
      const t = Math.min(1, k);
      const p = at(t);
      // Nose along the path.
      const q = at(Math.min(1, t + 0.02));
      const r = t >= 1 ? at(0.98) : p;
      const rot =
        t >= 1
          ? Math.atan2(p.y - r.y, p.x - r.x)
          : Math.atan2(q.y - p.y, q.x - p.x);
      return { x: p.x, y: p.y, rot: rot - Math.PI / 2 };
    }
    case 'anvil': {
      // Falls from the sky; after the hit it tumbles off and down.
      const drop = 8;
      if (k <= 1)
        return { x: to.x, y: to.y + 0.35 + drop * (1 - k * k), rot: 0 };
      const s = k - 1;
      return {
        x: to.x + s * 1.2,
        y: to.y + 0.35 + s * 1.5 - s * s * 6,
        rot: -s * 3,
      };
    }
    case 'wreckingball': {
      // Swings in on a long chain from the upper left, across the front of
      // the tower, and follows through after the hit.
      const pivot = { x: to.x - 0.4, y: to.y + 7 };
      const len = Math.hypot(to.x - pivot.x, to.y - pivot.y);
      const aHit = Math.atan2(to.x - pivot.x, pivot.y - to.y);
      const a0 = -0.6;
      const a =
        k <= 1
          ? a0 + (aHit - a0) * k * k
          : aHit +
            (aHit - a0) *
              0.3 *
              Math.sin(Math.min(1, (k - 1) * 1.5) * Math.PI * 0.5);
      return {
        x: pivot.x + len * Math.sin(a),
        y: pivot.y - len * Math.cos(a),
        rot: a,
        pivot,
      };
    }
    case 'dropkick':
      // Pip is the move (see the 'dive' state); nothing else is drawn.
      return { x: to.x, y: to.y, rot: 0 };
  }
};
