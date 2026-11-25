import type { BuildRequest, BuildResponse, StateResponse } from './api.ts';
import { isValidDateKey } from './challenge.ts';
import { parseTileKey } from './city.ts';
import {
  emptyTower,
  type Contribution,
  type ContributionKind,
  type TowerState,
} from './rules.ts';
import {
  ALL_DIRS,
  PIECE_KINDS,
  WALL_MATERIALS,
  isWellFormed,
  type Dir,
  type Piece,
  type PieceKind,
  type PieceSpec,
  type WallMaterial,
} from './structure.ts';
import {
  COLUMN_MATERIALS,
  MAX_FLOORS,
  type Axis,
  type ColumnMaterial,
  type SimPiece,
} from './sim.ts';

// Runtime guards for anything that crosses a trust boundary: request bodies
// from the client and JSON read back from Redis. No casts: each guard narrows
// `unknown` structurally.

const isObject = (v: unknown): v is object =>
  typeof v === 'object' && v !== null;

const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0;

const isContributionKind = (v: unknown): v is ContributionKind =>
  v === 'place' || v === 'remove';

export const parseContribution = (v: unknown): Contribution | null => {
  if (
    !isObject(v) ||
    !('user' in v) ||
    !('kind' in v) ||
    !('summary' in v) ||
    !('at' in v)
  )
    return null;
  if (
    typeof v.user !== 'string' ||
    !isContributionKind(v.kind) ||
    typeof v.summary !== 'string' ||
    !isCount(v.at)
  )
    return null;
  return { user: v.user, kind: v.kind, summary: v.summary, at: v.at };
};

const isPieceKind = (v: unknown): v is PieceKind =>
  typeof v === 'string' && PIECE_KINDS.some((k) => k === v);

const isWallMaterial = (v: unknown): v is WallMaterial =>
  typeof v === 'string' && WALL_MATERIALS.some((m) => m === v);

const isDir = (v: unknown): v is Dir =>
  typeof v === 'string' && ALL_DIRS.some((d) => d === v);

export const parsePieceSpec = (v: unknown): PieceSpec | null => {
  if (
    !isObject(v) ||
    !('kind' in v) ||
    !('x' in v) ||
    !('z' in v) ||
    !('level' in v)
  )
    return null;
  if (
    !isPieceKind(v.kind) ||
    typeof v.x !== 'number' ||
    typeof v.z !== 'number' ||
    typeof v.level !== 'number'
  )
    return null;
  const dir = 'dir' in v && isDir(v.dir) ? v.dir : null;
  const material =
    'material' in v && isWallMaterial(v.material) ? v.material : null;
  const spec: PieceSpec = {
    kind: v.kind,
    x: v.x,
    z: v.z,
    level: v.level,
    dir,
    material,
  };
  return isWellFormed(spec) ? spec : null;
};

const parsePiece = (v: unknown): Piece | null => {
  const spec = parsePieceSpec(v);
  if (!spec || !isObject(v) || !('by' in v) || !('at' in v)) return null;
  if (typeof v.by !== 'string' || !isCount(v.at)) return null;
  return { ...spec, by: v.by, at: v.at };
};

const parseJson = (raw: string | undefined | null): unknown => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};

export const parseTower = (v: unknown): TowerState | null => {
  if (!isObject(v) || !('recent' in v) || !Array.isArray(v.recent)) return null;
  // The feed is cosmetic: entries that don't parse are dropped.
  const recent = v.recent
    .map(parseContribution)
    .filter((c): c is Contribution => c !== null);
  // Keep only well-formed, unique tile keys.
  const pads = 'pads' in v ? parseTileKeys(v.pads) : [];
  const pieces =
    'pieces' in v && Array.isArray(v.pieces)
      ? v.pieces.map(parsePiece).filter((p): p is Piece => p !== null)
      : [];
  return { recent, pads, pieces };
};

const parseTileKeys = (v: unknown): string[] =>
  Array.isArray(v)
    ? [
        ...new Set(
          v.filter(
            (k): k is string =>
              typeof k === 'string' && parseTileKey(k) !== null
          )
        ),
      ]
    : [];

/**
 * Parse a stored tower. Missing data means nobody has built yet today.
 * Corrupt data is reported as null so the caller can decide (the server
 * refuses to overwrite it rather than silently wiping a day's work).
 */
export const parseTowerJson = (
  raw: string | undefined | null
): TowerState | null => (raw ? parseTower(parseJson(raw)) : emptyTower());

// ---------- API responses (checked on the client) ----------

export const parseStateResponse = (v: unknown): StateResponse | null => {
  if (
    !isObject(v) ||
    !('dateKey' in v) ||
    !('tower' in v) ||
    !('username' in v)
  )
    return null;
  if (typeof v.dateKey !== 'string' || !isValidDateKey(v.dateKey)) return null;
  if (v.username !== null && typeof v.username !== 'string') return null;
  const tower = parseTower(v.tower);
  if (!tower) return null;
  return { dateKey: v.dateKey, tower, username: v.username };
};

export const parseBuildResponse = (v: unknown): BuildResponse | null => {
  if (!isObject(v) || !('ok' in v) || !('state' in v)) return null;
  const state = parseStateResponse(v.state);
  if (!state) return null;
  if (v.ok === true) return { ok: true, state };
  if (v.ok === false && 'reason' in v && typeof v.reason === 'string')
    return { ok: false, reason: v.reason, state };
  return null;
};

export const parseBuildRequest = (v: unknown): BuildRequest | null => {
  if (!isObject(v) || !('dateKey' in v) || !('op' in v)) return null;
  if (typeof v.dateKey !== 'string' || !isValidDateKey(v.dateKey)) return null;
  if (v.op === 'place' && 'piece' in v) {
    const piece = parsePieceSpec(v.piece);
    return piece ? { dateKey: v.dateKey, op: 'place', piece } : null;
  }
  if (
    v.op === 'remove' &&
    'slot' in v &&
    typeof v.slot === 'string' &&
    v.slot.length <= 64
  ) {
    return { dateKey: v.dateKey, op: 'remove', slot: v.slot };
  }
  return null;
};

// ---------- Quake towers ----------

/** More pieces than any lot can hold: a cheap cap before anything else runs. */
export const MAX_LAYOUT_PIECES = 6000;

const isGridInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 64;

const isAxis = (v: unknown): v is Axis => v === 'x' || v === 'z';

const isColumnMaterial = (v: unknown): v is ColumnMaterial =>
  typeof v === 'string' && COLUMN_MATERIALS.some((m) => m === v);

/** One tower piece from untrusted JSON, with unknown fields dropped. */
export const parseSimPiece = (v: unknown): SimPiece | null => {
  if (!isObject(v) || !('kind' in v) || !('floor' in v)) return null;
  const floor = v.floor;
  if (!isGridInt(floor) || floor >= MAX_FLOORS) return null;
  if (v.kind === 'damper') return { kind: 'damper', floor };
  if (!('x' in v) || !('z' in v) || !isGridInt(v.x) || !isGridInt(v.z))
    return null;
  const { x, z } = v;
  if (v.kind === 'slab') return { kind: 'slab', x, z, floor };
  if (v.kind === 'column')
    return 'material' in v && isColumnMaterial(v.material)
      ? { kind: 'column', x, z, floor, material: v.material }
      : null;
  if (v.kind === 'beam' || v.kind === 'brace')
    return 'dir' in v && isAxis(v.dir)
      ? { kind: v.kind, x, z, floor, dir: v.dir }
      : null;
  return null;
};

/** A whole tower: every piece must parse, or the layout is rejected. */
export const parseLayout = (v: unknown): SimPiece[] | null => {
  if (!Array.isArray(v) || v.length > MAX_LAYOUT_PIECES) return null;
  const out: SimPiece[] = [];
  for (const item of v) {
    const p = parseSimPiece(item);
    if (!p) return null;
    out.push(p);
  }
  return out;
};
