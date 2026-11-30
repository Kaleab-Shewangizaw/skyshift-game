import {
  BackSide,
  DataTexture,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  Vector3,
  type Object3D,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The game's look, to match the key art: flat colour, two-tone cel shading
// and a navy ink outline around every shape. Models are built with ordinary
// standard materials; `toonify` converts a whole group in place.

/** The ink colour of every outline. */
export const INK = '#2d2140';

/** Three flat tones: shadow, mid, lit. */
const gradientMap = (() => {
  const t = new DataTexture(new Uint8Array([120, 200, 255]), 3, 1, RedFormat);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

const inkMaterial = new MeshBasicMaterial({ color: INK, side: BackSide });

type ToonOptions = {
  /** Outline thickness, metres. */
  ink?: number;
  /** Parts smaller than this (on every axis) get no outline, metres. */
  minInk?: number;
};

const size = new Vector3();

/**
 * Convert every standard-material mesh under `root` to toon shading with an
 * ink outline. Faceted geometry is smoothed. Returns an undo function that
 * removes the outlines and frees the new materials.
 */
export const toonify = (
  root: Object3D,
  { ink = 0.035, minInk = 0.06 }: ToonOptions = {}
): (() => void) => {
  const made: MeshToonMaterial[] = [];
  const outlines: Mesh[] = [];
  const restore: [Mesh, MeshStandardMaterial][] = [];
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && !o.userData.ink) meshes.push(o);
  });
  for (const m of meshes) {
    const mat = m.material;
    if (!(mat instanceof MeshStandardMaterial)) continue;
    const toon = new MeshToonMaterial({
      color: mat.color,
      map: mat.map,
      emissive: mat.emissive,
      emissiveIntensity: mat.emissiveIntensity,
      emissiveMap: mat.emissiveMap,
      transparent: mat.transparent,
      opacity: mat.opacity,
      gradientMap,
    });
    made.push(toon);
    restore.push([m, mat]);
    m.material = toon;
    // Low-poly shapes are stored unindexed (a normal per face): weld them
    // so they shade smooth.
    if (!m.geometry.index && m.geometry.type !== 'BoxGeometry') {
      const g = m.geometry.clone();
      g.deleteAttribute('normal');
      g.deleteAttribute('uv');
      const welded = mergeVertices(g);
      welded.computeVertexNormals();
      m.geometry = welded;
    }
    if (mat.transparent && mat.opacity < 0.95) continue;
    m.geometry.computeBoundingBox();
    m.geometry.boundingBox?.getSize(size);
    if (size.x < minInk && size.y < minInk && size.z < minInk) continue;
    // An inside-out copy, a little bigger on every axis: the ink line.
    const line = new Mesh(m.geometry, inkMaterial);
    line.userData.ink = true;
    line.scale.set(
      1 + (2 * ink) / Math.max(size.x, 1e-3),
      1 + (2 * ink) / Math.max(size.y, 1e-3),
      1 + (2 * ink) / Math.max(size.z, 1e-3)
    );
    line.raycast = () => undefined;
    m.add(line);
    outlines.push(line);
  }
  return () => {
    for (const l of outlines) l.removeFromParent();
    for (const [m, mat] of restore) m.material = mat;
    for (const t of made) t.dispose();
  };
};
