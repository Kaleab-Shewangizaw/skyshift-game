import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh } from 'three';
import { MOVES, movePose, type MoveKind } from './moves';
import type { Run } from './run';

// The PERFECT moves in flight (see moves.ts): a spinning wrench, a pebble, a
// rocket, an anvil from the sky, a wrecking ball on a chain. The drop kick
// is Pip (the 'dive' state), so nothing is drawn for it here.

/** At most this many moves on screen at once. */
const SLOTS = 4;
/** In front of the tower, like Pip on the side. */
const Z = 0.8;

const DRAWN: readonly MoveKind[] = [
  'wrench',
  'slingshot',
  'rocket',
  'anvil',
  'wreckingball',
];

const Metal = ({ color }: { color: string }) => (
  <meshStandardMaterial color={color} metalness={0.25} roughness={0.45} />
);

/** One slot: every move's model, only the active one shown. */
const Slot = ({
  runRef,
  index,
}: {
  runRef: { current: Run };
  index: number;
}) => {
  const wrench = useRef<Group>(null);
  const slingshot = useRef<Group>(null);
  const rocket = useRef<Group>(null);
  const anvil = useRef<Group>(null);
  const ball = useRef<Group>(null);
  const chain = useRef<Mesh>(null);
  const flame = useRef<Mesh>(null);

  useFrame(() => {
    const run = runRef.current;
    const a = run.attacks[index];
    const groups: Record<MoveKind, Group | null> = {
      wrench: wrench.current,
      slingshot: slingshot.current,
      rocket: rocket.current,
      anvil: anvil.current,
      wreckingball: ball.current,
      dropkick: null,
    };
    const s = a ? run.time - a.at : 0;
    const live = a !== undefined && s <= MOVES[a.kind].lifeS;
    for (const kind of DRAWN) {
      const g = groups[kind];
      if (g) g.visible = live && a.kind === kind;
    }
    if (chain.current) chain.current.visible = false;
    if (!a || !live) return;
    const g = groups[a.kind];
    if (!g) return;
    const pose = movePose(
      a.kind,
      s / MOVES[a.kind].hitS,
      { x: a.fromX, y: a.fromY },
      run.alienHitPoint()
    );
    g.position.set(pose.x, pose.y, Z);
    g.rotation.z = pose.rot;
    if (a.kind === 'rocket' && flame.current)
      flame.current.scale.set(1, 0.8 + Math.random() * 0.6, 1);
    // The wrecking ball's chain, from its pivot down to the ball.
    const c = chain.current;
    if (a.kind === 'wreckingball' && pose.pivot && c) {
      const dx = pose.pivot.x - pose.x;
      const dy = pose.pivot.y - pose.y;
      c.visible = true;
      c.position.set(
        (pose.x + pose.pivot.x) / 2,
        (pose.y + pose.pivot.y) / 2,
        Z - 0.05
      );
      c.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      c.scale.set(1, Math.hypot(dx, dy), 1);
      g.rotation.z = 0;
    }
  });

  return (
    <>
      <group ref={wrench} visible={false} scale={1.4}>
        <mesh>
          <boxGeometry args={[0.1, 0.46, 0.07]} />
          <Metal color="#cfd3dc" />
        </mesh>
        <mesh position={[0, 0.26, 0]}>
          <torusGeometry args={[0.1, 0.04, 6, 12, Math.PI * 1.5]} />
          <Metal color="#cfd3dc" />
        </mesh>
      </group>
      <group ref={slingshot} visible={false} scale={1.5}>
        <mesh>
          <sphereGeometry args={[0.11, 10, 8]} />
          <meshStandardMaterial
            color="#ff6fae"
            emissive="#ff6fae"
            emissiveIntensity={0.6}
          />
        </mesh>
      </group>
      <group ref={rocket} visible={false} scale={1.7}>
        <mesh>
          <cylinderGeometry args={[0.1, 0.1, 0.44, 10]} />
          <meshStandardMaterial color="#ff4d4d" />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <coneGeometry args={[0.1, 0.18, 10]} />
          <meshStandardMaterial color="#fff4dc" />
        </mesh>
        {[-1, 1].map((d) => (
          <mesh
            key={d}
            position={[d * 0.12, -0.16, 0]}
            rotation={[0, 0, d * 0.4]}
          >
            <boxGeometry args={[0.08, 0.16, 0.04]} />
            <meshStandardMaterial color="#ffd166" />
          </mesh>
        ))}
        <mesh ref={flame} position={[0, -0.34, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.08, 0.26, 8]} />
          <meshBasicMaterial color="#ffb347" />
        </mesh>
      </group>
      <group ref={anvil} visible={false} scale={1.6}>
        <mesh position={[0, -0.12, 0]}>
          <boxGeometry args={[0.42, 0.22, 0.32]} />
          <Metal color="#8c86a3" />
        </mesh>
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.26, 0.16, 0.26]} />
          <Metal color="#8c86a3" />
        </mesh>
        <mesh position={[0.04, 0.2, 0]}>
          <boxGeometry args={[0.72, 0.14, 0.32]} />
          <Metal color="#a39dba" />
        </mesh>
        <mesh position={[-0.44, 0.2, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.07, 0.2, 8]} />
          <Metal color="#a39dba" />
        </mesh>
      </group>
      <group ref={ball} visible={false}>
        <mesh>
          <sphereGeometry args={[0.5, 16, 12]} />
          <Metal color="#5a5070" />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <cylinderGeometry args={[0.12, 0.16, 0.14, 10]} />
          <Metal color="#2d2140" />
        </mesh>
      </group>
      <mesh ref={chain} visible={false}>
        <cylinderGeometry args={[0.035, 0.035, 1, 6]} />
        <meshStandardMaterial color="#6b6680" metalness={0.5} roughness={0.4} />
      </mesh>
    </>
  );
};

export const MoveFx = ({ runRef }: { runRef: { current: Run } }) => (
  <group>
    {Array.from({ length: SLOTS }, (_, i) => (
      <Slot key={i} runRef={runRef} index={i} />
    ))}
  </group>
);
