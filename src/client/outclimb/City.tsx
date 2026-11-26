import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group, Mesh } from 'three';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { BUILDING_LOOKS, STREET } from './looks';
import type { BuildingInfo, Run } from './run';

// The city: the buildings Pip climbs (body, windows, roof), the street, a
// distant skyline and the invaders' ships.

const DEPTH = 1.4;
const GROUND = -12;

/** One building Pip has reached: from the street up to its roof. */
export const BuildingBody = ({ b }: { b: BuildingInfo }) => {
  const look = BUILDING_LOOKS[b.look % BUILDING_LOOKS.length]!;
  const height = b.roof - GROUND;
  const windows = useMemo(() => {
    const out: [number, number][] = [];
    for (let y = b.roof - 1.2; y > GROUND + 1; y -= 1.6)
      for (const x of [-1.4, -0.45, 0.45, 1.4]) out.push([x, y]);
    return out;
  }, [b.roof]);
  return (
    <group position={[b.x, 0, 0]}>
      <mesh position={[0, GROUND + height / 2 - 0.6, -0.3]} receiveShadow>
        <boxGeometry args={[FEEL.buildingWidth, height, DEPTH + 1]} />
        <meshStandardMaterial color={look.wall} flatShading />
      </mesh>
      {windows.map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0.42]}>
          <boxGeometry args={[0.55, 0.75, 0.05]} />
          <meshStandardMaterial
            color={look.window}
            emissive={look.window}
            emissiveIntensity={(i * 7) % 5 === 0 ? 0.6 : 0.05}
          />
        </mesh>
      ))}
      {/* The roof slab the blocks stand on. */}
      <mesh position={[0, b.roof - 0.3, 0]} receiveShadow castShadow>
        <boxGeometry args={[SIM.baseW, 0.6, DEPTH + 0.4]} />
        <meshStandardMaterial color="#77716a" flatShading />
      </mesh>
    </group>
  );
};

/** Street, a far skyline (parallax) and alien ships. */
export const Backdrop = ({ runRef }: { runRef: { current: Run } }) => {
  const far = useRef<Group>(null);
  const ships = useRef<(Group | null)[]>([]);
  const skyline = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        x: -40 + i * 3.4,
        h: 8 + ((i * 7919) % 13) * 2.2,
        w: 2.4 + ((i * 31) % 5) * 0.4,
      })),
    []
  );
  useFrame(({ clock }) => {
    const run = runRef.current;
    const t = clock.elapsedTime;
    // The skyline drifts with the camera, slower: it's far away.
    if (far.current)
      far.current.position.set(run.craneX * 0.6, run.camY * 0.5 - 8, 0);
    ships.current.forEach((g, i) => {
      if (!g) return;
      g.position.set(
        run.craneX * 0.7 + (i - 1) * 9 + Math.sin(t * 0.3 + i) * 2,
        run.camY + 6 + i * 1.5 + Math.sin(t * 0.8 + i * 2) * 0.4,
        -22 - i * 4
      );
      g.rotation.z = Math.sin(t * 0.6 + i) * 0.08;
    });
  });
  return (
    <group>
      <mesh position={[0, GROUND - 0.25, -6]} receiveShadow>
        <boxGeometry args={[400, 0.5, 40]} />
        <meshStandardMaterial color={STREET} flatShading />
      </mesh>
      <group ref={far}>
        {skyline.map((s, i) => (
          <mesh key={i} position={[s.x, s.h / 2, -30]}>
            <boxGeometry args={[s.w, s.h, 2]} />
            <meshStandardMaterial color="#6b6f8c" transparent opacity={0.55} />
          </mesh>
        ))}
      </group>
      {[0, 1, 2].map((i) => (
        <group
          key={i}
          ref={(g) => {
            ships.current[i] = g;
          }}
        >
          <mesh scale={[1, 0.22, 1]}>
            <sphereGeometry args={[2.2, 16, 8]} />
            <meshStandardMaterial
              color="#3d3a4f"
              metalness={0.6}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, 0.35, 0]}>
            <sphereGeometry
              args={[0.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
            <meshStandardMaterial
              color="#9cffd6"
              emissive="#4dffb0"
              emissiveIntensity={0.7}
              transparent
              opacity={0.8}
            />
          </mesh>
          <mesh position={[0, -0.6, 0]} rotation={[0, 0, 0]}>
            <coneGeometry args={[1.4, 3, 12, 1, true]} />
            <meshBasicMaterial color="#b6ffe0" transparent opacity={0.12} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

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
      const toX = run.buildingX - FEEL.buildingWidth / 2 - 0.3;
      const toY = run.chaserY + 0.6;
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
