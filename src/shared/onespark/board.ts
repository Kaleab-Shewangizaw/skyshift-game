import { hashString, makeRng, rngInt, type Rng } from '../rng.ts';
import {
  CELLS,
  DIRS,
  SIZE,
  cellAt,
  cellX,
  cellY,
  solveAll,
  stepDir,
  type Board,
  type Dir,
  type Kind,
  type Piece,
} from './sim.ts';

// Daily boards: a seeded layout, then seeded hill-climbing until a brute-force
// solve of every tap says the board is a good puzzle:
//   best tap >= 80%, mean tap 25-40%, at most 3 taps reach the best.

export const TARGET = {
  minBest: 80,
  meanLow: 25,
  meanHigh: 40,
  maxBestTaps: 3,
  minPieces: 20,
  maxPieces: 34,
} as const;

export type BoardStats = {
  best: number;
  mean: number;
  /** Cells whose tap reaches `best`. */
  bestTaps: number[];
  pieces: number;
};

export const boardStats = (board: Board): BoardStats => {
  const taps = solveAll(board);
  const best = taps.reduce((m, t) => Math.max(m, t.percent), 0);
  const mean = taps.length
    ? taps.reduce((s, t) => s + t.percent, 0) / taps.length
    : 0;
  return {
    best,
    mean,
    bestTaps: taps.filter((t) => t.percent === best).map((t) => t.cell),
    pieces: board.filter((p) => p !== null).length,
  };
};

/** 0 means the board meets every target. */
export const boardLoss = (s: BoardStats): number =>
  Math.max(0, TARGET.minBest - s.best) +
  Math.max(0, TARGET.meanLow - s.mean) +
  Math.max(0, s.mean - TARGET.meanHigh) +
  10 * Math.max(0, s.bestTaps.length - TARGET.maxBestTaps) +
  2 * Math.max(0, TARGET.minPieces - s.pieces) +
  2 * Math.max(0, s.pieces - TARGET.maxPieces);

// ---------------------------------------------------------------------------

const pickDir = (rng: Rng): Dir => DIRS[rngInt(rng, 0, 3)]!;

const LOOSE: readonly (readonly [Kind, number])[] = [
  ['domino', 26],
  ['barrel', 14],
  ['ball', 12],
  ['fuse', 18],
  ['glass', 12],
  ['crate', 10],
];

const randomPiece = (rng: Rng): Piece => {
  const total = LOOSE.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [kind, w] of LOOSE) {
    r -= w;
    if (r < 0) return { kind, dir: pickDir(rng) };
  }
  return { kind: 'crate', dir: 0 };
};

const emptyCell = (board: (Piece | null)[], rng: Rng): number | null => {
  for (let tries = 0; tries < 40; tries++) {
    const c = rngInt(rng, 0, CELLS - 1);
    if (!board[c]) return c;
  }
  return null;
};

/** Hand-made-looking starting point: lines of dominoes, fuse paths, extras. */
const seedLayout = (rng: Rng): (Piece | null)[] => {
  const b: (Piece | null)[] = Array.from({ length: CELLS }, () => null);
  const lines = rngInt(rng, 2, 3);
  for (let i = 0; i < lines; i++) {
    const dir = pickDir(rng);
    const [dx, dy] = stepDir(dir);
    let c = emptyCell(b, rng);
    for (let n = rngInt(rng, 2, 4); n > 0 && c !== null && !b[c]; n--) {
      b[c] = { kind: 'domino', dir };
      c = cellAt(cellX(c) + dx, cellY(c) + dy);
    }
  }
  const fuses = rngInt(rng, 1, 2);
  for (let i = 0; i < fuses; i++) {
    let c = emptyCell(b, rng);
    for (let n = rngInt(rng, 3, 6); n > 0 && c !== null; n--) {
      if (!b[c]) b[c] = { kind: 'fuse', dir: 0 };
      const [dx, dy] = stepDir(pickDir(rng));
      c = cellAt(cellX(c) + dx, cellY(c) + dy);
    }
  }
  const extras: [Kind, number, number][] = [
    ['barrel', 2, 3],
    ['ball', 1, 2],
    ['glass', 2, 3],
    ['crate', 3, 5],
  ];
  for (const [kind, lo, hi] of extras)
    for (let n = rngInt(rng, lo, hi); n > 0; n--) {
      const c = emptyCell(b, rng);
      if (c !== null) b[c] = { kind, dir: pickDir(rng) };
    }
  return b;
};

const mutate = (board: readonly (Piece | null)[], rng: Rng) => {
  const b = [...board];
  const c = rngInt(rng, 0, CELLS - 1);
  const roll = rng();
  const p = b[c];
  if (roll < 0.3 && p && (p.kind === 'domino' || p.kind === 'ball')) {
    b[c] = { kind: p.kind, dir: pickDir(rng) };
  } else if (roll < 0.55) {
    const o = rngInt(rng, 0, CELLS - 1);
    b[c] = b[o] ?? null;
    b[o] = p ?? null;
  } else if (roll < 0.75) {
    b[c] = null;
  } else {
    b[c] = randomPiece(rng);
  }
  return b;
};

const ROUNDS = 40;
const STEPS_PER_ROUND = 400;

export type Generated = { board: Board; stats: BoardStats; round: number };

/**
 * Today's board. Deterministic: the same dateKey always gives the same board.
 * Falls back to the best board found if no round hits every target (the
 * determinism test checks that this doesn't happen in practice).
 */
export const generateDetailed = (dateKey: string): Generated => {
  let fallback: Generated | null = null;
  let fallbackLoss = Infinity;
  for (let round = 0; round < ROUNDS; round++) {
    const rng = makeRng(hashString(`onespark:${dateKey}:${round}`));
    let board = seedLayout(rng);
    let stats = boardStats(board);
    let loss = boardLoss(stats);
    for (let i = 0; i < STEPS_PER_ROUND && loss > 0; i++) {
      const next = mutate(board, rng);
      const nextStats = boardStats(next);
      const nextLoss = boardLoss(nextStats);
      if (nextLoss <= loss) {
        board = next;
        stats = nextStats;
        loss = nextLoss;
      }
    }
    if (loss === 0) return { board, stats, round };
    if (loss < fallbackLoss) {
      fallbackLoss = loss;
      fallback = { board, stats, round };
    }
  }
  return fallback!;
};

const cache = new Map<string, Board>();

export const generateBoard = (dateKey: string): Board => {
  let b = cache.get(dateKey);
  if (!b) {
    b = generateDetailed(dateKey).board;
    if (cache.size > 8) cache.clear();
    cache.set(dateKey, b);
  }
  return b;
};

// ---------------------------------------------------------------------------
// Text boards for tests and debugging.
//   .  empty      C crate     G glass    F fuse    B barrel
//   D^ D> Dv D<  dominoes     O^ O> Ov O<  balls
// Cells are separated by spaces, one row per string.
// ---------------------------------------------------------------------------

const ARROWS: Record<string, Dir> = { '^': 0, '>': 1, v: 2, '<': 3 };
const LETTERS: Record<string, Kind> = {
  D: 'domino',
  B: 'barrel',
  O: 'ball',
  F: 'fuse',
  C: 'crate',
  G: 'glass',
};

/** Rows may be shorter than 7 cells / fewer than 7 rows; the rest is empty. */
export const parseBoard = (rows: readonly string[]): Board => {
  const b: (Piece | null)[] = Array.from({ length: CELLS }, () => null);
  rows.forEach((row, y) =>
    row
      .trim()
      .split(/\s+/)
      .forEach((tok, x) => {
        const kind = LETTERS[tok[0] ?? ''];
        const cell = cellAt(x, y);
        if (!kind || cell === null) return;
        b[cell] = { kind, dir: ARROWS[tok[1] ?? ''] ?? 0 };
      })
  );
  return b;
};

export const formatBoard = (board: Board): string[] =>
  Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => {
      const p = board[y * SIZE + x];
      if (!p) return '. ';
      const letter =
        Object.keys(LETTERS).find((k) => LETTERS[k] === p.kind) ?? '?';
      const dirty = p.kind === 'domino' || p.kind === 'ball';
      return letter + (dirty ? '^>v<'[p.dir] : ' ');
    }).join(' ')
  );
