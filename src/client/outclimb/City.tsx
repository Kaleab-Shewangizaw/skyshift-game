import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Group,
  type Mesh,
} from 'three';
import facadeUrl from '../assets/tex-building.jpg?inline';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { BUILDING_LOOKS, STREET } from './looks';
import type { BuildingInfo, Run } from './run';
import { toonify } from './toon';

// The city: the building Pip's tower stands on (body, windows, roof), the street, a
// distant skyline and the invaders' ships.

const DEPTH = 1.4;
const GROUND = -12;

/** The building under the tower: from the street up to its roof. */
export const BuildingBody = ({ b }: { b: BuildingInfo }) => {
  const look = BUILDING_LOOKS[b.look % BUILDING_LOOKS.length]!;
  const height = b.roof - GROUND;
  const root = useRef<Group>(null);
  useLayoutEffect(() => {
    const r = root.current;
    return r ? toonify(r, { ink: 0.05 }) : undefined;
  }, []);
  // The generated facade, tiled about every 2.3 m.
  const facade = useMemo(() => {
    const t = new TextureLoader().load(facadeUrl);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(FEEL.buildingWidth / 2.3, height / 2.3);
    t.anisotropy = 4;
    return t;
  }, [height]);
  return (
    <group ref={root} position={[b.x, 0, 0]}>
      <mesh position={[0, GROUND + height / 2 - 0.6, -0.3]} receiveShadow>
        <boxGeometry args={[FEEL.buildingWidth, height, DEPTH + 1]} />
        <meshStandardMaterial color={look.wall} map={facade} roughness={0.85} />
      </mesh>
      {/* The roof slab the blocks stand on. */}
      <mesh position={[0, b.roof - 0.3, 0]} receiveShadow castShadow>
        <boxGeometry args={[SIM.baseW, 0.6, DEPTH + 0.4]} />
        <meshStandardMaterial color="#77716a" flatShading />
      </mesh>
    </group>
  );
};

/** The street, and the alien ships hovering over the city. */
export const Backdrop = ({ runRef }: { runRef: { current: Run } }) => {
  const ships = useRef<(Group | null)[]>([]);
  const lights = useRef<(Mesh | null)[]>([]);
  useLayoutEffect(() => {
    const undo = ships.current.map((g) =>
      g ? toonify(g, { ink: 0.06, minInk: 0.3 }) : () => undefined
    );
    return () => undo.forEach((u) => u());
  }, []);
  useFrame(({ clock }) => {
    const run = runRef.current;
    const t = clock.elapsedTime;
    ships.current.forEach((g, i) => {
      if (!g) return;
      g.position.set(
        run.camX + (i - 1) * 10 + Math.sin(t * 0.3 + i) * 2.5,
        run.camY + 7 + i * 1.8 + Math.sin(t * 0.8 + i * 2) * 0.4,
        -24 - i * 5
      );
      g.rotation.z = Math.sin(t * 0.6 + i) * 0.08;
      g.rotation.y = t * 0.4;
    });
    // Rim lights chase round each hull.
    lights.current.forEach((m, k) => {
      if (m) m.scale.setScalar(0.6 + 0.6 * Math.max(0, Math.sin(t * 6 - k)));
    });
  });
  return (
    <group>
      <mesh position={[0, GROUND - 0.25, -6]} receiveShadow>
        <boxGeometry args={[400, 0.5, 40]} />
        <meshBasicMaterial color={STREET} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <group
          key={i}
          ref={(g) => {
            ships.current[i] = g;
          }}
        >
          <mesh scale={[1, 0.24, 1]}>
            <sphereGeometry args={[2.2, 24, 10]} />
            <meshStandardMaterial color="#d6d0ea" />
          </mesh>
          <mesh position={[0, -0.25, 0]} scale={[1, 0.2, 1]}>
            <sphereGeometry args={[1.3, 16, 8]} />
            <meshStandardMaterial color="#8f88b0" />
          </mesh>
          <mesh position={[0, 0.38, 0]}>
            <sphereGeometry
              args={[0.85, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
            <meshStandardMaterial
              color="#8af59a"
              emissive="#4ddf6a"
              emissiveIntensity={0.4}
            />
          </mesh>
          {Array.from({ length: 8 }, (_, k) => (
            <mesh
              key={k}
              ref={(m) => {
                lights.current[i * 8 + k] = m;
              }}
              position={[
                Math.cos((k / 8) * Math.PI * 2) * 2.05,
                0,
                Math.sin((k / 8) * Math.PI * 2) * 2.05,
              ]}
            >
              <sphereGeometry args={[0.12, 6, 4]} />
              <meshBasicMaterial color="#ffe36b" fog={false} />
            </mesh>
          ))}
          <mesh position={[0, -1.7, 0]}>
            <coneGeometry args={[1.5, 3, 16, 1, true]} />
            <meshBasicMaterial
              color="#9dffb0"
              transparent
              opacity={0.16}
              depthWrite={false}
            />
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
