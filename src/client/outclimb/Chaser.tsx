import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { Group, Mesh } from 'three';
import type { Chaser as AlienKind } from '../../shared/outclimb/daily';
import { LOOKS } from './looks';
import type { Run } from './run';
import { toonify } from './toon';

// The alien, climbing the right face of the tower right below Pip. Four
// original aliens, each a handful of low-poly shapes with its own silhouette
// and colour, animated from the run every frame.

const Glow = ({ color, r }: { color: string; r: number }) => (
  <mesh>
    <sphereGeometry args={[r, 16, 12]} />
    <meshStandardMaterial
      color={color}
      emissive={color}
      emissiveIntensity={1.2}
    />
  </mesh>
);

/** Gloop: a squat, wobbling blob with three eyes on stalks. */
const Gloop = ({ body, eye }: { body: string; eye: string }) => (
  <group>
    <mesh position={[0, 0.42, 0]} scale={[1.1, 0.8, 0.85]} castShadow>
      <sphereGeometry args={[0.55, 24, 16]} />
      <meshStandardMaterial
        color={body}
        roughness={0.25}
        transparent
        opacity={0.93}
      />
    </mesh>
    {[-0.25, 0, 0.25].map((x, i) => (
      <group key={x} position={[x, 0.82 + (i === 1 ? 0.12 : 0), 0.18]}>
        <mesh position={[0, -0.1, 0]}>
          <cylinderGeometry args={[0.03, 0.04, 0.2, 12]} />
          <meshStandardMaterial color={body} />
        </mesh>
        <Glow color={eye} r={0.075} />
        <mesh position={[0, 0, 0.06]}>
          <sphereGeometry args={[0.035, 16, 12]} />
          <meshStandardMaterial color="#14210c" />
        </mesh>
      </group>
    ))}
    {/* Drips */}
    {[-0.35, 0.3].map((x) => (
      <mesh key={x} position={[x, 0.05, 0.25]} scale={[0.6, 1.4, 0.6]}>
        <sphereGeometry args={[0.08, 24, 16]} />
        <meshStandardMaterial color={body} roughness={0.2} />
      </mesh>
    ))}
  </group>
);

/** Brute: a hulking rock-skinned alien with horns and glowing eyes. */
const Brute = ({ body, eye }: { body: string; eye: string }) => (
  <group>
    <mesh position={[0, 0.5, 0]} rotation={[0, 0, 0.08]} castShadow>
      <boxGeometry args={[0.95, 0.8, 0.65]} />
      <meshStandardMaterial color={body} />
    </mesh>
    <mesh position={[0.05, 1.05, 0.04]} rotation={[0, 0.2, -0.06]} castShadow>
      <boxGeometry args={[0.55, 0.42, 0.48]} />
      <meshStandardMaterial color={body} />
    </mesh>
    {[-0.22, 0.28].map((x) => (
      <mesh
        key={x}
        position={[x, 1.33, 0]}
        rotation={[0, 0, x > 0 ? -0.5 : 0.5]}
      >
        <coneGeometry args={[0.07, 0.32, 12]} />
        <meshStandardMaterial color="#e8dcc6" />
      </mesh>
    ))}
    {[-0.58, 0.58].map((x) => (
      <mesh
        key={x}
        position={[x, 0.55, 0.08]}
        rotation={[0, 0, x > 0 ? -0.6 : 0.6]}
        castShadow
      >
        <boxGeometry args={[0.3, 0.72, 0.3]} />
        <meshStandardMaterial color={body} />
      </mesh>
    ))}
    <group position={[0, 1.08, 0.26]}>
      {[-0.13, 0.13].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Glow color={eye} r={0.06} />
        </group>
      ))}
    </group>
  </group>
);

const DRONES = 7;
/** Swarm: a cloud of small winged drones, each with a glowing eye. */
const Swarm = ({ body, eye }: { body: string; eye: string }) => {
  const drones = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    drones.current.forEach((g, i) => {
      if (!g) return;
      const a = now * 2.6 + (i / DRONES) * Math.PI * 2;
      g.position.set(
        Math.cos(a) * 0.4,
        0.55 + Math.sin(a * 1.7) * 0.28 + (i % 2) * 0.15,
        Math.sin(a) * 0.25
      );
      g.scale.y = 1 + Math.sin(now * 34 + i) * 0.5;
    });
  });
  return (
    <group>
      {Array.from({ length: DRONES }, (_, i) => (
        <group
          key={i}
          ref={(g) => {
            drones.current[i] = g;
          }}
        >
          <mesh scale={[1, 0.8, 1.3]}>
            <sphereGeometry args={[0.12, 24, 16]} />
            <meshStandardMaterial color={body} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.16, 0.05, 0]}
              rotation={[0, 0, side * 0.4]}
            >
              <boxGeometry args={[0.22, 0.015, 0.12]} />
              <meshStandardMaterial color="#f0c7ff" transparent opacity={0.6} />
            </mesh>
          ))}
          <group position={[0, 0.02, 0.12]}>
            <Glow color={eye} r={0.035} />
          </group>
        </group>
      ))}
    </group>
  );
};

/** Stalker: tall, thin and dark, with one huge eye. */
const Stalker = ({ body, eye }: { body: string; eye: string }) => (
  <group>
    <mesh position={[0, 0.7, 0]} scale={[0.5, 1.6, 0.4]}>
      <sphereGeometry args={[0.45, 24, 16]} />
      <meshStandardMaterial
        color={body}

        transparent
        opacity={0.92}
      />
    </mesh>
    {[-0.28, 0.28].map((x) => (
      <mesh
        key={x}
        position={[x, 1.05, 0.05]}
        rotation={[0, 0, x > 0 ? -0.35 : 0.35]}
      >
        <cylinderGeometry args={[0.03, 0.05, 0.95, 12]} />
        <meshStandardMaterial color={body} />
      </mesh>
    ))}
    <group position={[0, 1.25, 0.2]}>
      <Glow color={eye} r={0.13} />
      <mesh position={[0, 0, 0.1]} scale={[0.4, 1, 1]}>
        <sphereGeometry args={[0.06, 16, 12]} />
        <meshStandardMaterial color="#0b0712" />
      </mesh>
    </group>
  </group>
);

/** One alien's model, in its own colours. */
export const AlienModel = ({ kind }: { kind: AlienKind }) => {
  const look = LOOKS[kind];
  if (kind === 'gloop') return <Gloop body={look.body} eye={look.eye} />;
  if (kind === 'brute') return <Brute body={look.body} eye={look.eye} />;
  if (kind === 'swarm') return <Swarm body={look.body} eye={look.eye} />;
  return <Stalker body={look.body} eye={look.eye} />;
};

export const ChaserView = ({
  runRef,
  kind,
}: {
  runRef: { current: Run };
  kind: AlienKind;
}) => {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const lastY = useRef(0);
  const flash = useRef<Mesh>(null);
  const stars = useRef<Group>(null);
  // Cel-shaded and inked, like the key art (again for each new alien).
  useLayoutEffect(() => {
    const b = body.current;
    return b ? toonify(b, { ink: 0.03, minInk: 0.08 }) : undefined;
  }, [kind]);

  useFrame(({ clock }, dt) => {
    const run = runRef.current;
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const now = clock.elapsedTime;
    const y = run.chaserY;
    const speed = dt > 0 ? (y - lastY.current) / dt : 0;
    lastY.current = y;
    // Hug the right face below Pip (mirrored: the models face right). Its
    // head reaches Pip's feet just as it catches Pip.
    r.position.set(run.faceAt(y - 1.0, 1) + 0.3, y - 1.35, 0.55);
    r.scale.x = -1;
    // Pop in when it arrives; squash-stretch on a lunge; recoil on a hit.
    const appear = Math.min(1, (run.time - run.alienAt) / 0.35);
    const sinceLunge = run.time - run.lungeAt;
    const lunge =
      sinceLunge >= 0 && sinceLunge < 0.4
        ? Math.sin((sinceLunge / 0.4) * Math.PI)
        : 0;
    const sinceHit = run.time - run.hitAt;
    const hit = sinceHit >= 0 && sinceHit < 0.3 ? 1 - sinceHit / 0.3 : 0;
    const stunned = run.clockMs < run.stunUntil;
    let sx: number;
    let sy: number;
    if (kind === 'gloop') {
      const w = Math.sin(now * 5) * 0.07;
      sx = 1 + w + lunge * 0.2;
      sy = 1 - w + lunge * 0.35;
    } else if (kind === 'brute') {
      // Crouch while waiting, stretch while leaping.
      const leaping = speed > 0.6;
      sy = leaping ? 1.15 : 0.92 + Math.sin(now * 3) * 0.02;
      sx = 2 - sy;
    } else if (kind === 'stalker') {
      // Stretches as it speeds up.
      const k = Math.min(1, Math.max(0, speed / 0.6));
      sy = 1 + k * 0.4 + lunge * 0.3;
      sx = 1 - k * 0.15;
    } else {
      sx = sy = 1 + lunge * 0.35;
    }
    const pop =
      appear < 1 ? 0.4 + appear * 0.6 + Math.sin(appear * Math.PI) * 0.3 : 1;
    b.scale.set(sx * pop, sy * pop, pop);
    b.rotation.z =
      (stunned ? Math.sin(now * 9) * 0.25 : Math.sin(now * 1.7) * 0.06) -
      hit * 0.5;
    b.position.y = -hit * 0.3;
    if (flash.current) flash.current.visible = lunge > 0.05 || hit > 0;
    if (stars.current) {
      stars.current.visible = stunned;
      stars.current.rotation.y = now * 6;
    }
  });

  return (
    <group ref={root}>
      <group ref={body}>
        <AlienModel kind={kind} />
      </group>
      {/* A flash when it lunges at Pip or a bolt hits it. */}
      <mesh ref={flash} position={[0, 0.6, -0.1]} visible={false}>
        <sphereGeometry args={[0.85, 24, 16]} />
        <meshBasicMaterial color="#fff1a8" transparent opacity={0.3} />
      </mesh>
      {/* Dizzy stars while it's stunned. */}
      <group ref={stars} position={[0, 1.55, 0]} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh
            key={i}
            position={[
              Math.cos((i / 3) * Math.PI * 2) * 0.35,
              0,
              Math.sin((i / 3) * Math.PI * 2) * 0.35,
            ]}
          >
            <octahedronGeometry args={[0.08, 0]} />
            <meshBasicMaterial color="#ffe14d" />
          </mesh>
        ))}
      </group>
    </group>
  );
};
