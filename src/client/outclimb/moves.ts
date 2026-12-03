// Every PERFECT fights back, and each one with a different move, so every
// good drop surprises: the run's 1st PERFECT is a wrench, the 2nd a
// slingshot, the 3rd a drop kick, the 4th a wrecking ball, then an anvil,
// and after that a surprise pick that never repeats. Every 5th in a row (a
// life, a grapple burst) is the rocket. A NICE (close, not PERFECT) throws
// something silly that just bounces off. Purely visual: the sim decides how
// far the alien is knocked back; a move only decides how that looks.

/** Moves that knock the alien back (on a PERFECT). */
export type PowerMove =
  'wrench' | 'slingshot' | 'dropkick' | 'wreckingball' | 'rocket' | 'anvil';
/** Silly throws on a NICE: they do nothing but make you smile. */
export type FunMove = 'duck' | 'pie' | 'plane' | 'balloon';
export type MoveKind = PowerMove | FunMove;

type MoveInfo = {
  /** The word under "PERFECT!" (or "NICE!"). */
  label: string;
  /** From launch to hitting the alien, s. */
  hitS: number;
  /** How long it stays on screen in all, s. */
  lifeS: number;
};

export const MOVES: Record<MoveKind, MoveInfo> = {
  wrench: { label: 'WRENCH!', hitS: 0.42, lifeS: 0.42 },
  slingshot: { label: 'SLINGSHOT!', hitS: 0.22, lifeS: 0.22 },
  dropkick: { label: 'DROP KICK!', hitS: 0.6, lifeS: 0.6 },
  wreckingball: { label: 'WRECKING BALL!', hitS: 0.6, lifeS: 1.2 },
  rocket: { label: 'ROCKET!', hitS: 0.5, lifeS: 0.5 },
  anvil: { label: 'ANVIL!', hitS: 0.45, lifeS: 1.2 },
  duck: { label: 'rubber duck', hitS: 0.55, lifeS: 1.3 },
  pie: { label: 'cream pie', hitS: 0.5, lifeS: 0.5 },
  plane: { label: 'paper plane', hitS: 0.8, lifeS: 1.4 },
  balloon: { label: 'water balloon', hitS: 0.5, lifeS: 0.5 },
};

export const isFun = (kind: MoveKind): kind is FunMove =>
  kind === 'duck' || kind === 'pie' || kind === 'plane' || kind === 'balloon';

/** The run's first PERFECTs, in order. */
const OPENING: readonly PowerMove[] = [
  'wrench',
  'slingshot',
  'dropkick',
  'wreckingball',
  'anvil',
];
/** After the opening, a surprise pick among these. */
const SURPRISE: readonly PowerMove[] = [
  'wrench',
  'slingshot',
  'dropkick',
  'wreckingball',
  'anvil',
];
const FUN: readonly FunMove[] = ['duck', 'pie', 'plane', 'balloon'];

/** A small, stable hash: the same run always picks the same surprises. */
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/**
 * The move for the run's `nth` PERFECT (1 = the first), at this combo, after
 * `prev` (the last move, so it never repeats back to back).
 */
export const perfectMove = (
  nth: number,
  combo: number,
  prev: MoveKind | null
): PowerMove => {
  // Every 5th in a row (a life, a grapple burst) is the big one.
  if (combo > 0 && combo % 5 === 0) return 'rocket';
  const opening = OPENING[nth - 1];
  if (opening && opening !== prev) return opening;
  let i = hash(nth) % SURPRISE.length;
  while (SURPRISE[i] === prev) i = (i + 1) % SURPRISE.length;
  return SURPRISE[i]!;
};

/** The silly throw for the run's `nth` NICE. */
export const funMove = (nth: number): FunMove => FUN[(nth - 1) % FUN.length]!;

export type Point = { x: number; y: number };

/**
 * Pip's DROP KICK swing on a line from the crane's boom tip, Spider-Man
 * style: from `start` out in a wide arc and in to `end`, the line paying out
 * or reeling in on the way. u = 0..1. Returns where Pip is and the line's
 * angle from straight down (positive = Pip out to the right).
 */
export const swingPoint = (
  u: number,
  pivot: Point,
  start: Point,
  end: Point,
  /** How far the arc swings out past a straight line, radians. */
  bulge = 0.55
): Point & { angle: number } => {
  const angleOf = (p: Point) => Math.atan2(p.x - pivot.x, pivot.y - p.y);
  const r0 = Math.hypot(start.x - pivot.x, start.y - pivot.y);
  const r1 = Math.hypot(end.x - pivot.x, end.y - pivot.y);
  const e = u * u * (3 - 2 * u);
  const angle =
    angleOf(start) +
    (angleOf(end) - angleOf(start)) * e +
    Math.sin(u * Math.PI) * bulge;
  const r = r0 + (r1 - r0) * e;
  return {
    x: pivot.x + r * Math.sin(angle),
    y: pivot.y - r * Math.cos(angle),
    angle,
  };
};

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
  to: Point,
  /** The crane's boom tip: the wrecking ball hangs from it. */
  crane: Point = { x: to.x - 0.4, y: to.y + 7 }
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
      // Hangs from the crane's boom tip on a long chain: swings in from
      // the left, across the front of the tower, and follows through.
      const pivot = crane;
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
    case 'duck':
    case 'balloon':
    case 'pie': {
      // A lob; the duck bounces off afterwards, the others go splat.
      if (k <= 1)
        return {
          x: lerp(from.x, to.x, k),
          y: lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * 1.6,
          rot: kind === 'pie' ? 0 : k * 6,
        };
      const s = k - 1;
      return {
        x: to.x + s * 1.5,
        y: to.y + s * 2.4 - s * s * 5,
        rot: 6 + s * 10,
      };
    }
    case 'plane': {
      // Glides in, wobbling; bumps the alien's head, then drifts away.
      if (k <= 1) {
        const x = lerp(from.x - 0.5, to.x, k);
        const y = lerp(from.y + 1.2, to.y + 0.3, k) + Math.sin(k * 9) * 0.25;
        return { x, y, rot: -0.4 + Math.cos(k * 9) * 0.3 };
      }
      const s = k - 1;
      return { x: to.x + s * 0.6, y: to.y + 0.3 - s * 1.2, rot: -1 - s * 2 };
    }
    case 'dropkick':
      // Pip is the move (see the 'dive' state); nothing else is drawn.
      return { x: to.x, y: to.y, rot: 0 };
  }
};
