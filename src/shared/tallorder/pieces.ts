// Piece shapes, in metres, in the piece's own frame (before rotation).
// Shared by the physics (2D colliders) and the renderer (3D meshes).

export type Part =
  | { type: 'box'; cx: number; cy: number; hx: number; hy: number }
  | { type: 'round'; hx: number; hy: number; r: number }
  | { type: 'tri'; pts: readonly (readonly [number, number])[] }
  | { type: 'ball'; r: number };

export type PieceDef = {
  name: string;
  parts: readonly Part[];
  color: string;
};

/** Index = piece kind (stored in poses). */
export const PIECES: readonly PieceDef[] = [
  {
    name: 'Block',
    parts: [{ type: 'box', cx: 0, cy: 0, hx: 0.5, hy: 0.35 }],
    color: '#ff8a3d',
  },
  {
    name: 'Wide block',
    parts: [{ type: 'box', cx: 0, cy: 0, hx: 1, hy: 0.22 }],
    color: '#4fa8ff',
  },
  {
    name: 'Wedge',
    parts: [
      {
        type: 'tri',
        pts: [
          [-0.6, -0.4],
          [0.6, -0.4],
          [-0.6, 0.4],
        ],
      },
    ],
    color: '#4cd964',
  },
  {
    name: 'Cylinder',
    parts: [{ type: 'round', hx: 0.3, hy: 0.55, r: 0.05 }],
    color: '#c77dff',
  },
  {
    name: 'L-shape',
    parts: [
      { type: 'box', cx: -0.4, cy: 0, hx: 0.2, hy: 0.6 },
      { type: 'box', cx: 0.2, cy: -0.4, hx: 0.4, hy: 0.2 },
    ],
    color: '#ffc93c',
  },
  {
    name: 'T-shape',
    parts: [
      { type: 'box', cx: 0, cy: 0.4, hx: 0.7, hy: 0.2 },
      { type: 'box', cx: 0, cy: -0.2, hx: 0.2, hy: 0.4 },
    ],
    color: '#ff6fae',
  },
  {
    name: 'Wobbly ball',
    parts: [{ type: 'ball', r: 0.4 }],
    color: '#ff5b4a',
  },
];

export const KIND = {
  block: 0,
  wide: 1,
  wedge: 2,
  cylinder: 3,
  lshape: 4,
  tshape: 5,
  ball: 6,
} as const;

/** Corner points (plus a pad for rounded parts) for measuring heights. */
export const outline = (
  kind: number
): { pts: (readonly [number, number])[]; pad: number } => {
  const def = PIECES[kind];
  const pts: (readonly [number, number])[] = [];
  let pad = 0;
  for (const p of def?.parts ?? []) {
    if (p.type === 'box')
      for (const [sx, sy] of CORNERS)
        pts.push([p.cx + sx * p.hx, p.cy + sy * p.hy]);
    else if (p.type === 'round') {
      for (const [sx, sy] of CORNERS) pts.push([sx * p.hx, sy * p.hy]);
      pad = Math.max(pad, p.r);
    } else if (p.type === 'tri') pts.push(...p.pts);
    else {
      pts.push([0, 0]);
      pad = Math.max(pad, p.r);
    }
  }
  return { pts, pad };
};

const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** Largest extent of a piece in any rotation (for sanity checks). */
export const maxExtent = (kind: number): number => {
  const { pts, pad } = outline(kind);
  let r = 0;
  for (const [x, y] of pts) r = Math.max(r, Math.sqrt(x * x + y * y));
  return 2 * (r + pad);
};
