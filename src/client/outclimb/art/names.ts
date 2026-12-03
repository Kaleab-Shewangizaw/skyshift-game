// The painted sprites the game can draw (made by `npm run art` from the
// images in art/raw/, see art/PROMPTS.md). Any that don't exist yet fall back
// to the built-in look.

/** One pose: its image and its size in pixels. */
export type ArtFrame = { url: string; w: number; h: number };

export type ArtName =
  'alien-gloop' | 'alien-brute' | 'skyline-far' | 'skyline-mid';

export type ArtFrames = Partial<Record<ArtName, readonly ArtFrame[]>>;

/** Every alien's poses, in the order of art/PROMPTS.md. */
export const ALIEN_POSE = {
  climbA: 0,
  climbB: 1,
  lunge: 2,
  stunned: 3,
} as const;
