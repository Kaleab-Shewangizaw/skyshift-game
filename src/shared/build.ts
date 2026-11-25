import {
  MAX_FLOORS,
  layoutProblem,
  placementProblem,
  slotOf,
  type ColumnMaterial,
  type DayConfig,
  type SimPiece,
} from './sim.ts';

// Build mode helpers: pure, shared, tested. What the current tool can do on
// the current floor, and the shortcuts that keep building quick on a phone.

export type Tool =
  | { kind: 'column'; material: ColumnMaterial }
  | { kind: 'beam' }
  | { kind: 'slab' }
  | { kind: 'brace' }
  | { kind: 'damper' }
  | { kind: 'erase' };

export type ToolKind = Tool['kind'];

/** Every spot on floor `f` where the tool could put something, valid or not. */
const slotsFor = (tool: Tool, f: number, day: DayConfig): SimPiece[] => {
  const { w, d } = day.lot;
  const out: SimPiece[] = [];
  switch (tool.kind) {
    case 'column':
      for (let x = 0; x <= w; x++)
        for (let z = 0; z <= d; z++)
          out.push({ kind: 'column', x, z, floor: f, material: tool.material });
      break;
    case 'slab':
      for (let x = 0; x < w; x++)
        for (let z = 0; z < d; z++) out.push({ kind: 'slab', x, z, floor: f });
      break;
    case 'beam':
    case 'brace':
      for (let x = 0; x < w; x++)
        for (let z = 0; z <= d; z++)
          out.push({ kind: tool.kind, x, z, floor: f, dir: 'x' });
      for (let x = 0; x <= w; x++)
        for (let z = 0; z < d; z++)
          out.push({ kind: tool.kind, x, z, floor: f, dir: 'z' });
      break;
    case 'damper':
      out.push({ kind: 'damper', floor: f });
      break;
    case 'erase':
      break;
  }
  return out;
};

export type Targets = {
  /** Pieces the tool can add (or, erasing, remove) right now. */
  targets: SimPiece[];
  /** Why there's nothing to tap, when there isn't. */
  reason: string | null;
};

/** What the tool can do on floor `f` right now. */
export const targetsFor = (
  layout: readonly SimPiece[],
  day: DayConfig,
  f: number,
  tool: Tool
): Targets => {
  if (tool.kind === 'erase') {
    const here = layout.filter((p) => p.floor === f);
    return {
      targets: here,
      reason: here.length ? null : 'Nothing to take down on this floor.',
    };
  }
  const slots = slotsFor(tool, f, day);
  const targets: SimPiece[] = [];
  let reason: string | null = null;
  for (const s of slots) {
    const why = placementProblem(layout, s, day);
    if (why === null) targets.push(s);
    else if (!reason && !why.startsWith("There's already")) reason = why;
  }
  return {
    targets,
    reason: targets.length
      ? null
      : (reason ?? 'This floor is full of those already.'),
  };
};

/** Take a piece down, unless something else stands on it. */
export const removePiece = (
  layout: readonly SimPiece[],
  p: SimPiece,
  day: DayConfig
): { layout: SimPiece[] } | { error: string } => {
  const slot = slotOf(p);
  const next = layout.filter((q) => slotOf(q) !== slot);
  if (next.length === layout.length) return { error: 'That piece is gone.' };
  // Budget can't get worse by removing, so any problem left is support.
  const problem = layoutProblem(next, { ...day, budget: Infinity });
  return problem
    ? { error: 'Something rests on that piece.' }
    : { layout: next };
};

/** Put of each kind first, so every piece finds its support already there. */
const BUILD_ORDER: Record<SimPiece['kind'], number> = {
  column: 0,
  beam: 1,
  brace: 2,
  slab: 3,
  damper: 4,
};

/**
 * Copy floor `f`'s frame onto the floor above (no damper), piece by piece
 * while the budget lasts. `copied` counts what fit out of `wanted`.
 */
export const copyFloorUp = (
  layout: readonly SimPiece[],
  f: number,
  day: DayConfig
): { layout: SimPiece[]; copied: number; wanted: number } => {
  const src = layout
    .filter((p) => p.floor === f && p.kind !== 'damper')
    .sort((a, b) => BUILD_ORDER[a.kind] - BUILD_ORDER[b.kind]);
  const out = [...layout];
  let copied = 0;
  if (f + 1 < MAX_FLOORS)
    for (const p of src) {
      const up: SimPiece = { ...p, floor: f + 1 };
      if (placementProblem(out, up, day) === null) {
        out.push(up);
        copied++;
      }
    }
  return { layout: out, copied, wanted: src.length };
};

/** The highest floor a player can work on: one above the top slab. */
export const topWorkFloor = (layout: readonly SimPiece[]): number => {
  let slabTop = -1;
  for (const p of layout)
    if (p.kind === 'slab') slabTop = Math.max(slabTop, p.floor);
  return Math.min(MAX_FLOORS - 1, slabTop + 1);
};

/** Finished floors (with a slab), counted from the ground. */
export const floorsBuilt = (layout: readonly SimPiece[]): number => {
  const slabs = new Set(
    layout.filter((p) => p.kind === 'slab').map((p) => p.floor)
  );
  let n = 0;
  while (slabs.has(n)) n++;
  return n;
};
