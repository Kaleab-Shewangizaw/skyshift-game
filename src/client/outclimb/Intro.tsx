import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type { Group, PerspectiveCamera } from 'three';
import type { Chaser } from '../../shared/outclimb/daily';
import { practiceConfig } from '../../shared/outclimb/daily';
import { sfx } from '../lib/sfx';
import { AlienModel } from './Chaser';
import { Pip } from './Pip';
import { Run } from './run';

// The first-play intro: three comic panels, one line each, ~7 s, skippable.
// (1) ships over the city at dawn, (2) the operator jumps into the crane
// cab, (3) an alien turns toward Pip.

const SHOT_MS = 2400;
const LINES = [
  'They came at dawn.',
  'You got to the crane.',
  'Then one of them saw Pip.',
];

/** The intro's own camera move, per shot. */
const ShotCamera = ({ shot }: { shot: number }) => {
  const start = useRef<number | null>(null);
  useFrame(({ camera, clock }) => {
    if (!('isPerspectiveCamera' in camera)) return;
    const cam: PerspectiveCamera = camera;
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    if (shot === 0) {
      cam.position.set(0, 3 + t * 0.4, 20 - t * 1.4);
      cam.lookAt(0, 7, 0);
    } else if (shot === 1) {
      cam.position.set(4.5 - t * 0.6, 10.5, 7 - t * 0.5);
      cam.lookAt(0, 10, 0);
    } else {
      // Pull in slowly on Pip and the alien.
      cam.position.set(t * 0.15, 1.3, 8.5 - t * 0.8);
      cam.lookAt(0, 0.7, 0);
    }
  });
  return null;
};

/** Shot 1: the skyline at dawn, saucers coming down. */
const Ships = () => {
  const ships = useRef<(Group | null)[]>([]);
  const start = useRef<number | null>(null);
  useFrame(({ clock }) => {
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    ships.current.forEach((g, i) => {
      if (!g) return;
      g.position.set(
        (i - 1) * 7,
        16 - Math.min(1, t / 2) * 5 + i * 1.2,
        -4 - i * 3
      );
      g.rotation.z = Math.sin(t + i) * 0.08;
    });
  });
  return (
    <group>
      {Array.from({ length: 18 }, (_, i) => (
        <mesh
          key={i}
          position={[-17 + i * 2, (4 + ((i * 7) % 9)) / 2, -2 - (i % 3)]}
        >
          <boxGeometry args={[1.7, 4 + ((i * 7) % 9), 1.5]} />
          <meshStandardMaterial color="#3e3550" />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => (
        <group
          key={i}
          ref={(g) => {
            ships.current[i] = g;
          }}
        >
          <mesh scale={[1, 0.22, 1]}>
            <sphereGeometry args={[2.4, 16, 8]} />
            <meshStandardMaterial
              color="#2f2c3d"
              metalness={0.6}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, 0.4, 0]}>
            <sphereGeometry
              args={[0.9, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
            <meshStandardMaterial
              color="#9cffd6"
              emissive="#4dffb0"
              emissiveIntensity={0.9}
            />
          </mesh>
          <mesh position={[0, -4, 0]}>
            <coneGeometry args={[2.4, 8, 14, 1, true]} />
            <meshBasicMaterial color="#b6ffe0" transparent opacity={0.16} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** Shot 2: the crane cab; the operator hops in. */
const Cab = () => {
  const op = useRef<Group>(null);
  const start = useRef<number | null>(null);
  useFrame(({ clock }) => {
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    const g = op.current;
    if (!g) return;
    // Run along the platform, then a hop through the cab door.
    const k = Math.min(1, Math.max(0, (t - 0.5) / 0.7));
    g.position.set(2.2 - k * 2.2, 9.6 + Math.sin(k * Math.PI) * 0.9, 0.2);
    g.visible = t < 1.25;
    g.rotation.z = k * 0.4;
  });
  return (
    <group>
      <mesh position={[0, 5, -0.3]}>
        <boxGeometry args={[0.8, 10, 0.8]} />
        <meshStandardMaterial color="#e8b031" flatShading />
      </mesh>
      <mesh position={[0, 10.3, 0]}>
        <boxGeometry args={[1.6, 1.4, 1.4]} />
        <meshStandardMaterial color="#e8b031" flatShading />
      </mesh>
      <mesh position={[0.2, 10.5, 0.71]}>
        <boxGeometry args={[0.9, 0.6, 0.02]} />
        <meshStandardMaterial
          color="#9fd3f2"
          emissive="#9fd3f2"
          emissiveIntensity={0.3}
        />
      </mesh>
      <mesh position={[3, 11.3, -0.2]}>
        <boxGeometry args={[9, 0.35, 0.35]} />
        <meshStandardMaterial color="#e8b031" flatShading />
      </mesh>
      <mesh position={[1.6, 9.45, 0]}>
        <boxGeometry args={[2, 0.12, 0.9]} />
        <meshStandardMaterial color="#555" />
      </mesh>
      {/* The operator: hi-vis vest and a hard hat. */}
      <group ref={op}>
        <mesh position={[0, 0.25, 0]}>
          <boxGeometry args={[0.3, 0.4, 0.22]} />
          <meshStandardMaterial color="#ff7a1a" flatShading />
        </mesh>
        <mesh position={[0, 0.58, 0]}>
          <icosahedronGeometry args={[0.15, 1]} />
          <meshStandardMaterial color="#e0b088" flatShading />
        </mesh>
        <mesh position={[0, 0.7, 0]}>
          <sphereGeometry
            args={[0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial color="#ffd23f" />
        </mesh>
        {[-0.08, 0.08].map((x) => (
          <mesh key={x} position={[x, -0.05, 0]}>
            <boxGeometry args={[0.1, 0.25, 0.1]} />
            <meshStandardMaterial color="#2b3a55" />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/** Shot 3: on a rooftop, an alien turns toward Pip. */
const Spotted = ({
  alien,
  runRef,
}: {
  alien: Chaser;
  runRef: { current: Run };
}) => {
  const turn = useRef<Group>(null);
  const start = useRef<number | null>(null);
  useFrame(({ clock }) => {
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    const k = Math.min(1, Math.max(0, (t - 0.5) / 0.6));
    if (turn.current)
      turn.current.rotation.y = Math.PI * (1 - k * k * (3 - 2 * k)) * 0.9 - 0.4;
  });
  return (
    <group>
      <mesh position={[0, -0.3, 0]}>
        <boxGeometry args={[10, 0.6, 4]} />
        <meshStandardMaterial color="#77716a" flatShading />
      </mesh>
      <Pip runRef={runRef} />
      <group ref={turn} position={[0.75, 0, -0.4]} scale={0.95}>
        <AlienModel kind={alien} />
      </group>
    </group>
  );
};

export const Intro = ({
  alien,
  onDone,
}: {
  alien: Chaser;
  onDone: () => void;
}) => {
  const [shot, setShot] = useState(0);
  // A still Pip for the last panel, panicking.
  const [runRef] = useState(() => {
    const run = new Run(practiceConfig(1), {
      onPieces: () => {},
      onHud: () => {},
      onPop: () => {},
    });
    run.pip.x = -0.85;
    run.pip.face = 1;
    run.pip.panic = true;
    return { current: run };
  });

  useEffect(() => {
    if (shot >= LINES.length) {
      onDone();
      return;
    }
    if (shot === 2) sfx.sting(alien);
    else sfx.click();
    const id = setTimeout(() => setShot((s) => s + 1), SHOT_MS);
    return () => clearTimeout(id);
  }, [shot, alien, onDone]);

  if (shot >= LINES.length) return null;
  const sky = ['#f6b58a', '#f9d4a8', '#d9b8c8'][shot];
  return (
    <div
      className="absolute inset-0 z-40 bg-[#1d1a26] p-4"
      onPointerDown={() => setShot((s) => s + 1)}
      role="dialog"
      aria-label="Intro"
    >
      <div
        key={shot}
        className="sheet-in relative h-full overflow-hidden rounded-sm border-[6px] border-white shadow-2xl"
        style={{ transform: `rotate(${[-1.2, 0.8, -0.6][shot]}deg)` }}
      >
        <Canvas camera={{ fov: 45, position: [0, 3, 20] }} dpr={[1, 1.5]}>
          <color attach="background" args={[sky ?? '#f6b58a']} />
          <hemisphereLight args={['#fff1e0', '#3e3550', 1.3]} />
          <directionalLight position={[5, 10, 8]} intensity={1.5} />
          <ShotCamera shot={shot} />
          {shot === 0 && <Ships />}
          {shot === 1 && <Cab />}
          {shot === 2 && <Spotted alien={alien} runRef={runRef} />}
        </Canvas>
        {/* Halftone dots, for the comic look. */}
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(#000 1px, transparent 1.2px)',
            backgroundSize: '6px 6px',
          }}
        />
        <div className="absolute left-3 top-3 max-w-[80%] -rotate-1 border-[3px] border-black bg-[#ffe14d] px-3 py-2 text-xl font-black uppercase leading-tight text-black shadow-[4px_4px_0_#000]">
          {LINES[shot]}
        </div>
      </div>
      <button
        className="chip absolute right-6 top-9 z-50 px-3 py-1 text-xs font-extrabold"
        onPointerDown={(e) => {
          e.stopPropagation();
          onDone();
        }}
        aria-label="Skip the intro"
      >
        Skip intro
      </button>
    </div>
  );
};
