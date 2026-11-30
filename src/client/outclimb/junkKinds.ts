// What the crane drops: whatever it can grab in the invaded city. Purely
// visual: every kind fills the same footprint, so the rules don't change.

export const JUNK = [
  'crate',
  'car',
  'fridge',
  'dumpster',
  'couch',
  'vending',
] as const;
export type JunkKind = (typeof JUNK)[number];

/** Depth of a piece toward the camera, metres. */
export const JUNK_DEPTH = 1.3;

const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** Which junk drop number `index` is: varied, never the same twice running. */
export const junkKind = (index: number): JunkKind => {
  const k = hash(index) % JUNK.length;
  const prev = index > 0 ? hash(index - 1) % JUNK.length : -1;
  return JUNK[k === prev ? (k + 1) % JUNK.length : k]!;
};
