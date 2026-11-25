// The quake sim: pure, deterministic, shared by client and server.
//
// A tower stands on a lot of W × D bays. Grid coordinates:
//   node (x, z)        0 ≤ x ≤ W, 0 ≤ z ≤ D       columns stand on nodes
//   cell (x, z)        0 ≤ x < W, 0 ≤ z < D       slabs fill cells
//   edge (x, z, 'x')   node (x, z) → (x+1, z)     beams and braces span edges
//   edge (x, z, 'z')   node (x, z) → (x, z+1)
// `floor` is the storey, 0 at the ground. A column on floor f holds up the
// slabs, beams and braces of floor f.
//
// The physics is rule-based, not a rigid-body engine. Every storey must carry
// the weight above it (vertical check) and the sideways push of the quake and
// the wind (lateral check). The lowest storey that can't fails, and the
// floors above it come down with it.

// ---------- Pieces ----------

export const COLUMN_MATERIALS = ['timber', 'concrete', 'steel'] as const;
export type ColumnMaterial = (typeof COLUMN_MATERIALS)[number];

export type Axis = 'x' | 'z';

export type SimPiece =
  | {
      kind: 'column';
      x: number;
      z: number;
      floor: number;
      material: ColumnMaterial;
    }
  | { kind: 'beam'; x: number; z: number; floor: number; dir: Axis }
  | { kind: 'slab'; x: number; z: number; floor: number }
  | { kind: 'brace'; x: number; z: number; floor: number; dir: Axis }
  | { kind: 'damper'; floor: number };

export type SimPieceKind = SimPiece['kind'];

/** One kind of piece as the shop sells it: columns come in three materials. */
export type StockId =
  | 'column:timber'
  | 'column:concrete'
  | 'column:steel'
  | 'beam'
  | 'slab'
  | 'brace'
  | 'damper';

/** What a price multiplier applies to: steel covers beams, braces and dampers too. */
export type PriceGroup = ColumnMaterial;

export type Stock = {
  name: string;
  /** Base price, before the day's multiplier for its group. */
  cost: number;
  /** Tonnes. Braces are light enough to ignore, so adding one never hurts. */
  weight: number;
  /** Most weight (t) a column can carry. 0 for everything else. */
  axial: number;
  /** Sideways strength a column or brace adds to its storey. */
  lateral: number;
  group: PriceGroup;
};

/** The one table every number comes from. */
export const STOCK: Record<StockId, Stock> = {
  'column:timber': {
    name: 'Timber column',
    cost: 2,
    weight: 0.6,
    axial: 20,
    lateral: 0.9,
    group: 'timber',
  },
  'column:concrete': {
    name: 'Concrete column',
    cost: 3,
    weight: 2.4,
    axial: 90,
    lateral: 1.8,
    group: 'concrete',
  },
  'column:steel': {
    name: 'Steel column',
    cost: 5,
    weight: 1,
    axial: 70,
    lateral: 2.8,
    group: 'steel',
  },
  beam: {
    name: 'Beam',
    cost: 1,
    weight: 0.5,
    axial: 0,
    lateral: 0,
    group: 'steel',
  },
  slab: {
    name: 'Floor slab',
    cost: 2,
    weight: 2,
    axial: 0,
    lateral: 0,
    group: 'concrete',
  },
  brace: {
    name: 'Cross brace',
    cost: 3,
    weight: 0,
    axial: 0,
    lateral: 6,
    group: 'steel',
  },
  damper: {
    name: 'Tuned damper',
    cost: 120,
    weight: 3,
    axial: 0,
    lateral: 0,
    group: 'steel',
  },
};

export const stockOf = (p: SimPiece): StockId =>
  p.kind === 'column' ? `column:${p.material}` : p.kind;

/** People and furniture on every slab, on top of the slab itself (t). */
export const LIVE_LOAD = 1.5;
/** A column with no beam at its top is loose: it adds only this share of its lateral strength. */
export const LOOSE_COLUMN = 0.25;
/** A damper cuts the quake's push on its floor and every floor above by this much. */
export const DAMPER_CUT = 0.3;
export const MAX_FLOORS = 30;
export const MAX_DAMPERS = 1;

// ---------- The day ----------

export const SOILS = ['rock', 'sand', 'clay'] as const;
export type Soil = (typeof SOILS)[number];

/** Soft ground shakes harder. */
export const SOIL_FACTOR: Record<Soil, number> = {
  rock: 1,
  sand: 1.3,
  clay: 1.6,
};

/** Everything that makes one day's challenge. The same for every player that day. */
export type DayConfig = {
  /** Richter-style magnitude, 5.5–8.5. */
  magnitude: number;
  soil: Soil;
  /** 0 (calm) to 3 (storm). */
  wind: number;
  budget: number;
  /** The lot in bays: 3 × 3 up to 5 × 5. */
  lot: { w: number; d: number };
  /** Price multiplier per material group (1 = normal). */
  prices: Record<PriceGroup, number>;
  /** A column material nobody can buy today, if any. */
  banned: ColumnMaterial | null;
};

/** What one piece costs today. */
export const priceOf = (id: StockId, day: DayConfig): number =>
  Math.round(STOCK[id].cost * day.prices[STOCK[id].group]);

export const layoutCost = (
  layout: readonly SimPiece[],
  day: DayConfig
): number => layout.reduce((sum, p) => sum + priceOf(stockOf(p), day), 0);

// ---------- Placement rules ----------

const nodeKey = (x: number, z: number, f: number) => `${x},${z},${f}`;

/** Where a piece sits; two pieces of the same kind can't share it. */
export const slotOf = (p: SimPiece): string =>
  p.kind === 'damper'
    ? 'damper'
    : p.kind === 'beam' || p.kind === 'brace'
      ? `${p.kind}:${p.x},${p.z},${p.floor},${p.dir}`
      : `${p.kind}:${p.x},${p.z},${p.floor}`;

const inLot = (p: SimPiece, day: DayConfig): boolean => {
  if (!Number.isInteger(p.floor) || p.floor < 0 || p.floor >= MAX_FLOORS)
    return false;
  if (p.kind === 'damper') return true;
  const { w, d } = day.lot;
  if (!Number.isInteger(p.x) || !Number.isInteger(p.z)) return false;
  if (p.kind === 'column') return p.x >= 0 && p.x <= w && p.z >= 0 && p.z <= d;
  if (p.kind === 'slab') return p.x >= 0 && p.x < w && p.z >= 0 && p.z < d;
  return p.dir === 'x'
    ? p.x >= 0 && p.x < w && p.z >= 0 && p.z <= d
    : p.x >= 0 && p.x <= w && p.z >= 0 && p.z < d;
};

/** The nodes at both ends of an edge. */
const edgeEnds = (x: number, z: number, dir: Axis): [number, number][] =>
  dir === 'x'
    ? [
        [x, z],
        [x + 1, z],
      ]
    : [
        [x, z],
        [x, z + 1],
      ];

const cellCorners = (x: number, z: number): [number, number][] => [
  [x, z],
  [x + 1, z],
  [x, z + 1],
  [x + 1, z + 1],
];

/** Fast lookups over a layout. */
type Index = {
  columns: Set<string>;
  slabFloors: Set<number>;
  slots: Set<string>;
};

const indexOf = (layout: readonly SimPiece[]): Index => {
  const columns = new Set<string>();
  const slabFloors = new Set<number>();
  const slots = new Set<string>();
  for (const p of layout) {
    slots.add(slotOf(p));
    if (p.kind === 'column') columns.add(nodeKey(p.x, p.z, p.floor));
    if (p.kind === 'slab') slabFloors.add(p.floor);
  }
  return { columns, slabFloors, slots };
};

/** Why `p` can't stand in a tower made of `idx`, or null if it can. */
const supportProblem = (idx: Index, p: SimPiece): string | null => {
  const col = (x: number, z: number) => idx.columns.has(nodeKey(x, z, p.floor));
  switch (p.kind) {
    case 'column':
      if (p.floor === 0) return null;
      if (!idx.columns.has(nodeKey(p.x, p.z, p.floor - 1)))
        return 'A column needs a column right below it.';
      if (!idx.slabFloors.has(p.floor - 1))
        return 'Finish the floor below with a slab first.';
      return null;
    case 'beam':
      return edgeEnds(p.x, p.z, p.dir).every(([x, z]) => col(x, z))
        ? null
        : 'A beam needs a column at both ends.';
    case 'brace':
      return edgeEnds(p.x, p.z, p.dir).every(([x, z]) => col(x, z))
        ? null
        : 'A brace needs a column at both ends.';
    case 'slab':
      return cellCorners(p.x, p.z).every(([x, z]) => col(x, z))
        ? null
        : 'A slab needs columns on all four corners.';
    case 'damper':
      return idx.slabFloors.has(p.floor)
        ? null
        : 'A damper sits on a floor slab.';
  }
};

/** Can `p` be added to `layout` today? Returns the reason it can't, or null. */
export const placementProblem = (
  layout: readonly SimPiece[],
  p: SimPiece,
  day: DayConfig
): string | null => {
  if (!inLot(p, day)) return "That's outside the lot.";
  if (p.kind === 'column' && p.material === day.banned)
    return `No ${p.material} today.`;
  const idx = indexOf(layout);
  if (idx.slots.has(slotOf(p))) return "There's already one there.";
  if (p.kind === 'damper' && layout.some((q) => q.kind === 'damper'))
    return 'Only one damper per tower.';
  if (layoutCost(layout, day) + priceOf(stockOf(p), day) > day.budget)
    return 'Over budget.';
  return supportProblem(idx, p);
};

/**
 * Is a whole layout legal today? Used by the server on submit: every piece
 * in the lot, no duplicates, nothing banned, within budget, and every piece
 * supported by the others. Returns the first problem, or null.
 */
export const layoutProblem = (
  layout: readonly SimPiece[],
  day: DayConfig
): string | null => {
  const idx = indexOf(layout);
  if (idx.slots.size !== layout.length) return 'Two pieces share a spot.';
  if (layout.filter((p) => p.kind === 'damper').length > MAX_DAMPERS)
    return 'Only one damper per tower.';
  if (layoutCost(layout, day) > day.budget) return 'Over budget.';
  for (const p of layout) {
    if (!inLot(p, day)) return 'A piece is outside the lot.';
    if (p.kind === 'column' && p.material === day.banned)
      return `No ${p.material} today.`;
    const problem = supportProblem(idx, p);
    if (problem) return problem;
  }
  return null;
};

// ---------- Loads ----------

/** How hard the ground shakes for a magnitude: doubles every whole step from M6. */
export const magnitudeFactor = (m: number): number => 2 ** (m - 6);

/** Upper floors swing further: each storey up adds this much to its quake push. */
export const HEIGHT_SLOPE = 0.05;
/** Converts mass × shaking into lateral demand. */
export const QUAKE_K = 0.05;
/** Converts wind × height² × width into lateral demand. */
export const WIND_K = 0.004;
/**
 * Skinny towers rock harder (overturning): the quake push on a storey grows
 * with the square of (floors above ÷ storey width in bays).
 */
export const SLENDER_K = 0.03;

/** Utilization below this is safe (🟩); up to 1 is strained (🟨); above 1 fails (🟥). */
export const STRAINED_AT = 0.75;

export type FloorStatus = 'safe' | 'strained' | 'failed' | 'collapsed';

export type FloorResult = {
  floor: number;
  /** Weight of this floor and everything above it (t). */
  massAbove: number;
  /** Weight share on the most loaded column ÷ its capacity. */
  vertical: number;
  /** Sideways push ÷ sideways strength. */
  lateral: number;
  /** The worse of the two: above 1 the storey fails. */
  utilization: number;
  demand: number;
  capacity: number;
  status: FloorStatus;
};

export type SimResult = {
  /** Bottom floor first. */
  floors: FloorResult[];
  /** The storey that gave way, or null if the whole tower stood. */
  failureFloor: number | null;
  /** Floors still standing: the score. */
  score: number;
  cost: number;
  /** The tiebreak: more left over ranks higher. */
  budgetLeft: number;
};

export type SimOptions = {
  /** Scales the quake's shaking (not the wind): 0.6 for a wobble check. */
  intensity?: number;
};

/** The wobble check shakes at this share of the real quake. */
export const WOBBLE_INTENSITY = 0.6;

/** Ratios are capped so results stay finite (and JSON-safe) even for odd layouts. */
const MAX_RATIO = 99;
const ratio = (num: number, den: number): number =>
  den > 0 ? Math.min(MAX_RATIO, num / den) : num > 0 ? MAX_RATIO : 0;

const statusOf = (u: number): FloorStatus =>
  u > 1 ? 'failed' : u >= STRAINED_AT ? 'strained' : 'safe';

/**
 * Run the day's quake on a tower. Pure and deterministic. Assumes the layout
 * passed `layoutProblem`; pieces that aren't supported are still counted as
 * weight but a floor only exists while it has a slab.
 */
export const simulate = (
  layout: readonly SimPiece[],
  day: DayConfig,
  opts: SimOptions = {}
): SimResult => {
  const intensity = opts.intensity ?? 1;
  const cost = layoutCost(layout, day);
  // The tower's floors: from the ground up, while each one has a slab.
  let height = 0;
  const slabFloors = new Set(
    layout.filter((p) => p.kind === 'slab').map((p) => p.floor)
  );
  while (slabFloors.has(height)) height++;

  type Storey = {
    mass: number;
    columns: { x: number; z: number; material: ColumnMaterial }[];
    beamNodes: Set<string>;
    braces: { x: number; z: number; dir: Axis }[];
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  const storeys: Storey[] = Array.from({ length: height }, () => ({
    mass: 0,
    columns: [],
    beamNodes: new Set<string>(),
    braces: [],
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  }));
  let damperFloor: number | null = null;
  for (const p of layout) {
    const s = storeys[p.floor];
    if (!s) continue;
    s.mass += STOCK[stockOf(p)].weight;
    if (p.kind === 'column')
      s.columns.push({ x: p.x, z: p.z, material: p.material });
    else if (p.kind === 'beam')
      for (const [x, z] of edgeEnds(p.x, p.z, p.dir))
        s.beamNodes.add(`${x},${z}`);
    else if (p.kind === 'brace') s.braces.push({ x: p.x, z: p.z, dir: p.dir });
    else if (p.kind === 'slab') {
      s.mass += LIVE_LOAD;
      s.minX = Math.min(s.minX, p.x);
      s.maxX = Math.max(s.maxX, p.x + 1);
      s.minZ = Math.min(s.minZ, p.z);
      s.maxZ = Math.max(s.maxZ, p.z + 1);
    } else if (p.kind === 'damper') damperFloor = p.floor;
  }

  const shaking =
    QUAKE_K *
    magnitudeFactor(day.magnitude) *
    SOIL_FACTOR[day.soil] *
    intensity;
  const floors: FloorResult[] = [];
  let massAbove = 0;
  let windAbove = 0;
  // Walk down from the top so each storey knows what sits on it.
  for (let f = height - 1; f >= 0; f--) {
    const s = storeys[f];
    if (!s) continue;
    massAbove += s.mass;
    // Wind pushes harder high up and on wider faces.
    const width = Math.max(s.maxX - s.minX, s.maxZ - s.minZ, 0);
    windAbove += WIND_K * day.wind * (f + 1) ** 2 * width;
    const damped =
      damperFloor !== null && f >= damperFloor ? 1 - DAMPER_CUT : 1;
    const slender =
      (height - f) / Math.max(1, Math.min(s.maxX - s.minX, s.maxZ - s.minZ));
    const quake =
      shaking *
      massAbove *
      (1 + HEIGHT_SLOPE * f) *
      (1 + SLENDER_K * slender ** 2) *
      damped;
    const demand = quake + windAbove;

    const colNodes = new Set(s.columns.map((c) => `${c.x},${c.z}`));
    const capacity =
      s.columns.reduce(
        (sum, c) =>
          sum +
          STOCK[`column:${c.material}`].lateral *
            (s.beamNodes.has(`${c.x},${c.z}`) ? 1 : LOOSE_COLUMN),
        0
      ) +
      s.braces.filter((b) =>
        edgeEnds(b.x, b.z, b.dir).every(([x, z]) => colNodes.has(`${x},${z}`))
      ).length *
        STOCK.brace.lateral;

    // Columns share the weight above evenly; the weakest one crushes first.
    const weakest = s.columns.reduce(
      (min, c) => Math.min(min, STOCK[`column:${c.material}`].axial),
      Infinity
    );
    const vertical = s.columns.length
      ? ratio(massAbove / s.columns.length, weakest)
      : MAX_RATIO;
    const lateral = ratio(demand, capacity);
    const utilization = Math.max(vertical, lateral);
    floors.push({
      floor: f,
      massAbove,
      vertical,
      lateral,
      utilization,
      demand,
      capacity,
      status: statusOf(utilization),
    });
  }
  floors.reverse();

  const failed = floors.find((r) => r.utilization > 1);
  const failureFloor = failed ? failed.floor : null;
  if (failureFloor !== null)
    for (const r of floors) if (r.floor > failureFloor) r.status = 'collapsed';
  return {
    floors,
    failureFloor,
    score: failureFloor ?? height,
    cost,
    budgetLeft: day.budget - cost,
  };
};

/** Higher score wins; on a tie, more budget left wins. Negative when `a` ranks above `b`. */
export const compareResults = (
  a: Pick<SimResult, 'score' | 'budgetLeft'>,
  b: Pick<SimResult, 'score' | 'budgetLeft'>
): number => b.score - a.score || b.budgetLeft - a.budgetLeft;
