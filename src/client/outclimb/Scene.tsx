import { Canvas, useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  type Group,
  type Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Sprite,
} from 'three';
import { createGlowSpriteTexture } from './textures';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import type { Chaser } from '../../shared/outclimb/daily';
import { ChaserView } from './Chaser';
import { Pip } from './Pip';
import { Backdrop, BuildingBody } from './City';
import { MoveFx } from './MoveFx';
import { GROUND } from './looks';
import type { BuildingInfo, PieceInfo, Run } from './run';
import { Junk } from './Junk';
import { junkKind } from './junkKinds';
import { Sky } from './Sky';
import { INK, toonify } from './toon';

const FOV = 40;
const DUST_POOL = 60;
const SPARK_POOL = 80;
const RING_POOL = 10;

/** Advances the run every frame (in real time; the run handles slow-mo). */
const Driver = ({
  runRef,
  paused,
}: {
  runRef: { current: Run };
  paused: boolean;
}) => {
  useFrame((_, dt) => {
    if (!paused) runRef.current.update(Math.min(dt, 0.05));
  });
  return null;
};

/** Side-on camera that eases up with the tower and shakes on impacts. */
const CameraRig = ({
  runRef,
  insetTop,
  insetBottom,
}: {
  runRef: { current: Run };
  insetTop: number;
  insetBottom: number;
}) => {
  const zoom = useRef(1);
  const focus = useRef(0);
  useFrame(({ camera, size, clock }, dt) => {
    if (!('isPerspectiveCamera' in camera)) return;
    const cam: PerspectiveCamera = camera;
    const run = runRef.current;
    const availH = Math.max(100, size.height - insetTop - insetBottom);
    const aspect = size.width / availH;
    // Keep FEEL.viewWidth metres across, and at least 10 m tall.
    const viewH = Math.max(FEEL.viewWidth / aspect, 10);
    const fullH = (viewH * size.height) / availH;
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    // A slight push-in during slow-mo.
    // Pushes in during slow-mo, and as the chaser closes in.
    // A punch-in on every bump; a close-up on Pip when it's caught.
    const punch = Math.exp(-(run.realTime - run.bumpRealAt) * 7) * 0.14;
    const caught = run.catchFocus();
    const target = caught
      ? 0.58
      : (run.timeScale < 0.9 ? 0.92 : 1) *
        (1 - FEEL.dangerZoom * run.danger) *
        (1 - punch);
    zoom.current += (target - zoom.current) * Math.min(1, dt * 5);
    const dist = (fullH / 2 / tan) * zoom.current;
    const t = clock.elapsedTime;
    // Impacts, plus a constant tremble when the chaser is close.
    const s = run.shake + FEEL.tremble * run.danger * run.danger;
    const sx = Math.sin(t * 47) * s + Math.sin(t * 89) * s * 0.4;
    const sy = Math.cos(t * 53) * s * 0.7;
    // Centre the free area between the HUD bars.
    const shift = ((insetBottom - insetTop) / 2 / size.height) * fullH;
    // Slide the view over to Pip during the catch scene.
    focus.current += ((caught ? 1 : 0) - focus.current) * Math.min(1, dt * 4);
    const f = focus.current;
    const cx = run.camX + ((caught?.x ?? run.camX) - run.camX) * f;
    const cy =
      run.camY - shift + ((caught?.y ?? run.camY) - (run.camY - shift)) * f;
    cam.position.set(cx + sx, cy + sy, dist);
    cam.lookAt(cx + sx * 0.5, cy, 0);
    if (cam.fov !== FOV) {
      cam.fov = FOV;
      cam.updateProjectionMatrix();
    }
    if (cam.far < dist * 4) {
      cam.far = dist * 4;
      cam.updateProjectionMatrix();
    }
  });
  return null;
};

/** One dropped piece: falling, placed (with squash and sway), or toppling. */
const PieceView = ({
  runRef,
  piece,
}: {
  runRef: { current: Run };
  piece: PieceInfo;
}) => {
  const g = useRef<Group>(null);
  const { index } = piece;
  useFrame(() => {
    const run = runRef.current;
    const p = run.pieces.find((q) => q.index === index);
    const grp = g.current;
    if (!grp || !p) return;
    let sx = 1;
    let sy = 1;
    if (p.state === 'placed' && p.landedAt !== null) {
      const d = FEEL.squashMs / 1000;
      const t = run.time - p.landedAt;
      if (t < d * 1.5) {
        // Damped spring: squash down, stretch up, settle.
        const f = Math.exp((-4 * t) / d) * Math.cos((3 * Math.PI * t) / d);
        const amt = FEEL.squash * (0.5 + p.event.impact) * f;
        sy = 1 - amt;
        sx = 1 + amt * 0.6;
      }
    } else if (p.state === 'falling') {
      // Stretched a touch by speed.
      const v = FEEL.fallGravity * p.fallT;
      sy = 1 + Math.min(0.12, v * 0.006);
      sx = 1 / sy;
    }
    const sway = p.state === 'placed' ? run.swayAt(p.y) : 0;
    grp.position.set(p.x + sway, p.y, 0);
    grp.rotation.z = p.rot;
    grp.scale.set(sx, sy, 1);
    grp.visible = p.y > run.camY - 16;
  });
  return (
    <group ref={g}>
      <Junk kind={junkKind(index)} w={piece.w} h={piece.h} />
    </group>
  );
};

/** Length of one mast section, metres. */
const SEG = 1.1;
/** Mast sections kept around the camera (the mast is as tall as the tower). */
const MAST_SECTIONS = 30;
/** Where the mast stands, and how far below the boom tip the cab sits. */
const MAST_X = -FEEL.viewWidth / 2 - 0.15;
const CAB_DROP = 1.7;
const CRANE = '#ffc23d';

/** A thin round bar from a to b (in the xy plane). */
const Bar = ({
  a,
  b,
  r = 0.045,
  color = CRANE,
}: {
  a: [number, number];
  b: [number, number];
  r?: number;
  color?: string;
}) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return (
    <mesh
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]}
      rotation={[0, 0, Math.atan2(dy, dx) - Math.PI / 2]}
    >
      <cylinderGeometry args={[r, r, Math.hypot(dx, dy), 8]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
};

/** A flat lattice girder along +x: two chords and zig-zag bracing. */
const Lattice = ({ length, depth }: { length: number; depth: number }) => {
  const n = Math.max(1, Math.round(length / depth));
  const step = length / n;
  return (
    <group>
      <Bar a={[0, 0]} b={[length, 0]} r={0.07} />
      <Bar a={[0, depth]} b={[length, depth]} r={0.07} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i}>
          <Bar a={[i * step, 0]} b={[i * step, depth]} />
          <Bar
            a={[i * step, i % 2 ? depth : 0]}
            b={[(i + 1) * step, i % 2 ? 0 : depth]}
          />
        </group>
      ))}
      <Bar a={[length, 0]} b={[length, depth]} />
    </group>
  );
};

/** One section of the mast (a vertical lattice), origin at its bottom. */
const MastSection = () => (
  <group>
    <Bar a={[-0.3, 0]} b={[-0.3, SEG]} r={0.08} />
    <Bar a={[0.3, 0]} b={[0.3, SEG]} r={0.08} />
    <Bar a={[-0.3, 0]} b={[0.3, 0]} />
    <Bar a={[-0.3, 0]} b={[0.3, SEG]} />
  </group>
);

/** The boom: from the cab up to the tip, where the rope hangs. */
const BOOM_DX = -MAST_X;
const BOOM_DY = CAB_DROP - 0.5;
const BOOM_LEN = Math.hypot(BOOM_DX, BOOM_DY);
const BOOM_ANGLE = Math.atan2(BOOM_DY, BOOM_DX);

/** Crane: mast, cab, boom, rope, hook, and the junk hanging in its straps. */
const Crane = ({
  runRef,
  nextIndex,
}: {
  runRef: { current: Run };
  nextIndex: number;
}) => {
  const root = useRef<Group>(null);
  const mast = useRef<(Group | null)[]>([]);
  const top = useRef<Group>(null);
  const footing = useRef<Group>(null);
  const rope = useRef<Mesh>(null);
  const hook = useRef<Group>(null);
  const hanging = useRef<Group>(null);
  useLayoutEffect(() => {
    const r = root.current;
    return r ? toonify(r, { ink: 0.025, minInk: 0.02 }) : undefined;
  }, []);
  useFrame(() => {
    const run = runRef.current;
    const h = run.hook();
    const cabY = h.pivotY - CAB_DROP;
    // The mast runs from its footing on the street all the way up to the
    // cab; only the sections near the camera are drawn.
    const base =
      GROUND + Math.max(0, Math.floor((run.camY - 16 - GROUND) / SEG)) * SEG;
    mast.current.forEach((g, i) => {
      if (!g) return;
      const y = base + i * SEG;
      g.visible = y + SEG <= cabY && y >= GROUND;
      g.position.set(h.pivotX + MAST_X, y, -0.6);
    });
    footing.current?.position.set(h.pivotX + MAST_X, GROUND + 0.3, -0.6);
    top.current?.position.set(h.pivotX + MAST_X, cabY, -0.6);
    if (rope.current) {
      const dx = h.x - h.pivotX;
      const len = Math.sqrt(dx * dx + (h.pivotY - h.y) ** 2);
      rope.current.scale.y = len;
      rope.current.position.set(h.pivotX + dx / 2, (h.pivotY + h.y) / 2, 0);
      rope.current.rotation.z = h.angle;
    }
    if (hook.current) {
      hook.current.position.set(h.x, h.y, 0);
      hook.current.rotation.z = h.angle;
    }
    if (hanging.current) {
      const ready = run.ready;
      const a = run.arrival;
      hanging.current.visible = !run.tower.finished && (ready || a < 1);
      hanging.current.position.set(h.x, h.y - 0.35 - SIM.blockH, 0);
      hanging.current.rotation.z = -h.angle * 0.6;
    }
  });
  const strapTop: [number, number] = [0, 0.3 + SIM.blockH];
  return (
    <group ref={root}>
      {Array.from({ length: MAST_SECTIONS }, (_, i) => (
        <group
          key={i}
          ref={(g) => {
            mast.current[i] = g;
          }}
        >
          <MastSection />
        </group>
      ))}
      {/* The mast's concrete footing on the street */}
      <group ref={footing}>
        <mesh>
          <boxGeometry args={[1.5, 0.6, 1.5]} />
          <meshStandardMaterial color="#8f88b0" />
        </mesh>
        <mesh position={[0, 0.38, 0]}>
          <boxGeometry args={[0.9, 0.16, 0.9]} />
          <meshStandardMaterial color="#6f6890" />
        </mesh>
      </group>
      <group ref={top}>
        {/* A mast stub under the cab, bridging down to the sections */}
        <Bar a={[-0.3, -SEG - 0.1]} b={[-0.3, 0.5]} r={0.08} />
        <Bar a={[0.3, -SEG - 0.1]} b={[0.3, 0.5]} r={0.08} />
        <Bar a={[-0.3, -SEG - 0.1]} b={[0.3, 0.5]} />
        {/* Cab */}
        <mesh position={[0.25, 0.1, 0.5]}>
          <boxGeometry args={[1.0, 0.85, 0.9]} />
          <meshStandardMaterial color={CRANE} />
        </mesh>
        <mesh position={[0.45, 0.18, 0.96]}>
          <boxGeometry args={[0.45, 0.4, 0.04]} />
          <meshStandardMaterial color="#6a5cb8" />
        </mesh>
        {/* Counter-jib and its weight */}
        <group position={[0, 0.5, 0]} rotation={[0, 0, Math.PI]}>
          <Lattice length={2.4} depth={0.45} />
        </group>
        <mesh position={[-2.1, 0.15, 0]}>
          <boxGeometry args={[0.8, 0.7, 0.7]} />
          <meshStandardMaterial color="#8f88b0" />
        </mesh>
        {/* The boom, up to the tip over the tower */}
        <group position={[0, 0.5, 0]} rotation={[0, 0, BOOM_ANGLE]}>
          <Lattice length={BOOM_LEN + 0.4} depth={0.5} />
        </group>
        {/* A tie from the mast top to the boom tip */}
        <Bar a={[0, 1.6]} b={[BOOM_DX, CAB_DROP]} r={0.025} color={INK} />
        <Bar a={[0, 1.6]} b={[-2.1, 0.5]} r={0.025} color={INK} />
        <Bar a={[0, 0.5]} b={[0, 1.6]} r={0.08} />
      </group>
      <mesh ref={rope}>
        <cylinderGeometry args={[0.03, 0.03, 1, 6]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      <group ref={hook}>
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[0.32, 0.2, 0.3]} />
          <meshStandardMaterial color={CRANE} />
        </mesh>
        <mesh position={[0, -0.22, 0]} rotation={[0, 0, Math.PI * 0.15]}>
          <torusGeometry args={[0.13, 0.05, 8, 16, Math.PI * 1.4]} />
          <meshStandardMaterial color={CRANE} />
        </mesh>
      </group>
      <group ref={hanging}>
        {/* Straps from the hook to the load's top corners */}
        <Bar a={strapTop} b={[-0.7, SIM.blockH]} r={0.022} color={INK} />
        <Bar a={strapTop} b={[0.7, SIM.blockH]} r={0.022} color={INK} />
        <Junk kind={junkKind(nextIndex)} w={SIM.blockW} h={SIM.blockH} />
      </group>
    </group>
  );
};

/** Pooled dust puffs. */
const DustView = ({ runRef }: { runRef: { current: Run } }) => {
  const refs = useRef<(Mesh | null)[]>([]);
  useFrame(() => {
    const dust = runRef.current.dust;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const d = dust[i];
      if (!d) {
        m.visible = false;
        return;
      }
      m.visible = true;
      const k = d.age / d.life;
      m.position.set(d.x, d.y, 0.75);
      m.scale.setScalar(d.size * (0.6 + k * 2.2) * (1 - k * k));
    });
  });
  return (
    <group>
      {Array.from({ length: DUST_POOL }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          visible={false}
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial
            color="#fbf3e4"
            transparent
            opacity={0.6}
            roughness={1}
          />
        </mesh>
      ))}
    </group>
  );
};

/** Pooled glowing sparks (PERFECTs, bolt hits, grapple bursts). */
const SparkView = ({ runRef }: { runRef: { current: Run } }) => {
  const refs = useRef<(Sprite | null)[]>([]);
  const glow = useMemo(() => createGlowSpriteTexture(), []);
  useFrame(() => {
    const sparks = runRef.current.sparks;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const d = sparks[i];
      if (!d) {
        m.visible = false;
        return;
      }
      m.visible = true;
      const k = d.age / d.life;
      m.position.set(d.x, d.y, 0.9);
      m.scale.setScalar(d.size * 4 * (1 - k));
      m.material.color.set(d.color ?? '#ffe066');
      m.material.opacity = 1 - k * k;
    });
  });
  return (
    <group>
      {Array.from({ length: SPARK_POOL }, (_, i) => (
        <sprite
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          visible={false}
        >
          <spriteMaterial
            map={glow}
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            fog={false}
          />
        </sprite>
      ))}
    </group>
  );
};

/** Pooled shock rings that spread out from a PERFECT or a hit. */
const RingView = ({ runRef }: { runRef: { current: Run } }) => {
  const refs = useRef<(Mesh | null)[]>([]);
  useFrame(() => {
    const rings = runRef.current.rings;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const r = rings[i];
      if (!r) {
        m.visible = false;
        return;
      }
      m.visible = true;
      const k = r.age / r.life;
      const ease = 1 - (1 - k) * (1 - k);
      m.position.set(r.x, r.y, 0.85);
      m.scale.set(0.3 + ease * r.maxScale, (0.3 + ease * r.maxScale) * 0.35, 1);
      if (m.material instanceof MeshBasicMaterial) {
        m.material.color.set(r.color);
        m.material.opacity = 0.9 * (1 - k);
      }
    });
  });
  return (
    <group>
      {Array.from({ length: RING_POOL }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          visible={false}
        >
          <ringGeometry args={[0.82, 1, 40]} />
          <meshBasicMaterial
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            fog={false}
          />
        </mesh>
      ))}
    </group>
  );
};

export type SceneProps = {
  runRef: { current: Run };
  /** The pieces to draw (changes on drops and clean-ups). */
  pieces: PieceInfo[];
  /** Index of the piece on the hook. */
  nextIndex: number;
  chaser: Chaser;
  /** The building the tower stands on. */
  building: BuildingInfo;
  /** Changes for each new run, so its pieces mount fresh. */
  runKey: number;
  /** Freeze the run (menus and result cards over the scene). */
  paused: boolean;
  insetTop: number;
  insetBottom: number;
};

export const Scene = ({
  runRef,
  pieces,
  nextIndex,
  chaser,
  building,
  runKey,
  paused,
  insetTop,
  insetBottom,
}: SceneProps) => (
  <Canvas
    flat
    dpr={[1, 1.75]}
    camera={{ fov: FOV, position: [0, 3, 20], near: 0.1, far: 300 }}
    style={{ touchAction: 'none' }}
  >
    {/* Flat (no tone mapping) so toon colours come out as picked. */}
    <hemisphereLight args={['#ffffff', '#8f86c8', 1.0]} />
    <directionalLight position={[6, 14, 10]} intensity={1.15} color="#fff4e6" />
    <Driver runRef={runRef} paused={paused} />
    <CameraRig runRef={runRef} insetTop={insetTop} insetBottom={insetBottom} />
    <Sky runRef={runRef} chaser={chaser} />
    <Backdrop />
    <BuildingBody key={runKey} b={building} />
    <ChaserView runRef={runRef} kind={chaser} />
    <MoveFx runRef={runRef} />
    <Pip runRef={runRef} />
    <Crane runRef={runRef} nextIndex={nextIndex} />
    {pieces.map((p) => (
      <PieceView key={`${runKey}:${p.index}`} runRef={runRef} piece={p} />
    ))}
    <DustView runRef={runRef} />
    <RingView runRef={runRef} />
    <SparkView runRef={runRef} />
  </Canvas>
);
