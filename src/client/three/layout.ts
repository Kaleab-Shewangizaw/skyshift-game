// World layout shared by the city scene and the tower renderer.

/** Top of the poured foundation pad the tower stands on. */
export const PAD_TOP = 0.35;

/** Where the tower crane's mast stands (world x, z). */
export const CRANE_POS: [number, number] = [11, -7.5];

/** One bay of the lot (m): a 5 × 5 lot fills the 12 m center tile. */
export const BAY = 2.4;
/** Storey height (m). */
export const STOREY_H = 3;

/** World x (or z) of grid line `i` on a lot `n` bays wide, centered on the origin. */
export const gridPos = (i: number, n: number): number => (i - n / 2) * BAY;

/** World height of the floor of storey `f` (the ground for f = 0). */
export const floorY = (f: number): number => PAD_TOP + f * STOREY_H;
