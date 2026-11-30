import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { Group, Mesh } from 'three';
import { PIP_HANG, type Run } from './run';
import { toonify } from './toon';

// Pip: a small climber in a knit hat. Low-poly, big readable face. Every
// animation is computed each frame from the run's Pip state and the clock.

const SKIN = '#ffc9a0';
const SUIT = '#2ec4b6';
const HAT = '#ff7a45';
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
  const legs = useRef<(Mesh | null)[]>([]);
  // Cel-shaded and inked, like the key art.
  useLayoutEffect(() => {
    const r = root.current;
    return r ? toonify(r, { ink: 0.018, minInk: 0.07 }) : undefined;
  }, []);

  useFrame(({ clock }) => {
    const run = runRef.current;
    const p = run.pip;
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const now = clock.elapsedTime;
    const t = run.time - p.since;

    // Clinging to the right face of the tower, turned a little toward it so
    // the face still reads. The model's feet hang PIP_HANG below the top.
    const shake =
      p.panic && p.state !== 'caught' ? Math.sin(now * 55) * 0.025 : 0;
    r.position.set(p.x + shake, p.y - PIP_HANG, 0.78);
    r.rotation.y = -0.4;

    // Body: a gentle sway while hanging, a pull-up stretch while climbing.
    const climbing = p.state === 'climb';
    const k = climbing ? Math.min(1, t / p.dur) : 0;
    let sy = 1 + Math.sin(now * 2.6) * 0.02;
    let tilt = Math.sin(now * 1.9) * 0.05;
    let lift = 0;
    sy -= bounce(run.time - p.landedAt) * 0.2;
    if (climbing) {
      sy += Math.sin(k * Math.PI) * 0.12;
      tilt = Math.sin(k * Math.PI * 2) * 0.12;
    }
    if (p.state === 'cheer')
      lift = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.12;
    if (p.state === 'fall') tilt = Math.sin(now * 18) * 0.35;
    if (p.state === 'caught') tilt = Math.sin(now * 4) * 0.2;
    if (p.state === 'grapple') sy += 0.2;
    b.position.y = lift;
    b.rotation.z = tilt;
    b.scale.set(1 + (1 - sy) * 0.6, sy, 1);

    // Arms: both up on the wall; hand over hand while climbing; one free
    // arm waving on a cheer; flailing when falling or caught.
    let left = 2.85;
    let right = 2.85;
    if (climbing) {
      const reach = Math.sin(k * Math.PI * 2);
      left = 2.75 + reach * 0.35;
      right = 2.75 - reach * 0.35;
    } else if (p.state === 'cheer') right = 2.3 + Math.sin(now * 16) * 0.45;
    else if (p.state === 'fall' || p.state === 'caught') {
      left = 2.4 + Math.sin(now * 22) * 0.5;
      right = 2.4 - Math.sin(now * 22) * 0.5;
    } else if (p.panic) {
      left = 2.85 + Math.sin(now * 20) * 0.12;
      right = 2.85 - Math.sin(now * 20) * 0.12;
    }
    if (armL.current) armL.current.rotation.z = -left;
    if (armR.current) armR.current.rotation.z = right;

    // Legs: dangle, kick while climbing, scramble in a panic.
    const kick = climbing
      ? Math.sin(k * Math.PI * 4) * 0.09
      : p.panic || p.state === 'fall'
        ? Math.sin(now * 26) * 0.06
        : Math.sin(now * 2.2) * 0.015;
    legs.current.forEach((leg, i) => {
      if (leg) leg.position.y = 0.09 + (i === 0 ? kick : -kick);
    });

    // Face. Blink every few seconds; wide eyes in a panic; happy squint on a cheer.
    const blinking = now % 3.7 < 0.12;
    const happy = p.state === 'cheer' || p.state === 'grapple';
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
        <cylinderGeometry args={[0.015, 0.015, 8, 12]} />
        <meshBasicMaterial color="#e8f7ff" />
      </mesh>
      <group ref={body}>
        {/* Legs */}
        {[-0.09, 0.09].map((x, i) => (
          <mesh
            key={x}
            ref={(m) => {
              legs.current[i] = m;
            }}
            position={[x, 0.09, 0]}
            castShadow
          >
            <boxGeometry args={[0.1, 0.18, 0.12]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
        ))}
        {/* Body */}
        <mesh position={[0, 0.32, 0]} scale={[1, 1.05, 0.9]} castShadow>
          <sphereGeometry args={[0.2, 24, 16]} />
          <meshStandardMaterial color={SUIT} />
        </mesh>
        {/* Arms, pivoting at the shoulders */}
        <group ref={armL} position={[-0.17, 0.42, 0]}>
          <mesh position={[0, -0.11, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.04, 0.22, 12]} />
            <meshStandardMaterial color={SUIT} />
          </mesh>
          <mesh position={[0, -0.23, 0]}>
            <sphereGeometry args={[0.05, 24, 16]} />
            <meshStandardMaterial color={SKIN} />
          </mesh>
        </group>
        <group ref={armR} position={[0.17, 0.42, 0]}>
          <mesh position={[0, -0.11, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.04, 0.22, 12]} />
            <meshStandardMaterial color={SUIT} />
          </mesh>
          <mesh position={[0, -0.23, 0]}>
            <sphereGeometry args={[0.05, 24, 16]} />
            <meshStandardMaterial color={SKIN} />
          </mesh>
        </group>
        {/* Head */}
        <mesh position={[0, 0.63, 0]} castShadow>
          <sphereGeometry args={[0.21, 24, 16]} />
          <meshStandardMaterial color={SKIN} />
        </mesh>
        {/* Knit hat with a pompom */}
        <mesh position={[0, 0.7, 0]} scale={[1, 0.8, 1]}>
          <sphereGeometry
            args={[0.215, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial color={HAT} />
        </mesh>
        <mesh position={[0, 0.7, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.06, 12]} />
          <meshStandardMaterial color="#ffa26b" />
        </mesh>
        <mesh position={[0, 0.88, 0]}>
          <sphereGeometry args={[0.06, 24, 16]} />
          <meshStandardMaterial color="#fff1d6" />
        </mesh>
        {/* Eyes */}
        <group ref={eyes} position={[0, 0.64, 0.17]}>
          {[-0.075, 0.075].map((x, i) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh>
                <sphereGeometry args={[0.055, 16, 12]} />
                <meshStandardMaterial color="#ffffff" />
              </mesh>
              <mesh ref={i === 0 ? pupilL : pupilR} position={[0, 0, 0.04]}>
                <sphereGeometry args={[0.03, 16, 12]} />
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
          <sphereGeometry args={[0.035, 24, 16]} />
          <meshStandardMaterial color="#9fe3ff" />
        </mesh>
      </group>
    </group>
  );
};
