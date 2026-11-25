import { hashString, makeRng } from './rng.ts';

// The city around the construction site is a grid of square tiles.
// Tile (0, 0) is centered on the world origin; tile (x, z) covers
// [x*TILE - TILE/2, x*TILE + TILE/2] on each axis.
//
// Every 4th row/column is a road (…, -6, -2, 2, 6, …), so each city block is
// 3×3 tiles. The block at the origin is the construction site.

export const TILE = 12;
/** Tiles from -CITY_RADIUS to CITY_RADIUS on both axes. */
export const CITY_RADIUS = 9;

export type TileKind = 'lot' | 'road' | 'building' | 'park';

export type Tile = {
  x: number;
  z: number;
  kind: TileKind;
  /** Building height in meters (0 for anything else). */
  height: number;
  color: string;
  seed: number;
};

export const FACADE_COLORS = [
  '#e8d5b9',
  '#c9d6df',
  '#f2c6a0',
  '#d8c3e0',
  '#b9d7c3',
  '#f0e2a8',
  '#c7b8a6',
  '#a9c2dd',
  '#e7b7b0',
];

export const tileKey = (x: number, z: number): string => `${x},${z}`;

export const parseTileKey = (key: string): { x: number; z: number } | null => {
  const m = /^(-?\d{1,2}),(-?\d{1,2})$/.exec(key);
  if (!m) return null;
  const x = Number(m[1]);
  const z = Number(m[2]);
  return inCity(x, z) ? { x, z } : null;
};

export const inCity = (x: number, z: number): boolean =>
  Number.isInteger(x) &&
  Number.isInteger(z) &&
  Math.abs(x) <= CITY_RADIUS &&
  Math.abs(z) <= CITY_RADIUS;

const mod4 = (i: number) => ((i % 4) + 4) % 4;
export const isRoadLine = (i: number): boolean => mod4(i) === 2;

/** Which city block a tile index belongs to (blocks are 4 tiles apart). */
const blockOf = (i: number) => Math.round(i / 4);

export const isStartingLot = (x: number, z: number): boolean =>
  Math.abs(x) <= 1 && Math.abs(z) <= 1;

/** What stands on city tile (x, z). Deterministic. */
export const tileAt = (x: number, z: number): Tile => {
  const seed = hashString(`skyshift:tile:${x},${z}`);
  if (isStartingLot(x, z))
    return { x, z, kind: 'lot', height: 0, color: '#b98a5a', seed };
  if (isRoadLine(x) || isRoadLine(z))
    return { x, z, kind: 'road', height: 0, color: '#4a4d55', seed };
  const rng = makeRng(seed);
  const ring = Math.max(Math.abs(blockOf(x)), Math.abs(blockOf(z)));
  // Low neighbors keep the view onto the site clear; outer blocks are taller.
  if (ring <= 1 && rng() < 0.14)
    return { x, z, kind: 'park', height: 0, color: '#7fb069', seed };
  const storeys =
    ring <= 1 ? 2 + Math.floor(rng() * 3) : 7 + Math.floor(rng() * 12);
  return {
    x,
    z,
    kind: 'building',
    height: storeys * 3.5,
    color: FACADE_COLORS[Math.floor(rng() * FACADE_COLORS.length)] ?? '#ddd',
    seed,
  };
};

/** The construction site: the starting block in the middle of the city. */
export const isLotTile = (x: number, z: number): boolean => isStartingLot(x, z);

/** All construction-site tiles (the 3 × 3 starting block). */
export const siteTiles = (): { x: number; z: number }[] => {
  const out: { x: number; z: number }[] = [];
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) out.push({ x, z });
  return out;
};

// ---------- Buildable pads ----------
//
// Site ground is bare dirt except where a foundation pad is poured; only pads
// can carry a building. The center tile always has one, and each day's site
// starts with pads under that day's blueprint.

export const STARTING_PAD = tileKey(0, 0);

export const isPad = (pads: readonly string[], x: number, z: number): boolean =>
  (x === 0 && z === 0) || pads.includes(tileKey(x, z));

/** Every buildable tile: the starting pad plus the day's pads. */
export const padTiles = (
  pads: readonly string[]
): { x: number; z: number }[] => {
  const out = [{ x: 0, z: 0 }];
  for (const key of pads) {
    const t = parseTileKey(key);
    if (t && key !== STARTING_PAD) out.push(t);
  }
  return out;
};

/** Tile containing a world-space point. */
export const tileFromWorld = (
  wx: number,
  wz: number
): { x: number; z: number } => ({
  x: Math.round(wx / TILE),
  z: Math.round(wz / TILE),
});
