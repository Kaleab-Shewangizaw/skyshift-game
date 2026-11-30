import { useLayoutEffect, useMemo, useRef, type JSX } from 'react';
import type { Group } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { JUNK_DEPTH, type JunkKind } from './junkKinds';
import { toonify, INK } from './toon';

// What the crane drops: whatever it can grab in the invaded city. Every
// piece fills the same footprint (w × h, origin at its bottom centre) so the
// stacking rules don't change; only the look does.

/** A rounded box, centred at `p`. */
const RBox = ({
  s,
  p = [0, 0, 0],
  r = 0.06,
  color,
  emissive,
}: {
  s: [number, number, number];
  p?: [number, number, number];
  r?: number;
  color: string;
  emissive?: string;
}) => {
  const [x, y, z] = s;
  const geo = useMemo(
    () => new RoundedBoxGeometry(x, y, z, 3, Math.min(r, x / 2, y / 2, z / 2)),
    [x, y, z, r]
  );
  return (
    <mesh geometry={geo} position={p}>
      <meshStandardMaterial
        color={color}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissive ? 0.6 : 0}
      />
    </mesh>
  );
};

const Wheel = ({ x, r = 0.17 }: { x: number; r?: number }) => (
  <group position={[x, r, JUNK_DEPTH / 2 - 0.1]}>
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[r, r, 0.16, 20]} />
      <meshStandardMaterial color={INK} />
    </mesh>
    <mesh position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[r * 0.45, r * 0.45, 0.03, 16]} />
      <meshStandardMaterial color="#d9d4e6" />
    </mesh>
  </group>
);

const D = JUNK_DEPTH;
const F = D / 2;

const Crate = ({ w, h }: { w: number; h: number }) => (
  <group>
    <RBox s={[w, h, D]} p={[0, h / 2, 0]} color="#f0b45e" r={0.05} />
    {/* Planks: a frame and a cross brace on the front. */}
    {[0.1, h - 0.1].map((y) => (
      <RBox
        key={y}
        s={[w, 0.12, 0.06]}
        p={[0, y, F]}
        color="#c47a3a"
        r={0.03}
      />
    ))}
    {[-w / 2 + 0.08, w / 2 - 0.08].map((x) => (
      <RBox
        key={x}
        s={[0.12, h, 0.06]}
        p={[x, h / 2, F]}
        color="#c47a3a"
        r={0.03}
      />
    ))}
    <group
      position={[0, h / 2, F + 0.02]}
      rotation={[0, 0, Math.atan2(h - 0.2, w - 0.2)]}
    >
      <RBox
        s={[Math.hypot(w - 0.2, h - 0.2), 0.11, 0.05]}
        color="#c47a3a"
        r={0.03}
      />
    </group>
  </group>
);

const Car = ({ w, h }: { w: number; h: number }) => (
  <group>
    <RBox
      s={[w, h * 0.5, D]}
      p={[0, 0.17 + h * 0.2, 0]}
      color="#ff6b6b"
      r={0.14}
    />
    <RBox
      s={[w * 0.55, h * 0.42, D * 0.9]}
      p={[-0.05, h * 0.78, 0]}
      color="#ff6b6b"
      r={0.14}
    />
    {/* Windows */}
    <RBox
      s={[w * 0.2, h * 0.26, 0.04]}
      p={[-0.3, h * 0.79, D * 0.45]}
      color="#bfe9ff"
      r={0.04}
    />
    <RBox
      s={[w * 0.2, h * 0.26, 0.04]}
      p={[0.18, h * 0.79, D * 0.45]}
      color="#bfe9ff"
      r={0.04}
    />
    {/* Lights */}
    <RBox
      s={[0.1, 0.1, 0.3]}
      p={[w / 2 - 0.02, h * 0.4, 0.35]}
      color="#fff3a8"
      emissive="#ffd84d"
      r={0.04}
    />
    <RBox
      s={[0.08, 0.08, 0.25]}
      p={[-w / 2 + 0.02, h * 0.4, 0.35]}
      color="#ff4d5a"
      r={0.03}
    />
    <Wheel x={-w / 2 + 0.42} />
    <Wheel x={w / 2 - 0.42} />
  </group>
);

const Fridge = ({ w, h }: { w: number; h: number }) => (
  <group>
    {/* Lying on its side: the doors face the camera. */}
    <RBox s={[w, h, D]} p={[0, h / 2, 0]} color="#f2f0f7" r={0.16} />
    <RBox
      s={[0.04, h * 0.8, 0.04]}
      p={[-w * 0.18, h / 2, F]}
      color="#c8c2da"
      r={0.02}
    />
    <RBox
      s={[w * 0.3, 0.07, 0.07]}
      p={[-w * 0.35, h * 0.62, F + 0.02]}
      color="#8f88b0"
      r={0.03}
    />
    <RBox
      s={[w * 0.4, 0.07, 0.07]}
      p={[w * 0.12, h * 0.62, F + 0.02]}
      color="#8f88b0"
      r={0.03}
    />
    {/* Magnets */}
    <RBox
      s={[0.12, 0.12, 0.04]}
      p={[w * 0.28, h * 0.3, F + 0.01]}
      color="#ffd23f"
      r={0.04}
    />
    <RBox
      s={[0.12, 0.12, 0.04]}
      p={[w * 0.4, h * 0.36, F + 0.01]}
      color="#4ea8f5"
      r={0.04}
    />
  </group>
);

const Dumpster = ({ w, h }: { w: number; h: number }) => (
  <group>
    <RBox
      s={[w * 0.96, h * 0.72, D * 0.94]}
      p={[0, 0.12 + h * 0.34, 0]}
      color="#4fc27a"
      r={0.06}
    />
    <RBox
      s={[w, h * 0.14, D]}
      p={[0, h - h * 0.07, 0]}
      color="#2e8f55"
      r={0.05}
    />
    {/* Ribs */}
    {[-0.5, 0, 0.5].map((x) => (
      <RBox
        key={x}
        s={[0.1, h * 0.62, 0.05]}
        p={[x, 0.12 + h * 0.34, F - 0.02]}
        color="#3aa863"
        r={0.03}
      />
    ))}
    <Wheel x={-w / 2 + 0.3} r={0.12} />
    <Wheel x={w / 2 - 0.3} r={0.12} />
  </group>
);

const Couch = ({ w, h }: { w: number; h: number }) => (
  <group>
    <RBox s={[w, h * 0.45, D]} p={[0, h * 0.225, 0]} color="#a77be8" r={0.12} />
    <RBox
      s={[w, h, D * 0.3]}
      p={[0, h / 2, -D * 0.35]}
      color="#9468d8"
      r={0.12}
    />
    {[-1, 1].map((sd) => (
      <RBox
        key={sd}
        s={[0.28, h * 0.72, D]}
        p={[sd * (w / 2 - 0.14), h * 0.36, 0]}
        color="#9468d8"
        r={0.12}
      />
    ))}
    {[-0.37, 0.37].map((x) => (
      <RBox
        key={x}
        s={[0.7, 0.2, D * 0.62]}
        p={[x, h * 0.52, 0.12]}
        color="#c4a3f5"
        r={0.09}
      />
    ))}
  </group>
);

const Vending = ({ w, h }: { w: number; h: number }) => (
  <group>
    {/* Knocked over: the glass front faces the camera. */}
    <RBox s={[w, h, D]} p={[0, h / 2, 0]} color="#4ea8f5" r={0.08} />
    <RBox
      s={[w * 0.6, h * 0.66, 0.05]}
      p={[-w * 0.14, h / 2, F]}
      color="#d8f3ff"
      emissive="#bfeaff"
      r={0.05}
    />
    {[0.33, 0.5, 0.67].map((y) => (
      <RBox
        key={y}
        s={[w * 0.5, 0.04, 0.04]}
        p={[-w * 0.14, h * y, F + 0.03]}
        color="#8fcff5"
        r={0.02}
      />
    ))}
    {[0.68, 0.5, 0.32].map((y, i) => (
      <RBox
        key={y}
        s={[0.1, 0.1, 0.05]}
        p={[w * 0.33, h * y, F]}
        color={['#ff4d5a', '#ffd23f', '#4fc27a'][i]!}
        r={0.04}
      />
    ))}
  </group>
);

const MODELS: Record<JunkKind, (p: { w: number; h: number }) => JSX.Element> = {
  crate: Crate,
  car: Car,
  fridge: Fridge,
  dumpster: Dumpster,
  couch: Couch,
  vending: Vending,
};

/** One piece of junk, toon-shaded and inked; origin at its bottom centre. */
export const Junk = ({
  kind,
  w,
  h,
}: {
  kind: JunkKind;
  w: number;
  h: number;
}) => {
  const g = useRef<Group>(null);
  useLayoutEffect(() => {
    const root = g.current;
    return root ? toonify(root, { ink: 0.03 }) : undefined;
  }, [kind]);
  const Model = MODELS[kind];
  return (
    <group ref={g}>
      <Model w={w} h={h} />
    </group>
  );
};
