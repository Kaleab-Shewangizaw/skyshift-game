import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { Group, Mesh } from 'three';
import type { Run } from './run';
import { pipCatch } from './catchScene';
import { MOVES } from './moves';
import { toonify } from './toon';

// Pip, drawn to match the key art (assets/pip.png): a chibi climber with a
// big round head, an orange ribbed beanie with a cream pompom, a brown
// fringe, rosy cheeks, a teal climbing suit with backpack straps, and boots.
// Every pose is worked out each frame from the run's Pip state.

const SKIN = '#ffc79c';
const SUIT = '#2ec4b6';
const SUIT_DARK = '#1f9c90';
const HAT = '#ff7a45';
const CUFF = '#ff9a5c';
const HAIR = '#7a4a2e';
const BOOT = '#5a3a2e';
const INK = '#2d2140';

/** Pip's size, relative to the model below (which is about 1.1 m tall). */
const SCALE = 1.15;

/** 0..1 decaying bounce after a landing. */
const bounce = (t: number) =>
  t < 0 || t > 0.35 ? 0 : Math.exp(-t * 12) * Math.cos(t * 30);

const smooth = (k: number) => k * k * (3 - 2 * k);

/** An arm: sleeve and hand, hanging down from the shoulder pivot. */
const Arm = () => (
  <group>
    <mesh position={[0, -0.11, 0]}>
      <capsuleGeometry args={[0.05, 0.13, 6, 12]} />
      <meshStandardMaterial color={SUIT} />
    </mesh>
    <mesh position={[0, -0.25, 0]}>
      <sphereGeometry args={[0.058, 16, 12]} />
      <meshStandardMaterial color={SKIN} />
    </mesh>
  </group>
);

/** A leg: trouser and boot, from the hip down to the ground. */
const Leg = () => (
  <group>
    <mesh position={[0, 0.15, 0]}>
      <capsuleGeometry args={[0.055, 0.08, 6, 12]} />
      <meshStandardMaterial color={SUIT_DARK} />
    </mesh>
    <mesh position={[0, 0.05, 0.025]} scale={[1, 0.75, 1.3]}>
      <sphereGeometry args={[0.07, 16, 12]} />
      <meshStandardMaterial color={BOOT} />
    </mesh>
  </group>
);

export const Pip = ({ runRef }: { runRef: { current: Run } }) => {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const brows = useRef<Group>(null);
  const smile = useRef<Mesh>(null);
  const grin = useRef<Mesh>(null);
  const ohh = useRef<Mesh>(null);
  const sweat = useRef<Mesh>(null);
  const line = useRef<Mesh>(null);
  // Cel-shaded and inked, like the key art.
  useLayoutEffect(() => {
    const r = root.current;
    return r ? toonify(r, { ink: 0.016, minInk: 0.07 }) : undefined;
  }, []);

  useFrame(({ clock }) => {
    const run = runRef.current;
    const p = run.pip;
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const now = clock.elapsedTime;
    const t = run.time - p.since;
    const k = p.dur > 0 ? Math.min(1, t / p.dur) : 1;
    const s = p.state;
    const onSide = s === 'hang' || s === 'climb' || s === 'fall';

    const shake = p.panic && s !== 'caught' ? Math.sin(now * 55) * 0.02 : 0;
    r.position.set(p.x + shake, p.feet, p.z);
    // Caught: the alien's catch scene moves Pip (grabbed, swallowed...).
    const ct = run.catchT;
    if (s === 'caught' && ct !== null && run.catchAnchor) {
      const pose = pipCatch(run.chaser, ct, run.catchAnchor);
      r.position.set(pose.x + shake, pose.feet, pose.z);
      r.rotation.z = pose.rot;
      r.scale.setScalar(pose.scale);
      r.visible = pose.visible;
    } else {
      r.rotation.z = 0;
      r.scale.setScalar(1);
      r.visible = true;
    }
    // On the side Pip faces the wall (to the left); on top, the camera,
    // turned a little toward the hook.
    const sideTurn = -0.75;
    const topTurn = -0.25;
    r.rotation.y =
      s === 'mantle'
        ? sideTurn + (topTurn - sideTurn) * smooth(Math.max(0, (k - 0.3) / 0.7))
        : s === 'duck'
          ? topTurn + (sideTurn - topTurn) * smooth(k)
          : onSide
            ? sideTurn
            : topTurn;

    // Body: breathe; squash on landing; lean into a pull-up; jump on a cheer.
    let sy =
      1 + Math.sin(now * 2.6) * 0.02 - bounce(run.time - p.landedAt) * 0.22;
    let tilt = 0;
    let lift = 0;
    if (s === 'hang') tilt = -0.12 + Math.sin(now * 1.9) * 0.04;
    if (s === 'climb') {
      sy += Math.sin(k * Math.PI) * 0.1;
      tilt = -0.1 + Math.sin(k * Math.PI * 2) * 0.1;
    }
    if (s === 'mantle') tilt = Math.sin(k * Math.PI) * 0.55;
    if (s === 'duck') sy -= Math.sin(k * Math.PI) * 0.15;
    if (s === 'cheer') lift = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.28;
    if (s === 'fall') tilt = Math.sin(now * 18) * 0.35;
    if (s === 'caught') tilt = Math.sin(now * 4) * 0.2;
    if (s === 'grapple') sy += 0.15;
    // DROP KICK: feet first down the side, the kick, then up the line.
    const diveHit = MOVES.dropkick.hitS;
    if (s === 'dive') {
      tilt = t < diveHit ? -0.5 : t < diveHit + 0.12 ? -0.85 : -0.15;
      sy += t < diveHit ? -0.05 : 0.1;
    }
    // A life spent: lean back and kick the alien away.
    if (s === 'kick') {
      tilt = -Math.sin(k * Math.PI) * 0.45;
      sy += Math.sin(k * Math.PI) * 0.08;
    }
    b.position.y = lift;
    b.rotation.z = tilt;
    b.scale.set(SCALE * (1 + (1 - sy) * 0.5), SCALE * sy, SCALE);
    // On top, Pip watches the hook; in a panic, looks down at the alien.
    if (head.current)
      head.current.rotation.x =
        s === 'stand'
          ? p.panic
            ? 0.35
            : -0.18 + Math.sin(now * 0.9) * 0.05
          : 0;

    // Arms (rotation.z; 0 = down, π = straight up).
    let left: number;
    let right: number;
    if (s === 'hang' || s === 'duck' || s === 'grapple') left = right = 2.85;
    else if (s === 'kick') left = right = 1.7;
    else if (s === 'dive') left = right = t < diveHit + 0.12 ? 2.2 : 2.95;
    else if (s === 'climb') {
      const reach = Math.sin(k * Math.PI * 2);
      left = 2.75 + reach * 0.4;
      right = 2.75 - reach * 0.4;
    } else if (s === 'mantle') {
      // From gripping overhead to pushing down on the top.
      left = right = 2.85 - smooth(Math.min(1, k / 0.6)) * 2.3;
    } else if (s === 'cheer') {
      left = 2.6 + Math.sin(now * 18) * 0.3;
      right = 2.6 - Math.sin(now * 18) * 0.3;
    } else if (s === 'fall' || s === 'caught' || p.panic) {
      left = 2.3 + Math.sin(now * 22) * 0.5;
      right = 2.3 - Math.sin(now * 22) * 0.5;
    } else {
      // Standing: a little idle swing.
      left = 0.25 + Math.sin(now * 2.6) * 0.05;
      right = 0.25 - Math.sin(now * 2.6) * 0.05;
    }
    if (armL.current) armL.current.rotation.z = -left;
    if (armR.current) armR.current.rotation.z = right;

    // Legs (rotation.x: positive swings the foot forward and up).
    let lx = 0;
    let rx = 0;
    if (s === 'climb') {
      lx = Math.sin(k * Math.PI * 2) * 0.6;
      rx = -lx;
    } else if (s === 'mantle') {
      // A knee up over the edge, then both feet down.
      lx = Math.sin(Math.min(1, k / 0.7) * Math.PI) * 1.1;
      rx = Math.sin(Math.min(1, k / 0.9) * Math.PI) * 0.4;
    } else if (s === 'hang') {
      lx = Math.sin(now * 2.2) * 0.12;
      rx = -lx;
    } else if (s === 'fall' || s === 'caught' || (p.panic && s !== 'stand')) {
      lx = Math.sin(now * 26) * 0.5;
      rx = -lx;
    } else if (s === 'cheer') {
      lx = rx = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.4;
    } else if (s === 'dive') {
      // Both feet first, then one snaps out into the alien.
      lx = t < diveHit ? 0.5 : t < diveHit + 0.12 ? 1.7 : 0.2;
      rx = t < diveHit ? 0.5 : -0.3;
    } else if (s === 'kick') {
      // One leg snaps out hard, the other braces.
      lx = Math.sin(Math.min(1, k * 1.6) * Math.PI) * 1.6;
      rx = -0.25;
    }
    if (legL.current) legL.current.rotation.x = -lx;
    if (legR.current) legR.current.rotation.x = -rx;

    // Face: blink, wide eyes when scared, happy squint on a cheer.
    const blinking = now % 3.7 < 0.12;
    const happy =
      s === 'cheer' || s === 'grapple' || s === 'kick' || s === 'dive';
    const scared = p.panic || s === 'fall' || s === 'caught';
    eyes.current?.scale.set(
      scared ? 1.2 : 1,
      blinking ? 0.12 : happy ? 0.4 : scared ? 1.25 : 1,
      1
    );
    if (brows.current) brows.current.position.y = scared ? 0.05 : 0;
    if (smile.current) smile.current.visible = !happy && !scared;
    if (grin.current) grin.current.visible = happy;
    if (ohh.current) {
      ohh.current.visible = scared;
      ohh.current.scale.setScalar(1 + Math.sin(now * 9) * 0.15);
    }
    if (line.current)
      line.current.visible =
        s === 'grapple' || (s === 'dive' && t > diveHit + 0.12);
    if (sweat.current) {
      sweat.current.visible = p.panic && s !== 'caught';
      sweat.current.position.y = 0.92 - ((now * 0.8) % 0.25);
    }
  });

  return (
    <group ref={root}>
      <mesh ref={line} position={[0.2, 4.6, 0]} visible={false}>
        <cylinderGeometry args={[0.015, 0.015, 8, 8]} />
        <meshBasicMaterial color="#e8f7ff" />
      </mesh>
      <group ref={body}>
        {/* Legs, pivoting at the hips */}
        <group ref={legL} position={[-0.085, 0.22, 0]}>
          <group position={[0, -0.22, 0]}>
            <Leg />
          </group>
        </group>
        <group ref={legR} position={[0.085, 0.22, 0]}>
          <group position={[0, -0.22, 0]}>
            <Leg />
          </group>
        </group>
        {/* Backpack */}
        <mesh position={[0, 0.4, -0.15]} scale={[1, 1.1, 0.7]}>
          <sphereGeometry args={[0.15, 20, 14]} />
          <meshStandardMaterial color="#ff8a5c" />
        </mesh>
        {/* Body: the climbing suit */}
        <mesh position={[0, 0.37, 0]} scale={[1, 1.08, 0.85]}>
          <sphereGeometry args={[0.18, 24, 16]} />
          <meshStandardMaterial color={SUIT} />
        </mesh>
        {/* Zip and backpack straps */}
        <mesh position={[0, 0.36, 0.152]}>
          <boxGeometry args={[0.018, 0.2, 0.01]} />
          <meshStandardMaterial color={SUIT_DARK} />
        </mesh>
        {[-0.085, 0.085].map((x) => (
          <mesh key={x} position={[x, 0.4, 0.14]} rotation={[0.2, 0, 0]}>
            <boxGeometry args={[0.035, 0.22, 0.02]} />
            <meshStandardMaterial color="#8f88b0" />
          </mesh>
        ))}
        {/* Arms, pivoting at the shoulders */}
        <group ref={armL} position={[-0.17, 0.47, 0]}>
          <Arm />
        </group>
        <group ref={armR} position={[0.17, 0.47, 0]}>
          <Arm />
        </group>
        {/* Head, pivoting at the neck */}
        <group ref={head} position={[0, 0.52, 0]}>
          <group position={[0, -0.52, 0]}>
            <mesh position={[0, 0.76, 0]} scale={[1, 0.95, 0.95]}>
              <sphereGeometry args={[0.26, 32, 24]} />
              <meshStandardMaterial color={SKIN} />
            </mesh>
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.25, 0.74, 0]}>
                <sphereGeometry args={[0.055, 12, 10]} />
                <meshStandardMaterial color={SKIN} />
              </mesh>
            ))}
            {/* Fringe under the hat */}
            <mesh position={[0, 0.76, 0]} scale={[1.02, 1, 1]}>
              <sphereGeometry
                args={[0.264, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42]}
              />
              <meshStandardMaterial color={HAIR} />
            </mesh>
            {/* Ribbed beanie and pompom */}
            <mesh position={[0, 0.86, 0]} scale={[1, 0.9, 1]}>
              <sphereGeometry
                args={[0.27, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]}
              />
              <meshStandardMaterial color={HAT} />
            </mesh>
            <mesh position={[0, 0.87, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.262, 0.05, 12, 36]} />
              <meshStandardMaterial color={CUFF} />
            </mesh>
            <mesh position={[0, 1.13, 0]}>
              <sphereGeometry args={[0.085, 20, 14]} />
              <meshStandardMaterial color="#fff1d6" />
            </mesh>
            {/* Eyes: big dark ovals with a shine */}
            <group ref={eyes} position={[0, 0.75, 0.225]}>
              {[-0.085, 0.085].map((x) => (
                <group key={x} position={[x, 0, 0]}>
                  <mesh scale={[0.8, 1.1, 0.5]}>
                    <sphereGeometry args={[0.048, 16, 12]} />
                    <meshStandardMaterial color={INK} />
                  </mesh>
                  <mesh position={[0.012, 0.02, 0.02]}>
                    <sphereGeometry args={[0.014, 8, 6]} />
                    <meshBasicMaterial color="#ffffff" />
                  </mesh>
                </group>
              ))}
            </group>
            {/* Determined brows */}
            <group ref={brows}>
              {[-1, 1].map((sd) => (
                <mesh
                  key={sd}
                  position={[sd * 0.09, 0.83, 0.235]}
                  rotation={[0, 0, sd * -0.3]}
                >
                  <boxGeometry args={[0.07, 0.016, 0.01]} />
                  <meshBasicMaterial color={HAIR} />
                </mesh>
              ))}
            </group>
            {/* Rosy cheeks */}
            {[-1, 1].map((sd) => (
              <mesh
                key={sd}
                position={[sd * 0.15, 0.68, 0.205]}
                scale={[1, 0.65, 0.35]}
              >
                <sphereGeometry args={[0.045, 12, 8]} />
                <meshBasicMaterial color="#ff9d8f" />
              </mesh>
            ))}
            {/* Mouths: one shows at a time */}
            <mesh
              ref={smile}
              position={[0, 0.665, 0.235]}
              rotation={[0, 0, Math.PI]}
            >
              <torusGeometry args={[0.04, 0.011, 6, 14, Math.PI]} />
              <meshBasicMaterial color={INK} />
            </mesh>
            <mesh
              ref={grin}
              position={[0, 0.67, 0.237]}
              rotation={[0, 0, Math.PI]}
              visible={false}
            >
              <circleGeometry args={[0.055, 16, 0, Math.PI]} />
              <meshBasicMaterial color="#8c2f39" />
            </mesh>
            <mesh ref={ohh} position={[0, 0.655, 0.238]} visible={false}>
              <circleGeometry args={[0.032, 16]} />
              <meshBasicMaterial color={INK} />
            </mesh>
            {/* Sweat drop when panicking */}
            <mesh ref={sweat} position={[0.24, 0.92, 0.12]} visible={false}>
              <sphereGeometry args={[0.035, 12, 10]} />
              <meshStandardMaterial color="#9fe3ff" />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
};
