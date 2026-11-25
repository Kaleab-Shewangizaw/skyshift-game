import type {
  Attempt,
  StateResponse,
  TestRequest,
  TestResponse,
} from './api.ts';
import { isValidDateKey } from './challenge.ts';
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

const parseJson = (raw: string | undefined | null): unknown => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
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

// ---------- Attempts and API messages ----------

export const parseAttempt = (v: unknown): Attempt | null => {
  if (
    !isObject(v) ||
    !('layout' in v) ||
    !('score' in v) ||
    !('budgetLeft' in v) ||
    !('failureFloor' in v) ||
    !('cost' in v) ||
    !('at' in v)
  )
    return null;
  const layout = parseLayout(v.layout);
  if (
    !layout ||
    !isCount(v.score) ||
    typeof v.budgetLeft !== 'number' ||
    !Number.isFinite(v.budgetLeft) ||
    (v.failureFloor !== null && !isCount(v.failureFloor)) ||
    !isCount(v.cost) ||
    !isCount(v.at)
  )
    return null;
  return {
    layout,
    score: v.score,
    budgetLeft: v.budgetLeft,
    failureFloor: v.failureFloor,
    cost: v.cost,
    at: v.at,
  };
};

export const parseAttemptJson = (
  raw: string | undefined | null
): Attempt | null => parseAttempt(parseJson(raw));

export const parseStateResponse = (v: unknown): StateResponse | null => {
  if (
    !isObject(v) ||
    !('dateKey' in v) ||
    !('username' in v) ||
    !('attempt' in v)
  )
    return null;
  if (typeof v.dateKey !== 'string' || !isValidDateKey(v.dateKey)) return null;
  if (v.username !== null && typeof v.username !== 'string') return null;
  const attempt = v.attempt === null ? null : parseAttempt(v.attempt);
  if (v.attempt !== null && !attempt) return null;
  return { dateKey: v.dateKey, username: v.username, attempt };
};

export const parseTestRequest = (v: unknown): TestRequest | null => {
  if (!isObject(v) || !('dateKey' in v) || !('layout' in v)) return null;
  if (typeof v.dateKey !== 'string' || !isValidDateKey(v.dateKey)) return null;
  const layout = parseLayout(v.layout);
  return layout ? { dateKey: v.dateKey, layout } : null;
};

export const parseTestResponse = (v: unknown): TestResponse | null => {
  if (!isObject(v) || !('ok' in v) || !('attempt' in v)) return null;
  if (v.ok === true) {
    const attempt = parseAttempt(v.attempt);
    return attempt ? { ok: true, attempt } : null;
  }
  if (v.ok === false && 'reason' in v && typeof v.reason === 'string') {
    const attempt = v.attempt === null ? null : parseAttempt(v.attempt);
    if (v.attempt !== null && !attempt) return null;
    return { ok: false, reason: v.reason, attempt };
  }
  return null;
};
