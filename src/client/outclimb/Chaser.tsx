import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Group, Mesh } from 'three';
import type { Chaser as ChaserKind } from '../../shared/outclimb/daily';
import { SIM } from '../../shared/outclimb/tuning';
import { LOOKS } from './looks';
import type { Run } from './run';

// Today's chaser, climbing the left face of the tower after Pip. Four
// original characters; each is a handful of low-poly shapes, animated from
// the run every frame.

/** x of the tower's left face at height y (the rock and pillar below 0). */
const leftFaceAt = (run: Run, y: number): number => {
  if (y < -0.6) return -SIM.baseW * 0.4;
  if (y < 0) return -SIM.baseW / 2;
  let best: { x: number; w: number; y: number } | null = null;
  for (const p of run.pieces) {
    if (p.state !== 'placed') continue;
    if (y >= p.y && y < p.y + p.h) return p.x - p.w / 2 + run.swayAt(y);
    if (!best || p.y > best.y) best = p;
  }
  return best ? best.x - best.w / 2 : -SIM.baseW / 2;
};

const Eyes = ({
  color,
  y,
  z,
  gap,
  r,
}: {
  color: string;
  y: number;
  z: number;
  gap: number;
  r: number;
}) => (
  <group position={[0, y, z]}>
    {[-gap, gap].map((x) => (
      <mesh key={x} position={[x, 0, 0]}>
        <sphereGeometry args={[r, 8, 6]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.8}
        />
      </mesh>
    ))}
  </group>
);

const Gloop = ({ body }: { body: string }) => (
  <group>
    <mesh position={[0, 0.45, 0]} scale={[1, 0.85, 0.8]} castShadow>
      <icosahedronGeometry args={[0.55, 2]} />
      <meshStandardMaterial
        color={body}
        roughness={0.3}
        transparent
        opacity={0.92}
      />
    </mesh>
    <mesh position={[0.25, 0.05, 0.2]}>
      <icosahedronGeometry args={[0.12, 1]} />
      <meshStandardMaterial color={body} roughness={0.3} />
    </mesh>
    <group position={[0, 0.55, 0.38]}>
      {[-0.15, 0.15].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh>
            <sphereGeometry args={[0.1, 10, 8]} />
            <meshStandardMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0.02, 0.03, 0.08]}>
            <sphereGeometry args={[0.045, 8, 6]} />
            <meshStandardMaterial color="#1a1a1a" />
          </mesh>
        </group>
      ))}
    </group>
  </group>
);

const Brute = ({ body, eye }: { body: string; eye: string }) => (
  <group>
    <mesh position={[0, 0.45, 0]} rotation={[0, 0, 0.1]} castShadow>
      <boxGeometry args={[0.8, 0.7, 0.6]} />
      <meshStandardMaterial color={body} flatShading />
    </mesh>
    <mesh position={[0.05, 0.98, 0.02]} rotation={[0, 0.2, -0.08]} castShadow>
      <boxGeometry args={[0.5, 0.42, 0.45]} />
      <meshStandardMaterial color={body} flatShading />
    </mesh>
    {[-0.48, 0.48].map((x) => (
      <mesh
        key={x}
        position={[x, 0.55, 0.05]}
        rotation={[0, 0, x > 0 ? -0.5 : 0.5]}
        castShadow
      >
        <boxGeometry args={[0.25, 0.6, 0.25]} />
        <meshStandardMaterial color="#756d64" flatShading />
      </mesh>
    ))}
    <Eyes color={eye} y={1.0} z={0.23} gap={0.12} r={0.05} />
  </group>
);

const BAT_COUNT = 6;
const Swarm = ({
  body,
  eye,
  wings,
}: {
  body: string;
  eye: string;
  wings: RefObject<(Group | null)[]>;
}) => (
  <group>
    {Array.from({ length: BAT_COUNT }, (_, i) => (
      <group
        key={i}
        ref={(g) => {
          wings.current[i] = g;
        }}
      >
        <mesh>
          <icosahedronGeometry args={[0.12, 0]} />
          <meshStandardMaterial color={body} flatShading />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 0.17, 0.02, 0]}
            rotation={[0, 0, side * 0.3]}
          >
            <boxGeometry args={[0.26, 0.02, 0.14]} />
            <meshStandardMaterial color={body} flatShading />
          </mesh>
        ))}
        <Eyes color={eye} y={0.03} z={0.1} gap={0.04} r={0.022} />
      </group>
    ))}
  </group>
);

const Stalker = ({ body, eye }: { body: string; eye: string }) => (
  <group>
    <mesh position={[0, 0.6, 0]} scale={[0.7, 1.3, 0.5]}>
      <icosahedronGeometry args={[0.45, 1]} />
      <meshStandardMaterial
        color={body}
        transparent
        opacity={0.82}
        flatShading
      />
    </mesh>
    {[-0.32, 0.32].map((x) => (
      <mesh
        key={x}
        position={[x, 0.95, 0.05]}
        rotation={[0, 0, x > 0 ? -0.4 : 0.4]}
      >
        <coneGeometry args={[0.07, 0.6, 5]} />
        <meshStandardMaterial color={body} transparent opacity={0.75} />
      </mesh>
    ))}
    <Eyes color={eye} y={0.95} z={0.2} gap={0.1} r={0.05} />
  </group>
);

export const ChaserView = ({
  runRef,
  kind,
}: {
  runRef: { current: Run };
  kind: ChaserKind;
}) => {
  const look = LOOKS[kind];
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const wings = useRef<(Group | null)[]>([]);
  const lastY = useRef(0);
  const glow = useRef<Mesh>(null);

  useFrame(({ clock }, dt) => {
    const run = runRef.current;
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const now = clock.elapsedTime;
    const y = run.chaserY;
    const speed = dt > 0 ? (y - lastY.current) / dt : 0;
    lastY.current = y;
    // Hug the left face, a little in front so it overlaps the tower edge.
    r.position.set(leftFaceAt(run, y) - 0.25, y - 0.4, 0.55);
    // Lunge: a big squash-and-stretch right after a lost block.
    const sinceLunge = run.time - run.lungeAt;
    const lunge =
      sinceLunge >= 0 && sinceLunge < 0.4
        ? Math.sin((sinceLunge / 0.4) * Math.PI)
        : 0;
    let sx: number;
    let sy: number;
    if (kind === 'gloop') {
      const w = Math.sin(now * 5) * 0.06;
      sx = 1 + w + lunge * 0.2;
      sy = 1 - w + lunge * 0.35;
    } else if (kind === 'brute') {
      // Crouch while waiting, stretch while leaping.
      const leaping = speed > 0.6;
      sy = leaping ? 1.15 : 0.92 + Math.sin(now * 3) * 0.02;
      sx = 2 - sy;
      b.rotation.z = Math.sin(now * 2) * 0.05;
    } else if (kind === 'stalker') {
      // Stretches as it speeds up.
      const k = Math.min(1, Math.max(0, speed / 0.6));
      sy = 1 + k * 0.4 + lunge * 0.3;
      sx = 1 - k * 0.15;
      b.rotation.z = Math.sin(now * 1.7) * 0.08;
    } else {
      // Bats circle and flap around the swarm's centre.
      wings.current.forEach((g, i) => {
        if (!g) return;
        const a = now * 2.4 + (i / BAT_COUNT) * Math.PI * 2;
        g.position.set(
          Math.cos(a) * 0.35,
          0.5 + Math.sin(a * 1.7) * 0.25 + (i % 2) * 0.15,
          Math.sin(a) * 0.25
        );
        g.scale.y = 1 + Math.sin(now * 30 + i) * 0.6;
      });
      sx = sy = 1 + lunge * 0.35;
    }
    b.scale.set(sx, sy, 1);
    if (glow.current) glow.current.visible = lunge > 0.05;
  });

  return (
    <group ref={root}>
      <group ref={body}>
        {kind === 'gloop' && <Gloop body={look.body} />}
        {kind === 'brute' && <Brute body={look.body} eye={look.eye} />}
        {kind === 'swarm' && (
          <Swarm body={look.body} eye={look.eye} wings={wings} />
        )}
        {kind === 'stalker' && <Stalker body={look.body} eye={look.eye} />}
      </group>
      {/* A flash on a lunge, so a lost block visibly costs you. */}
      <mesh ref={glow} position={[0, 0.6, -0.1]} visible={false}>
        <icosahedronGeometry args={[0.8, 1]} />
        <meshBasicMaterial color="#ff4d4d" transparent opacity={0.25} />
      </mesh>
    </group>
  );
};
