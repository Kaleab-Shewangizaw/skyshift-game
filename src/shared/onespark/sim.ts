// One Spark: a 7×7 board of chain-reaction pieces. You light one piece; the
// sim plays out the chain tick by tick. Pure and deterministic: the server
// reruns it to score every official tap.

export const SIZE = 7;
export const CELLS = SIZE * SIZE;

export const KINDS = [
  'domino',
  'barrel',
  'ball',
  'fuse',
  'crate',
  'glass',
] as const;
export type Kind = (typeof KINDS)[number];

/** Facing: 0 = north (y - 1), 1 = east (x + 1), 2 = south, 3 = west. */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: readonly Dir[] = [0, 1, 2, 3];

/** `dir` matters for dominoes and balls only. */
export type Piece = { kind: Kind; dir: Dir };
export type Board = readonly (Piece | null)[];

const STEP: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const AROUND: readonly (readonly [number, number])[] = [
  ...STEP,
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

export const cellX = (cell: number) => cell % SIZE;
export const cellY = (cell: number) => Math.floor(cell / SIZE);
export const cellAt = (x: number, y: number): number | null =>
  x >= 0 && x < SIZE && y >= 0 && y < SIZE ? y * SIZE + x : null;

export const stepDir = (dir: Dir) => STEP[dir]!;

/**
 * Things that happen, in order. Each piece that goes off produces exactly one
 * event at the tick it was triggered. A ball's event also says where it
 * stopped and when it got there.
 */
export type SimEvent =
  | { t: number; cell: number; kind: 'domino'; dir: Dir }
  | { t: number; cell: number; kind: 'barrel' }
  | { t: number; cell: number; kind: 'fuse' }
  | { t: number; cell: number; kind: 'glass' }
  | {
      t: number;
      cell: number;
      kind: 'ball';
      dir: Dir;
      /** Cell the ball came to rest in. */
      to: number;
      /** Tick it stopped. */
      until: number;
    };

export type SimResult = {
  events: SimEvent[];
  /** Pieces that went off (crates never do). */
  triggered: number;
  /** Pieces that can go off: everything but crates. */
  total: number;
  percent: number;
  /** Last tick anything happened. */
  ticks: number;
};

/** Pieces that count toward the percentage. */
export const countable = (board: Board): number =>
  board.filter((p) => p !== null && p.kind !== 'crate').length;

/** Any non-crate piece can be lit. */
export const isTappable = (board: Board, cell: number): boolean => {
  const p = board[cell];
  return p !== undefined && p !== null && p.kind !== 'crate';
};

// What a cell is like right now, for rolling balls and incoming hits.
const IDLE = 0; // a piece that hasn't gone off (or a crate)
const SOLID = 1; // a fallen domino or a ball at rest: blocks, does nothing
const CLEAR = 2; // empty, or a piece that's gone (exploded, burnt, shattered)

type Job =
  | { type: 'hit'; cell: number; dx: number; dy: number }
  | { type: 'roll'; from: number; at: number; dir: Dir; start: number };

export const simulate = (board: Board, tap: number): SimResult => {
  const total = countable(board);
  if (!isTappable(board, tap))
    return { events: [], triggered: 0, total, percent: 0, ticks: 0 };

  const status: number[] = board.map((p) => (p ? IDLE : CLEAR));
  const events: SimEvent[] = [];
  // queue[t] = jobs for tick t, run in the order they were added.
  const queue: Job[][] = [];
  const add = (t: number, job: Job) => (queue[t] ??= []).push(job);
  const hitAt = (t: number, cell: number, dx: number, dy: number) => {
    const n = cellAt(cellX(cell) + dx, cellY(cell) + dy);
    if (n !== null) add(t, { type: 'hit', cell: n, dx, dy });
  };

  let triggered = 0;
  let last = 0;
  add(0, { type: 'hit', cell: tap, dx: 0, dy: 0 });

  for (let t = 0; t < queue.length; t++) {
    const jobs = queue[t];
    if (!jobs) continue;
    for (const job of jobs) {
      if (job.type === 'roll') {
        const [dx, dy] = STEP[job.dir]!;
        const next = cellAt(cellX(job.at) + dx, cellY(job.at) + dy);
        if (next !== null && status[next] === CLEAR) {
          add(t + 1, { ...job, at: next });
          continue;
        }
        // Stopped: rest here, and knock whatever is in front.
        status[job.at] = SOLID;
        events.push({
          t: job.start,
          cell: job.from,
          kind: 'ball',
          dir: job.dir,
          to: job.at,
          until: t,
        });
        last = Math.max(last, t);
        if (next !== null && status[next] === IDLE)
          add(t + 1, { type: 'hit', cell: next, dx, dy });
        continue;
      }

      const { cell, dx, dy } = job;
      const piece = board[cell];
      if (!piece || status[cell] !== IDLE || piece.kind === 'crate') continue;
      triggered++;
      last = Math.max(last, t);
      switch (piece.kind) {
        case 'domino': {
          status[cell] = SOLID;
          events.push({ t, cell, kind: 'domino', dir: piece.dir });
          const [sx, sy] = STEP[piece.dir]!;
          hitAt(t + 1, cell, sx, sy);
          break;
        }
        case 'barrel':
          status[cell] = CLEAR;
          events.push({ t, cell, kind: 'barrel' });
          for (const [ax, ay] of AROUND) hitAt(t + 1, cell, ax, ay);
          break;
        case 'fuse':
          status[cell] = CLEAR;
          events.push({ t, cell, kind: 'fuse' });
          for (const [sx, sy] of STEP) hitAt(t + 1, cell, sx, sy);
          break;
        case 'glass':
          status[cell] = CLEAR;
          events.push({ t, cell, kind: 'glass' });
          if (dx !== 0 || dy !== 0) hitAt(t + 1, cell, dx, dy);
          break;
        case 'ball':
          status[cell] = CLEAR;
          add(t + 1, {
            type: 'roll',
            from: cell,
            at: cell,
            dir: piece.dir,
            start: t,
          });
          break;
      }
    }
  }

  // Ball events are recorded when the ball stops; keep the list in tick order.
  const ordered = events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
    .map(({ e }) => e);
  return {
    events: ordered,
    triggered,
    total,
    percent: total ? Math.round((triggered / total) * 100) : 0,
    ticks: last,
  };
};

export type TapScore = { cell: number; percent: number };

/** Every legal tap and its score, in cell order. */
export const solveAll = (board: Board): TapScore[] => {
  const out: TapScore[] = [];
  for (let cell = 0; cell < CELLS; cell++)
    if (isTappable(board, cell))
      out.push({ cell, percent: simulate(board, cell).percent });
  return out;
};
