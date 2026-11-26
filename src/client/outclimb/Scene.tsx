import { Canvas, useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, PerspectiveCamera } from 'three';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import type { Chaser } from '../../shared/outclimb/daily';
import { ChaserView } from './Chaser';
import { LOOKS } from './looks';
import { Pip } from './Pip';
import type { PieceInfo, Run } from './run';

const FOV = 40;
/** Depth of the pieces toward the camera. */
const DEPTH = 1.4;
const DUST_POOL = 60;

const PALETTE = [
  '#f2a541',
  '#e2574c',
  '#4f9dde',
  '#5cb85c',
  '#f0d04a',
  '#b07cd8',
];
const pieceColor = (index: number) => PALETTE[index % PALETTE.length]!;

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
    const target =
      (run.timeScale < 0.9 ? 0.92 : 1) * (1 - FEEL.dangerZoom * run.danger);
    zoom.current += (target - zoom.current) * Math.min(1, dt * 5);
    const dist = (fullH / 2 / tan) * zoom.current;
    const t = clock.elapsedTime;
    // Impacts, plus a constant tremble when the chaser is close.
    const s = run.shake + FEEL.tremble * run.danger * run.danger;
    const sx = Math.sin(t * 47) * s + Math.sin(t * 89) * s * 0.4;
    const sy = Math.cos(t * 53) * s * 0.7;
    // Centre the free area between the HUD bars.
    const shift = ((insetBottom - insetTop) / 2 / size.height) * fullH;
    cam.position.set(sx, run.camY + sy - shift, dist);
    cam.lookAt(sx * 0.5, run.camY - shift, 0);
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

/** A block whose origin is its bottom centre, so squash keeps it grounded. */
const Block = ({ w, h, color }: { w: number; h: number; color: string }) => (
  <group>
    <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
      <boxGeometry args={[w, h, DEPTH]} />
      <meshStandardMaterial color={color} flatShading />
    </mesh>
    {/* A darker band so stacked blocks read as separate pieces. */}
    <mesh position={[0, 0.06, 0]}>
      <boxGeometry args={[w + 0.02, 0.12, DEPTH + 0.02]} />
      <meshStandardMaterial color="#3b2a1a" transparent opacity={0.25} />
    </mesh>
  </group>
);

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
      <Block w={piece.w} h={piece.h} color={pieceColor(index)} />
    </group>
  );
};

/** Crane mast, jib, trolley, rope, hook and the hanging piece. */
const Crane = ({
  runRef,
  nextIndex,
}: {
  runRef: { current: Run };
  nextIndex: number;
}) => {
  const mast = useRef<Mesh>(null);
  const jib = useRef<Group>(null);
  const rope = useRef<Mesh>(null);
  const hook = useRef<Group>(null);
  const hanging = useRef<Group>(null);
  useFrame(() => {
    const run = runRef.current;
    const h = run.hook();
    const mastX = -FEEL.viewWidth / 2 - 0.6;
    if (mast.current) {
      const top = h.pivotY + 0.6;
      mast.current.scale.y = top + 3;
      mast.current.position.set(mastX, (top - 3) / 2, -1.5);
    }
    jib.current?.position.set(0, h.pivotY + 0.25, 0);
    if (rope.current) {
      const len = Math.sqrt(h.x * h.x + (h.pivotY - h.y) ** 2);
      rope.current.scale.y = len;
      rope.current.position.set(h.x / 2, (h.pivotY + h.y) / 2, 0);
      rope.current.rotation.z = h.angle;
    }
    hook.current?.position.set(h.x, h.y, 0);
    if (hanging.current) {
      const ready = run.ready;
      const a = run.arrival;
      hanging.current.visible = !run.tower.finished && (ready || a < 1);
      hanging.current.position.set(h.x, h.y - 0.35 - SIM.blockH, 0);
      hanging.current.rotation.z = -h.angle * 0.6;
    }
  });
  return (
    <group>
      <mesh ref={mast}>
        <boxGeometry args={[0.5, 1, 0.5]} />
        <meshStandardMaterial color="#e8b031" flatShading />
      </mesh>
      <group ref={jib}>
        <mesh position={[-1.5, 0, -0.2]}>
          <boxGeometry args={[FEEL.viewWidth + 4, 0.35, 0.35]} />
          <meshStandardMaterial color="#e8b031" flatShading />
        </mesh>
        <mesh position={[0, -0.25, 0]}>
          <boxGeometry args={[0.6, 0.3, 0.6]} />
          <meshStandardMaterial color="#3b3b3b" flatShading />
        </mesh>
      </group>
      <mesh ref={rope}>
        <cylinderGeometry args={[0.025, 0.025, 1, 6]} />
        <meshStandardMaterial color="#2b2b2b" />
      </mesh>
      <group ref={hook}>
        <mesh position={[0, -0.12, 0]}>
          <boxGeometry args={[0.3, 0.24, 0.3]} />
          <meshStandardMaterial color="#555" flatShading />
        </mesh>
      </group>
      <group ref={hanging}>
        <Block w={SIM.blockW} h={SIM.blockH} color={pieceColor(nextIndex)} />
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

/** Pip's rock: the base, on a tall pillar rising from the ground. */
const Rock = ({ ground }: { ground: string }) => (
  <group>
    <mesh position={[0, -0.3, 0]} receiveShadow castShadow>
      <boxGeometry args={[SIM.baseW, 0.6, DEPTH + 0.4]} />
      <meshStandardMaterial color="#8d857a" flatShading />
    </mesh>
    <mesh position={[0, -4.3, 0]} receiveShadow>
      <boxGeometry args={[SIM.baseW * 0.8, 7.4, DEPTH]} />
      <meshStandardMaterial color="#6b645b" flatShading />
    </mesh>
    <mesh position={[0, -8.25, -6]} receiveShadow>
      <boxGeometry args={[200, 0.5, 30]} />
      <meshStandardMaterial color={ground} flatShading />
    </mesh>
    {/* Height ticks every metre, longer every 5. */}
    {Array.from({ length: 201 }, (_, m) => (
      <mesh key={m} position={[FEEL.viewWidth / 2 - 0.4, m, -1]}>
        <boxGeometry args={[m % 5 === 0 ? 0.6 : 0.25, 0.05, 0.05]} />
        <meshBasicMaterial color={m % 5 === 0 ? '#ffffff' : '#dbe9f4'} />
      </mesh>
    ))}
  </group>
);

export type SceneProps = {
  runRef: { current: Run };
  /** The pieces to draw (changes on drops and clean-ups). */
  pieces: PieceInfo[];
  /** Index of the piece on the hook. */
  nextIndex: number;
  chaser: Chaser;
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
  runKey,
  paused,
  insetTop,
  insetBottom,
}: SceneProps) => (
  <Canvas
    shadows
    dpr={[1, 1.75]}
    camera={{ fov: FOV, position: [0, 3, 20], near: 0.1, far: 300 }}
    style={{ touchAction: 'none' }}
  >
    <color attach="background" args={[LOOKS[chaser].sky]} />
    <hemisphereLight args={['#ffffff', '#8bb174', 1.15]} />
    <directionalLight
      position={[6, 14, 10]}
      intensity={1.7}
      castShadow
      shadow-mapSize={[1024, 1024]}
    />
    <Driver runRef={runRef} paused={paused} />
    <CameraRig runRef={runRef} insetTop={insetTop} insetBottom={insetBottom} />
    <Rock ground={LOOKS[chaser].ground} />
    <ChaserView runRef={runRef} kind={chaser} />
    <Pip runRef={runRef} />
    <Crane runRef={runRef} nextIndex={nextIndex} />
    {pieces.map((p) => (
      <PieceView key={`${runKey}:${p.index}`} runRef={runRef} piece={p} />
    ))}
    <DustView runRef={runRef} />
  </Canvas>
);
