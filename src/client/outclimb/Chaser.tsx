import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  CanvasTexture,
  MeshBasicMaterial,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  type Group,
  type Mesh,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Chaser as AlienKind } from '../../shared/outclimb/daily';
import { alienCatch, seg } from './catchScene';
import type { Run } from './run';
import { INK, toonify } from './toon';
import { ArtPlane } from './art/ArtPlane';
import { artFor } from './art/load';
import { ALIEN_POSE, type ArtName } from './art/names';

// The alien, climbing the right face of the pile right below Pip. Four
// originals, drawn to match their portraits (components/Portraits.tsx):
// toon-shaded, inked, with big readable eyes. Each animates its own parts,
// both while it chases and in its catch scene (see catchScene.ts).

type RunRef = { current: Run };

const smooth = (k: number) => k * k * (3 - 2 * k);

/** An eye: sclera, pupil and a shine. `glow` eyes ignore the lighting. */
const Eye = ({
  r,
  white = '#ffffff',
  pupil = INK,
  glow = false,
}: {
  r: number;
  white?: string;
  pupil?: string;
  glow?: boolean;
}) => (
  <group>
    <mesh>
      <sphereGeometry args={[r, 20, 14]} />
      {glow ? (
        <meshBasicMaterial color={white} />
      ) : (
        <meshStandardMaterial
          color={white}
          emissive={white}
          emissiveIntensity={0.45}
        />
      )}
    </mesh>
    {/* Pupil: pushed out to the surface so it always shows */}
    <mesh position={[0, 0, r * 0.86]} scale={[1, 1, 0.45]}>
      <sphereGeometry args={[r * 0.46, 14, 10]} />
      <meshBasicMaterial color={pupil} />
    </mesh>
    <mesh position={[r * 0.22, r * 0.28, r * 1.02]}>
      <sphereGeometry args={[r * 0.17, 8, 6]} />
      <meshBasicMaterial color="#ffffff" />
    </mesh>
  </group>
);

const RBox = ({
  s,
  r = 0.1,
  color,
  ...rest
}: {
  s: [number, number, number];
  r?: number;
  color: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) => {
  const [x, y, z] = s;
  const geo = useMemo(
    () => new RoundedBoxGeometry(x, y, z, 3, Math.min(r, x / 2, y / 2, z / 2)),
    [x, y, z, r]
  );
  return (
    <mesh geometry={geo} {...rest}>
      <meshStandardMaterial color={color} />
    </mesh>
  );
};

// ---------------------------------------------------------------------------
// Gloop: a glossy slime blob, three eyes on stalks, a fanged grin. It
// swallows Pip whole.
// ---------------------------------------------------------------------------

const GLOOP = '#5fcf3a';

const Gloop = ({ runRef }: { runRef: RunRef }) => {
  const mouth = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const bubble = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const run = runRef.current;
    const now = clock.elapsedTime;
    const t = run.catchT;
    let open = 1 + Math.sin(now * 3) * 0.12;
    if (t !== null) {
      open =
        1 +
        smooth(seg(t, 0.2, 0.7)) * 2.8 -
        smooth(seg(t, 0.95, 1.15)) * 3.2 +
        smooth(seg(t, 1.15, 1.4)) * 0.4;
    }
    mouth.current?.scale.set(1, Math.max(0.2, open), 1);
    // Eyes bob on their stalks; squint happily after the gulp.
    if (eyes.current) {
      eyes.current.position.y = Math.sin(now * 4) * 0.03;
      eyes.current.scale.y = t !== null && t > 1.1 ? 0.5 : 1;
    }
    if (bubble.current) {
      const b = t === null ? 0 : seg(t, 1.6, 2.4);
      bubble.current.visible = b > 0 && b < 1;
      bubble.current.position.y = 0.6 + b * 1.4;
      bubble.current.scale.setScalar(0.4 + b * 1.4);
    }
  });
  return (
    <group>
      <mesh position={[0, 0.55, 0]} scale={[1.15, 0.88, 0.9]}>
        <sphereGeometry args={[0.62, 32, 24]} />
        <meshStandardMaterial color={GLOOP} />
      </mesh>
      {/* A drippy, puddling base */}
      {[-0.58, -0.28, 0.04, 0.34, 0.62].map((x, i) => (
        <mesh key={x} position={[x, 0.13, 0.12]} scale={[1, 0.75, 1]}>
          <sphereGeometry args={[0.2 - (i % 2) * 0.04, 16, 12]} />
          <meshStandardMaterial color={GLOOP} />
        </mesh>
      ))}
      {/* Gloss */}
      <mesh position={[-0.32, 0.8, 0.5]} scale={[1, 0.55, 0.3]}>
        <sphereGeometry args={[0.15, 12, 8]} />
        <meshBasicMaterial color="#d6ff9e" />
      </mesh>
      <group ref={eyes}>
        {[
          [-0.36, 1.02, -0.35],
          [0, 1.2, 0],
          [0.36, 1.02, 0.35],
        ].map(([x, y, tilt], i) => (
          <group key={i}>
            <mesh
              position={[x! * 0.75, (y! + 0.7) / 2, 0.1]}
              rotation={[0, 0, tilt!]}
            >
              <capsuleGeometry args={[0.045, y! - 0.75, 6, 10]} />
              <meshStandardMaterial color={GLOOP} />
            </mesh>
            <group position={[x!, y!, 0.12]}>
              <Eye r={0.13} white="#fbffd6" />
            </group>
          </group>
        ))}
      </group>
      {/* The grin: opens wide to swallow */}
      <group ref={mouth} position={[0, 0.46, 0.5]}>
        <mesh scale={[1, 0.38, 0.25]}>
          <sphereGeometry args={[0.3, 20, 12]} />
          <meshBasicMaterial color={INK} />
        </mesh>
        {[-0.14, 0.14].map((x) => (
          <mesh key={x} position={[x, 0.07, 0.05]} rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.04, 0.09, 8]} />
            <meshBasicMaterial color="#fff6d6" />
          </mesh>
        ))}
      </group>
      {/* The burp */}
      <mesh ref={bubble} position={[0.1, 0.6, 0.5]} visible={false}>
        <sphereGeometry args={[0.12, 16, 12]} />
        <meshStandardMaterial color="#b6f58e" transparent opacity={0.75} />
      </mesh>
    </group>
  );
};

// ---------------------------------------------------------------------------
// Brute: a rock hulk with horns, glowing slit eyes, a toothy jaw and big
// fists. It grabs Pip, lifts Pip overhead, roars and throws.
// ---------------------------------------------------------------------------

const BRUTE = '#7a6390';
const BRUTE_DARK = '#54436a';
const BRUTE_LIGHT = '#a58fbc';

const Brute = ({ runRef }: { runRef: RunRef }) => {
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const mouth = useRef<Group>(null);
  useFrame(({ clock }) => {
    const run = runRef.current;
    const now = clock.elapsedTime;
    const t = run.catchT;
    // Arms (rotation.z; 0 = down). armR faces Pip once mirrored.
    let l = -0.25 + Math.sin(now * 2) * 0.08;
    let r = 0.25 - Math.sin(now * 2) * 0.08;
    let jaw = 1;
    if (t !== null) {
      const reach = smooth(seg(t, 0.15, 0.45));
      const lift = smooth(seg(t, 0.6, 1.1));
      const wind = smooth(seg(t, 1.25, 1.55));
      const fling = smooth(seg(t, 1.6, 1.8));
      r = 0.25 + reach * 1.35 + lift * 1.4 + wind * 0.45 - fling * 2.4;
      // Beats its chest while it roars.
      const roar = seg(t, 0.7, 1.4);
      l = -0.25 - (roar > 0 && roar < 1 ? 1.2 + Math.sin(now * 22) * 0.35 : 0);
      jaw = 1 + Math.sin(roar * Math.PI) * 3;
    }
    if (armL.current) armL.current.rotation.z = l;
    if (armR.current) armR.current.rotation.z = r;
    mouth.current?.scale.set(1, jaw, 1);
  });
  return (
    <group>
      {/* Legs */}
      {[-0.22, 0.22].map((x) => (
        <RBox
          key={x}
          s={[0.28, 0.34, 0.32]}
          r={0.08}
          color={BRUTE_DARK}
          position={[x, 0.17, 0]}
        />
      ))}
      {/* Torso, chest plate and rocky spots */}
      <RBox
        s={[0.98, 0.8, 0.64]}
        r={0.16}
        color={BRUTE}
        position={[0, 0.7, 0]}
      />
      <RBox
        s={[0.62, 0.42, 0.06]}
        r={0.05}
        color={BRUTE_LIGHT}
        position={[0, 0.74, 0.31]}
      />
      {[
        [-0.34, 0.5],
        [0.36, 0.92],
        [0.3, 0.46],
      ].map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x!, y!, 0.3]} scale={[1, 0.8, 0.4]}>
          <sphereGeometry args={[0.065, 10, 8]} />
          <meshStandardMaterial color={BRUTE_DARK} />
        </mesh>
      ))}
      {/* Head: horns, slit eyes, heavy brows, a toothy jaw */}
      <group position={[0, 1.24, 0.04]}>
        <RBox s={[0.62, 0.48, 0.52]} r={0.14} color={BRUTE} />
        {[-1, 1].map((sd) => (
          <mesh
            key={sd}
            position={[sd * 0.27, 0.3, 0]}
            rotation={[0, 0, -sd * 0.55]}
          >
            <coneGeometry args={[0.075, 0.34, 14]} />
            <meshStandardMaterial color="#fff2da" />
          </mesh>
        ))}
        {[-1, 1].map((sd) => (
          <group key={sd}>
            <mesh position={[sd * 0.13, 0.06, 0.265]}>
              <boxGeometry args={[0.13, 0.05, 0.02]} />
              <meshBasicMaterial color="#ffb347" />
            </mesh>
            <mesh
              position={[sd * 0.13, 0.13, 0.27]}
              rotation={[0, 0, sd * 0.35]}
            >
              <boxGeometry args={[0.17, 0.05, 0.03]} />
              <meshBasicMaterial color={INK} />
            </mesh>
          </group>
        ))}
        <group ref={mouth} position={[0, -0.12, 0.265]}>
          <mesh>
            <boxGeometry args={[0.34, 0.08, 0.02]} />
            <meshBasicMaterial color={INK} />
          </mesh>
          {[-0.11, -0.04, 0.04, 0.11].map((x) => (
            <mesh key={x} position={[x, 0.025, 0.012]}>
              <boxGeometry args={[0.045, 0.035, 0.01]} />
              <meshBasicMaterial color="#fff6e6" />
            </mesh>
          ))}
        </group>
      </group>
      {/* Arms with big fists, pivoting at the shoulders */}
      {[-1, 1].map((sd) => (
        <group
          key={sd}
          ref={sd < 0 ? armL : armR}
          position={[sd * 0.6, 0.98, 0]}
        >
          <mesh position={[0, -0.24, 0]}>
            <capsuleGeometry args={[0.13, 0.26, 6, 12]} />
            <meshStandardMaterial color={BRUTE} />
          </mesh>
          <mesh position={[0, -0.56, 0.02]}>
            <sphereGeometry args={[0.21, 20, 14]} />
            <meshStandardMaterial color={BRUTE_LIGHT} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Swarm: round magenta drones, each one big cyan eye and bat wings. They
// surround Pip and carry Pip off.
// ---------------------------------------------------------------------------

const DRONES = 7;
const SWARM = '#c23fa0';

/** A bat wing, flat, pointing out along +x. */
const wingGeometry = (() => {
  const s = new Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.12, 0.16, 0.3, 0.12);
  s.lineTo(0.26, 0.04);
  s.quadraticCurveTo(0.22, 0.0, 0.2, -0.04);
  s.quadraticCurveTo(0.15, -0.01, 0.12, -0.06);
  s.quadraticCurveTo(0.07, -0.02, 0, -0.05);
  s.lineTo(0, 0);
  return new ShapeGeometry(s, 6);
})();

const Swarm = ({ runRef }: { runRef: RunRef }) => {
  const drones = useRef<(Group | null)[]>([]);
  const wings = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    const t = runRef.current.catchT;
    // Chasing: a loose, twitchy cloud. Caught: a tight ring around Pip,
    // then above Pip, holding on.
    const ring = t === null ? 0 : smooth(seg(t, 0, 0.45));
    const hold = t === null ? 0 : smooth(seg(t, 0.75, 1.0));
    drones.current.forEach((g, i) => {
      if (!g) return;
      const a = now * (2.6 + ring * 2) + (i / DRONES) * Math.PI * 2;
      const loose = {
        x: Math.cos(a) * 0.42,
        y: 0.55 + Math.sin(a * 1.7) * 0.28 + (i % 2) * 0.15,
        z: Math.sin(a) * 0.25,
      };
      const around = {
        x: Math.cos(a) * 0.5,
        y: 0.45 + (i % 3) * 0.15 + hold * 0.55,
        z: Math.sin(a) * 0.4 + 0.2,
      };
      g.position.set(
        loose.x + (around.x - loose.x) * ring,
        loose.y + (around.y - loose.y) * ring,
        loose.z + (around.z - loose.z) * ring
      );
    });
    // Wings beat up and down (they're flat and face the camera, so a
    // twist about y barely showed). A quick downstroke, a slower lift.
    const flap = now * (22 + ring * 12);
    wings.current.forEach((w, i) => {
      if (!w) return;
      const a = flap + Math.floor(i / 2) * 1.3;
      const beat = Math.sin(a) + 0.3 * Math.sin(2 * a);
      w.rotation.z = beat * 0.75 + 0.1;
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
          <mesh>
            <sphereGeometry args={[0.15, 20, 14]} />
            <meshStandardMaterial color={SWARM} />
          </mesh>
          <group position={[0, 0.01, 0.1]}>
            <Eye r={0.085} white="#7cf7ff" glow />
          </group>
          {[-1, 1].map((sd) => (
            <group
              key={sd}
              ref={(w) => {
                wings.current[i * 2 + (sd > 0 ? 1 : 0)] = w;
              }}
              position={[sd * 0.12, 0.04, -0.02]}
              scale={[sd, 1, 1]}
            >
              <mesh geometry={wingGeometry}>
                <meshStandardMaterial color="#9a2f80" side={2} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Stalker: a tall shadow with one huge lime eye and long grasping arms. It
// wraps Pip up and drags Pip into the dark.
// ---------------------------------------------------------------------------

const STALKER = '#2f2546';
const STALKER_DARK = '#1c1530';

const Stalker = ({ runRef }: { runRef: RunRef }) => {
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const eye = useRef<Group>(null);
  const wisps = useRef<(Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    const t = runRef.current.catchT;
    let l = -0.2 + Math.sin(now * 1.3) * 0.1;
    let r = 0.2 - Math.sin(now * 1.3 + 1) * 0.1;
    let flare = 1;
    if (t !== null) {
      // Both arms reach out to Pip and wrap around.
      const wrap = smooth(seg(t, 0.3, 0.7));
      l = -0.2 + wrap * 2.1;
      r = 0.2 + wrap * 1.5;
      flare = 1 + smooth(seg(t, 0.15, 0.4)) * 0.6 - seg(t, 2.25, 2.4);
    }
    if (armL.current) armL.current.rotation.z = l;
    if (armR.current) armR.current.rotation.z = r;
    eye.current?.scale.set(flare, Math.max(0.05, flare), flare);
    wisps.current.forEach((w, i) => {
      if (!w) return;
      const k = (now * 0.6 + i / 3) % 1;
      w.position.set(Math.sin(i * 2.1 + now) * 0.25, k * 0.5, -0.1);
      w.scale.setScalar(1 - k);
    });
  });
  return (
    <group>
      {/* A flowing cloak, an upper body and a head */}
      <mesh position={[0, 0.6, 0]}>
        <coneGeometry args={[0.42, 1.25, 24]} />
        <meshStandardMaterial color={STALKER_DARK} />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <capsuleGeometry args={[0.2, 0.35, 6, 14]} />
        <meshStandardMaterial color={STALKER} />
      </mesh>
      <mesh position={[0, 1.62, 0]}>
        <sphereGeometry args={[0.3, 24, 18]} />
        <meshStandardMaterial color={STALKER} />
      </mesh>
      {/* The one huge eye, glowing, with a slit pupil */}
      <group ref={eye} position={[0, 1.64, 0.22]}>
        <mesh>
          <sphereGeometry args={[0.17, 20, 14]} />
          <meshBasicMaterial color="#c8ff3c" />
        </mesh>
        <mesh position={[0, 0, 0.14]}>
          <boxGeometry args={[0.045, 0.22, 0.03]} />
          <meshBasicMaterial color="#0b0712" />
        </mesh>
        <mesh position={[-0.05, 0.06, 0.15]}>
          <sphereGeometry args={[0.025, 8, 6]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      {/* Long arms with long fingers, pivoting at the shoulders */}
      {[-1, 1].map((sd) => (
        <group
          key={sd}
          ref={sd < 0 ? armL : armR}
          position={[sd * 0.24, 1.32, 0.02]}
        >
          <mesh position={[0, -0.42, 0]}>
            <capsuleGeometry args={[0.045, 0.75, 6, 10]} />
            <meshStandardMaterial color={STALKER} />
          </mesh>
          {[-0.35, 0, 0.35].map((a) => (
            <mesh
              key={a}
              position={[Math.sin(a) * 0.08, -0.92, 0]}
              rotation={[0, 0, a]}
            >
              <capsuleGeometry args={[0.02, 0.18, 4, 8]} />
              <meshStandardMaterial color={STALKER} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Shadow wisps trailing off the hem */}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          ref={(m) => {
            wisps.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshStandardMaterial
            color={STALKER_DARK}
            transparent
            opacity={0.7}
          />
        </mesh>
      ))}
    </group>
  );
};

/** One alien's model. */
export const AlienModel = ({
  kind,
  runRef,
}: {
  kind: AlienKind;
  runRef: RunRef;
}) => {
  if (kind === 'gloop') return <Gloop runRef={runRef} />;
  if (kind === 'brute') return <Brute runRef={runRef} />;
  if (kind === 'swarm') return <Swarm runRef={runRef} />;
  return <Stalker runRef={runRef} />;
};

// ---------------------------------------------------------------------------
// Painted aliens (art/PROMPTS.md): once an alien's pose sheet exists, it's
// drawn from that instead of its model. The chase moves, squash and catch
// scenes in ChaserView still drive it; this only picks the pose.
// ---------------------------------------------------------------------------

const PAINTED: Partial<
  Record<AlienKind, { art: ArtName; height: number; sink: number }>
> = {
  gloop: { art: 'alien-gloop', height: 1.45, sink: 0 },
  // Big and scary; it hangs lower so its head still stops at Pip's feet.
  brute: { art: 'alien-brute', height: 2.7, sink: 0.95 },
};

/** The painted look for `kind`, if its art has been generated. */
const paintedFor = (kind: AlienKind) => {
  const p = PAINTED[kind];
  return p && artFor(p.art) ? p : null;
};

/** Metres climbed per hand-over-hand step. */
const STEP_M = 0.3;

/** Which painted pose the alien is in. */
const paintedPose = (run: Run, kind: AlienKind, speed: number): number => {
  if (run.catchT !== null) return ALIEN_POSE.lunge;
  if (run.clockMs < run.stunUntil) return ALIEN_POSE.stunned;
  const sinceLunge = run.time - run.lungeAt;
  if (sinceLunge >= 0 && sinceLunge < 0.45) return ALIEN_POSE.lunge;
  // The Brute's leap reads as a lunge.
  if (kind === 'brute' && speed > 0.6) return ALIEN_POSE.lunge;
  // The Gloop doesn't climb: it slides up like a snail.
  if (kind === 'gloop') return ALIEN_POSE.climbA;
  // Steps follow the climb, so it holds still when it isn't moving.
  const step = Math.floor(run.chaserY / STEP_M);
  return step % 2 === 0 ? ALIEN_POSE.climbA : ALIEN_POSE.climbB;
};

/** Segments of the Gloop's slime trail, and each one's length, metres. */
const TRAIL_SEGS = 16;
const TRAIL_SEG_M = 0.4;

/** A glossy slime streak: darker edges, a bright line down the middle. */
const slimeTexture = (() => {
  let tex: CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 4;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createLinearGradient(0, 0, 32, 0);
      grad.addColorStop(0, 'rgba(70,150,40,0)');
      grad.addColorStop(0.2, 'rgba(95,207,58,0.85)');
      grad.addColorStop(0.45, 'rgba(200,255,150,0.95)');
      grad.addColorStop(0.55, 'rgba(160,240,110,0.9)');
      grad.addColorStop(0.8, 'rgba(95,207,58,0.85)');
      grad.addColorStop(1, 'rgba(70,150,40,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 32, 4);
    }
    tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  };
})();

/**
 * The glistening trail the Gloop leaves on the tower's face as it slides
 * up, fading out below it. Each segment hugs the face at its own height.
 */
const SlimeTrail = ({ runRef }: { runRef: RunRef }) => {
  const segs = useRef<(Mesh | null)[]>([]);
  const materials = useMemo(
    () =>
      Array.from(
        { length: TRAIL_SEGS },
        (_, k) =>
          new MeshBasicMaterial({
            map: slimeTexture(),
            transparent: true,
            depthWrite: false,
            opacity: 0.85 * (1 - k / TRAIL_SEGS),
          })
      ),
    []
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useFrame(() => {
    const run = runRef.current;
    const hide = run.catchT !== null;
    // From the Gloop's foot down.
    const top = run.chaserY - 1.15;
    segs.current.forEach((m, k) => {
      if (!m) return;
      const y = top - (k + 0.5) * TRAIL_SEG_M;
      m.visible = !hide && y > -0.2;
      m.position.set(run.faceAt(y, 1) + 0.22, y, 0.45);
    });
  });
  return (
    <group>
      {materials.map((mat, k) => (
        <mesh
          key={k}
          ref={(m) => {
            segs.current[k] = m;
          }}
          material={mat}
          scale={[0.46, TRAIL_SEG_M + 0.02, 1]}
        >
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  );
};

export const ChaserView = ({
  runRef,
  kind,
}: {
  runRef: RunRef;
  kind: AlienKind;
}) => {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const lastY = useRef(0);
  const flash = useRef<Mesh>(null);
  const stars = useRef<Group>(null);
  const speedRef = useRef(0);
  const painted = paintedFor(kind);
  // Cel-shaded and inked, like the key art (again for each new alien).
  useLayoutEffect(() => {
    const b = body.current;
    return b ? toonify(b, { ink: 0.025, minInk: 0.09 }) : undefined;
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
    speedRef.current = speed;
    // Mirrored, so the models' +x side faces the pile (and Pip).
    r.scale.x = -1;

    // The catch scene drives the alien's whole body.
    const ct = run.catchT;
    if (ct !== null && run.catchAnchor) {
      const pose = alienCatch(kind, ct, run.catchAnchor);
      r.position.set(pose.x, pose.y, 0.55);
      b.scale.set(pose.sx, pose.sy, 1);
      b.rotation.z = pose.rot;
      b.position.y = 0;
      if (flash.current) flash.current.visible = false;
      if (stars.current) stars.current.visible = false;
      return;
    }

    // Hug the right face below Pip. Its head reaches Pip's feet just as it
    // catches Pip.
    r.position.set(run.faceAt(y - 1.0, 1) + 0.3, y - 1.35, 0.55);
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
    if (kind === 'gloop' && painted) {
      // A snail's creep: stretch up, then pull the body after it.
      const c = Math.sin(now * 3.4);
      const pull = Math.max(0, Math.sin(now * 3.4 - 0.9));
      sy = 1 + c * 0.09 + lunge * 0.35;
      sx = 1 - c * 0.06 + pull * 0.04 + lunge * 0.2;
    } else if (kind === 'gloop') {
      const w = Math.sin(now * 5) * 0.06;
      sx = 1 + w + lunge * 0.2;
      sy = 1 - w + lunge * 0.35;
    } else if (kind === 'brute') {
      // Crouch while waiting, stretch while leaping.
      const leaping = speed > 0.6;
      sy = leaping ? 1.12 : 0.95 + Math.sin(now * 3) * 0.02;
      sx = 2 - sy;
    } else if (kind === 'stalker') {
      // Stretches as it speeds up.
      const k = Math.min(1, Math.max(0, speed / 0.6));
      sy = 1 + k * 0.3 + lunge * 0.25;
      sx = 1 - k * 0.12;
    } else {
      sx = sy = 1 + lunge * 0.3;
    }
    const pop =
      appear < 1 ? 0.4 + appear * 0.6 + Math.sin(appear * Math.PI) * 0.3 : 1;
    b.scale.set(sx * pop, sy * pop, pop);
    b.rotation.z =
      (stunned ? Math.sin(now * 9) * 0.25 : Math.sin(now * 1.7) * 0.05) -
      hit * 0.5;
    b.position.y = -hit * 0.3;
    if (flash.current) flash.current.visible = lunge > 0.05 || hit > 0;
    if (stars.current) {
      // The painted stunned pose draws its own stars.
      stars.current.visible = stunned && !painted;
      stars.current.rotation.y = now * 6;
    }
  });

  return (
    <>
      {kind === 'gloop' && painted && <SlimeTrail runRef={runRef} />}
      <group ref={root}>
        <group ref={body}>
          {painted ? (
            // Mirrored back: the art already faces left, toward the pile.
            <ArtPlane
              name={painted.art}
              height={painted.height}
              position={[0, -painted.sink, 0]}
              flipX
              frame={() => paintedPose(runRef.current, kind, speedRef.current)}
            />
          ) : (
            <AlienModel kind={kind} runRef={runRef} />
          )}
        </group>
        {/* A flash when it lunges at Pip or a bolt hits it. */}
        <mesh ref={flash} position={[0, 0.7, -0.1]} visible={false}>
          <sphereGeometry args={[0.85, 24, 16]} />
          <meshBasicMaterial color="#fff1a8" transparent opacity={0.3} />
        </mesh>
        {/* Dizzy stars while it's stunned. */}
        <group ref={stars} position={[0, 1.75, 0]} visible={false}>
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
    </>
  );
};
