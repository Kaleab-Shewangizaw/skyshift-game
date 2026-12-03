import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { DoubleSide, type Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { artFor, artTexture } from './load';
import type { ArtName } from './names';

// Draws one painted sprite (see art/PROMPTS.md) as a flat card in the 3D
// scene. Animation comes from whatever group it sits in (squash, tilt, the
// catch scenes) plus the pose it shows, which can change every frame.

const PLANE = new PlaneGeometry(1, 1);

type Anchor = readonly [number, number];

export type ArtPlaneProps = {
  name: ArtName;
  /**
   * Height of the tallest pose, metres; every pose keeps its size relative
   * to it (they were all scaled alike). Ignored when `box` is given.
   */
  height?: number;
  /** A box (w, h metres) every pose is stretched to fill exactly. */
  box?: readonly [number, number];
  /** Which pose; a function is read every frame. */
  frame?: number | (() => number);
  /** The point of the pose that sits at `position`: 0..1 from left, bottom. */
  anchor?: Anchor | ((frame: number) => Anchor);
  /** Mirror left-right (the art faces left). */
  flipX?: boolean;
  position?: readonly [number, number, number];
  opacity?: number;
  renderOrder?: number;
};

export const ArtPlane = ({
  name,
  height = 1,
  box,
  frame = 0,
  anchor = [0.5, 0],
  flipX = false,
  position = [0, 0, 0],
  opacity = 1,
  renderOrder = 0,
}: ArtPlaneProps) => {
  const mesh = useRef<Mesh<PlaneGeometry, MeshBasicMaterial>>(null);
  const frames = artFor(name);
  const tallest = useMemo(
    () => Math.max(1, ...(frames ?? []).map((f) => f.h)),
    [frames]
  );
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: frames?.[0] ? artTexture(frames[0].url) : null,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        opacity,
      }),
    [frames, opacity]
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    const m = mesh.current;
    if (!m || !frames) return;
    const want = typeof frame === 'function' ? frame() : frame;
    const i = Math.max(0, Math.min(frames.length - 1, Math.round(want)));
    const f = frames[i];
    if (!f) return;
    const tex = artTexture(f.url);
    if (m.material.map !== tex) m.material.map = tex;
    const w = box ? box[0] : (f.w / tallest) * height;
    const h = box ? box[1] : (f.h / tallest) * height;
    const [ax, ay] = typeof anchor === 'function' ? anchor(i) : anchor;
    const dir = flipX ? -1 : 1;
    m.scale.set(w * dir, h, 1);
    m.position.set(
      position[0] + (0.5 - ax) * w * dir,
      position[1] + (0.5 - ay) * h,
      position[2]
    );
  });

  if (!frames) return null;
  return (
    <mesh
      ref={mesh}
      geometry={PLANE}
      material={material}
      renderOrder={renderOrder}
      scale={[0, 0, 1]}
    />
  );
};
