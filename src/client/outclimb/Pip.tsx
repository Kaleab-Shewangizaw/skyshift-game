import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh } from 'three';
import type { Run } from './run';

// Pip: a small climber in a knit hat. Low-poly, big readable face. Every
// animation is computed each frame from the run's Pip state and the clock.

const SKIN = '#ffd6a5';
const SUIT = '#2a9d8f';
const HAT = '#e76f51';
const DARK = '#2b2118';

/** 0..1 decaying bounce after a landing. */
const bounce = (t: number) =>
  t < 0 || t > 0.35 ? 0 : Math.exp(-t * 12) * Math.cos(t * 30);

export const Pip = ({ runRef }: { runRef: { current: Run } }) => {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const pupilL = useRef<Mesh>(null);
  const pupilR = useRef<Mesh>(null);
  const smile = useRef<Mesh>(null);
  const grin = useRef<Mesh>(null);
  const ohh = useRef<Mesh>(null);
  const sweat = useRef<Mesh>(null);
  const line = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    const run = runRef.current;
    const p = run.pip;
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const now = clock.elapsedTime;
    const t = run.time - p.since;
    const onTop =
      p.state === 'idle' || p.state === 'cheer' || p.state === 'escaped';

    // Where Pip is. On the ledge Pip hangs on the front face of the block.
    const sway = onTop ? run.swayAt(p.y) : 0;
    const shake =
      p.panic && p.state !== 'caught' ? Math.sin(now * 55) * 0.025 : 0;
    r.position.set(p.x + sway + shake, p.y, p.state === 'ledge' ? 0.85 : 0.15);
    r.rotation.y = p.face * 0.35;

    // Body: breathe, hop stretch, landing squash, cheer jump.
    let sy = 1 + Math.sin(now * 2.6) * 0.025;
    let lift = 0;
    let tilt = 0;
    const land = bounce(run.time - p.landedAt);
    sy -= land * 0.28;
    if (p.state === 'hop') sy += 0.12;
    if (p.state === 'cheer')
      lift = Math.sin(Math.min(1, t / 0.55) * Math.PI) * 0.35;
    if (p.state === 'escaped') lift = Math.abs(Math.sin(now * 5)) * 0.3;
    if (p.state === 'fall') tilt = Math.sin(now * 18) * 0.35;
    if (p.state === 'ledge') tilt = Math.sin(now * 3) * 0.06;
    if (p.state === 'caught') tilt = Math.sin(now * 4) * 0.2;
    // Sprinting across the roof: lean in, bob with each stride.
    if (p.state === 'run') {
      tilt = -p.face * 0.35;
      lift = Math.abs(Math.sin(now * 22)) * 0.08;
    }
    if (p.state === 'leap') {
      tilt = -p.face * 0.6;
      sy += 0.1;
    }
    if (p.state === 'grapple') sy += 0.2;
    b.position.y = lift;
    b.rotation.z = tilt;
    b.scale.set(1 + (1 - sy) * 0.6, sy, 1);

    // Arms: down at rest, up when hanging, cheering, falling or caught.
    let up = 0.25;
    let wave = 0;
    if (p.state === 'ledge') up = 2.7;
    else if (p.state === 'cheer' || p.state === 'escaped') {
      up = 2.5;
      wave = Math.sin(now * 16) * 0.35;
    } else if (p.state === 'fall' || p.state === 'caught') {
      up = 2.3;
      wave = Math.sin(now * 22) * 0.5;
    } else if (p.panic) {
      up = 1.3;
      wave = Math.sin(now * 24) * 0.45;
    } else if (p.state === 'hop') up = 1.6;
    else if (p.state === 'run') {
      up = 0.9;
      wave = Math.sin(now * 22) * 0.9;
    } else if (p.state === 'leap' || p.state === 'grapple') up = 2.8;
    if (armL.current) armL.current.rotation.z = -up - wave;
    if (armR.current) armR.current.rotation.z = up - wave;

    // Face. Blink every few seconds; wide eyes in a panic; happy squint on a cheer.
    const blinking = now % 3.7 < 0.12;
    const happy =
      p.state === 'cheer' ||
      p.state === 'escaped' ||
      p.state === 'leap' ||
      p.state === 'grapple';
    const scared = p.panic || p.state === 'fall' || p.state === 'caught';
    if (eyes.current)
      eyes.current.scale.set(
        scared ? 1.25 : 1,
        blinking ? 0.1 : happy ? 0.45 : scared ? 1.3 : 1,
        1
      );
    const pupil = scared ? 0.6 : 1;
    pupilL.current?.scale.setScalar(pupil);
    pupilR.current?.scale.setScalar(pupil);
    if (smile.current) smile.current.visible = !happy && !scared;
    if (grin.current) grin.current.visible = happy;
    if (ohh.current) {
      ohh.current.visible = scared;
      ohh.current.scale.setScalar(1 + Math.sin(now * 9) * 0.15);
    }
    // The grapple line, up to the crane, while Pip zooms.
    if (line.current) line.current.visible = p.state === 'grapple';
    if (sweat.current) {
      sweat.current.visible = p.panic && p.state !== 'caught';
      sweat.current.position.y = 0.72 - ((now * 0.8) % 0.25);
    }
  });

  return (
    <group ref={root}>
      <mesh ref={line} position={[0.17, 4.5, 0]} visible={false}>
        <cylinderGeometry args={[0.015, 0.015, 8, 4]} />
        <meshBasicMaterial color="#e8f7ff" />
      </mesh>
      <group ref={body}>
        {/* Legs */}
        {[-0.09, 0.09].map((x) => (
          <mesh key={x} position={[x, 0.09, 0]} castShadow>
            <boxGeometry args={[0.1, 0.18, 0.12]} />
            <meshStandardMaterial color={DARK} flatShading />
          </mesh>
        ))}
        {/* Body */}
        <mesh position={[0, 0.32, 0]} scale={[1, 1.05, 0.9]} castShadow>
          <icosahedronGeometry args={[0.2, 1]} />
          <meshStandardMaterial color={SUIT} flatShading />
        </mesh>
        {/* Arms, pivoting at the shoulders */}
        <group ref={armL} position={[-0.17, 0.42, 0]}>
          <mesh position={[0, -0.11, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.04, 0.22, 6]} />
            <meshStandardMaterial color={SUIT} flatShading />
          </mesh>
          <mesh position={[0, -0.23, 0]}>
            <icosahedronGeometry args={[0.05, 0]} />
            <meshStandardMaterial color={SKIN} flatShading />
          </mesh>
        </group>
        <group ref={armR} position={[0.17, 0.42, 0]}>
          <mesh position={[0, -0.11, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.04, 0.22, 6]} />
            <meshStandardMaterial color={SUIT} flatShading />
          </mesh>
          <mesh position={[0, -0.23, 0]}>
            <icosahedronGeometry args={[0.05, 0]} />
            <meshStandardMaterial color={SKIN} flatShading />
          </mesh>
        </group>
        {/* Head */}
        <mesh position={[0, 0.63, 0]} castShadow>
          <icosahedronGeometry args={[0.21, 1]} />
          <meshStandardMaterial color={SKIN} flatShading />
        </mesh>
        {/* Knit hat with a pompom */}
        <mesh position={[0, 0.7, 0]} scale={[1, 0.8, 1]}>
          <sphereGeometry
            args={[0.215, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial color={HAT} flatShading />
        </mesh>
        <mesh position={[0, 0.7, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.06, 10]} />
          <meshStandardMaterial color="#f4a261" flatShading />
        </mesh>
        <mesh position={[0, 0.88, 0]}>
          <icosahedronGeometry args={[0.06, 0]} />
          <meshStandardMaterial color="#fff6e8" flatShading />
        </mesh>
        {/* Eyes */}
        <group ref={eyes} position={[0, 0.64, 0.17]}>
          {[-0.075, 0.075].map((x, i) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh>
                <sphereGeometry args={[0.055, 10, 8]} />
                <meshStandardMaterial color="#ffffff" />
              </mesh>
              <mesh ref={i === 0 ? pupilL : pupilR} position={[0, 0, 0.04]}>
                <sphereGeometry args={[0.03, 8, 6]} />
                <meshStandardMaterial color={DARK} />
              </mesh>
            </group>
          ))}
        </group>
        {/* Mouths: one shows at a time */}
        <mesh
          ref={smile}
          position={[0, 0.555, 0.19]}
          rotation={[0, 0, Math.PI]}
        >
          <torusGeometry args={[0.04, 0.011, 4, 10, Math.PI]} />
          <meshStandardMaterial color={DARK} />
        </mesh>
        <mesh
          ref={grin}
          position={[0, 0.56, 0.19]}
          rotation={[0, 0, Math.PI]}
          visible={false}
        >
          <circleGeometry args={[0.06, 12, 0, Math.PI]} />
          <meshStandardMaterial color="#8c2f39" />
        </mesh>
        <mesh ref={ohh} position={[0, 0.54, 0.195]} visible={false}>
          <circleGeometry args={[0.035, 12]} />
          <meshStandardMaterial color={DARK} />
        </mesh>
        {/* Sweat drop when panicking */}
        <mesh ref={sweat} position={[0.2, 0.72, 0.12]} visible={false}>
          <icosahedronGeometry args={[0.035, 0]} />
          <meshStandardMaterial color="#9fe3ff" />
        </mesh>
      </group>
    </group>
  );
};
