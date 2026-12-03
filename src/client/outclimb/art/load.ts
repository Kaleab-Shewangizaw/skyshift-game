import { SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { FRAMES } from './frames';
import type { ArtFrame, ArtName } from './names';

const loader = new TextureLoader();
const cache = new Map<string, Texture>();

/** The texture for one sprite image, loaded once. */
export const artTexture = (url: string): Texture => {
  const hit = cache.get(url);
  if (hit) return hit;
  const t = loader.load(url);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(url, t);
  return t;
};

/** A sprite's poses, or null while it hasn't been generated yet. */
export const artFor = (name: ArtName): readonly ArtFrame[] | null => {
  const f = FRAMES[name];
  return f && f.length > 0 ? f : null;
};
