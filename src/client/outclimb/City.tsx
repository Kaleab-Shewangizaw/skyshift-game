import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  type Group,
  type Mesh,
} from 'three';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { makeRng } from '../../shared/rng';
import { BUILDING_LOOKS, GROUND, STREET } from './looks';
import type { BuildingInfo, Run } from './run';
import { INK, toonify } from './toon';

// The city: the building Pip's tower stands on (body, windows, roof) and the
// street. The skyline behind is in Sky.tsx.

const DEPTH = 1.4;

/** Floors drawn in one facade tile (it repeats up the building). */
const TILE_FLOORS = 4;
/** One floor's height, metres (the tile is as wide as the building). */
const FLOOR_M = FEEL.buildingWidth / TILE_FLOORS;

/**
 * The building's front, drawn like the key art: flat wall, a darker ledge
 * between floors, rounded windows with a navy outline, some lit, some dark,
 * each with a glare streak.
 */
const makeFacade = (look: (typeof BUILDING_LOOKS)[number], seed: number) => {
  const px = 512;
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const g = c.getContext('2d');
  if (g) {
    const rng = makeRng(seed);
    const floor = px / TILE_FLOORS;
    g.fillStyle = look.wall;
    g.fillRect(0, 0, px, px);
    for (let f = 0; f < TILE_FLOORS; f++) {
      const y0 = f * floor;
      g.fillStyle = look.ledge;
      g.fillRect(0, y0 + floor - 12, px, 12);
      for (let w = 0; w < 4; w++) {
        const ww = 74;
        const wh = 70;
        const x = 22 + w * 124;
        const y = y0 + 22;
        const lit = rng() < 0.45;
        g.beginPath();
        g.roundRect(x, y, ww, wh, 14);
        g.fillStyle = lit ? look.lit : look.dark;
        g.fill();
        // Glare.
        g.save();
        g.clip();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath();
        g.moveTo(x + ww * 0.15, y + wh);
        g.lineTo(x + ww * 0.45, y);
        g.lineTo(x + ww * 0.62, y);
        g.lineTo(x + ww * 0.32, y + wh);
        g.fill();
        g.restore();
        g.lineWidth = 8;
        g.strokeStyle = INK;
        g.beginPath();
        g.roundRect(x, y, ww, wh, 14);
        g.stroke();
        // Sill.
        g.fillStyle = INK;
        g.fillRect(x - 6, y + wh + 2, ww + 12, 7);
      }
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
};

/** The building under the tower: from the street up to its roof. */
export const BuildingBody = ({ b }: { b: BuildingInfo }) => {
  const look = BUILDING_LOOKS[b.look % BUILDING_LOOKS.length]!;
  const height = b.roof - GROUND;
  const root = useRef<Group>(null);
  useLayoutEffect(() => {
    const r = root.current;
    return r ? toonify(r, { ink: 0.05 }) : undefined;
  }, []);
  // The facade: one tile across, repeating up the building.
  const facade = useMemo(() => {
    const t = makeFacade(look, b.look + 7);
    const tiles = height / (FLOOR_M * TILE_FLOORS);
    t.repeat.set(1, tiles);
    // End on a whole floor at the roof, so no window is cut in half there.
    t.offset.y = Math.ceil(tiles) - tiles;
    return t;
  }, [height, look, b.look]);
  useEffect(() => () => facade.dispose(), [facade]);
  return (
    <group ref={root} position={[b.x, 0, 0]}>
      <mesh position={[0, GROUND + height / 2 - 0.6, -0.3]} receiveShadow>
        <boxGeometry args={[FEEL.buildingWidth, height, DEPTH + 1]} />
        <meshStandardMaterial color="#ffffff" map={facade} roughness={0.85} />
      </mesh>
      {/* The roof slab the blocks stand on. */}
      <mesh position={[0, b.roof - 0.3, 0]} receiveShadow castShadow>
        <boxGeometry args={[SIM.baseW, 0.6, DEPTH + 0.4]} />
        <meshStandardMaterial color={look.ledge} />
      </mesh>
    </group>
  );
};

/** The street at the foot of the building. */
export const Backdrop = () => (
  <mesh position={[0, GROUND - 0.25, -6]} receiveShadow>
    <boxGeometry args={[400, 0.5, 40]} />
    <meshBasicMaterial color={STREET} />
  </mesh>
);

/** Bolts in flight, from Pip to the alien. */
export const Bolts = ({ runRef }: { runRef: { current: Run } }) => {
  const refs = useRef<(Mesh | null)[]>([]);
  useFrame(() => {
    const run = runRef.current;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const b = run.bolts[i];
      if (!b || b.hit) {
        m.visible = false;
        return;
      }
      const k = Math.min(1, ((run.time - b.at) * 1000) / FEEL.boltMs);
      const toX = run.faceAt(run.chaserY - 1, 1) + 0.3;
      const toY = run.chaserY - 0.6;
      m.visible = true;
      m.position.set(
        b.fromX + (toX - b.fromX) * k,
        b.fromY + (toY - b.fromY) * k + Math.sin(k * Math.PI) * 1.4,
        0.8
      );
      m.rotation.z = k * 20;
    });
  });
  return (
    <group>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          visible={false}
        >
          <cylinderGeometry args={[0.1, 0.1, 0.16, 6]} />
          <meshStandardMaterial
            color="#d9d9d9"
            metalness={0.8}
            roughness={0.3}
            emissive="#ffd84d"
            emissiveIntensity={0.4}
          />
        </mesh>
      ))}
    </group>
  );
};
