import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group, Mesh, PerspectiveCamera } from 'three';
import type { Placement, Pose, Tower } from '../../shared/api';
import type { DayConfig } from '../../shared/tallorder/config';
import { DT, type TowerSim } from '../../shared/tallorder/sim';
import { sfx } from '../lib/sfx';
import { DEPTH, PieceMesh } from './PieceMesh';

/** Width the camera always keeps in view (drop range ±3 m plus margin). */
const VIEW_W = 7.6;
const FOV = 38;
const MAX_STEPS_PER_FRAME = 4;

type Ref<T> = { current: T };

export type SceneProps = {
  config: DayConfig;
  /** The live run, or null when showing a finished tower from poses. */
  simRef: Ref<TowerSim | null>;
  /** A run is in progress (simRef holds its world). */
  live: boolean;
  /** Changes for each new run, so its pieces mount fresh. */
  runId: number;
  /** A drop is queued until the tower settles. */
  queued: boolean;
  /** Bumped on every drop so the piece list re-renders. */
  dropped: number;
  aim: Placement | null;
  /** A drop waiting for the tower to settle. */
  queuedRef: Ref<Placement | null>;
  onDropped: () => void;
  onDone: () => void;
  /** Live tower height, reported a few times a second. */
  onHeight: (h: number) => void;
  /** Finished tower (results view). */
  mine: Pose[] | null;
  ghosts: Tower[];
  insetTop: number;
  insetBottom: number;
};

/** Advances the physics at a fixed step and releases queued drops. */
const Stepper = ({
  simRef,
  queuedRef,
  onDropped,
  onDone,
  onHeight,
}: Pick<
  SceneProps,
  'simRef' | 'queuedRef' | 'onDropped' | 'onDone' | 'onHeight'
>) => {
  const acc = useRef(0);
  const doneSent = useRef<TowerSim | null>(null);
  const lastReport = useRef(0);
  const prevOn = useRef(0);
  useFrame((st, dt) => {
    const sim = simRef.current;
    if (!sim) return;
    acc.current = Math.min(acc.current + dt, DT * MAX_STEPS_PER_FRAME);
    while (acc.current >= DT) {
      const q = queuedRef.current;
      if (sim.phase === 'aim' && q) {
        // Same order as the server replay: drop on the first settled step.
        sim.drop(q);
        queuedRef.current = null;
        sfx.click();
        onDropped();
      }
      if (sim.phase === 'aim' || sim.phase === 'done') {
        acc.current = 0;
        break;
      }
      sim.step();
      acc.current -= DT;
    }
    const t = st.clock.elapsedTime;
    if (t - lastReport.current > 0.12) {
      lastReport.current = t;
      onHeight(sim.towerTop());
      const on = sim.onTower();
      if (on < prevOn.current) sfx.thud();
      prevOn.current = on;
    }
    if (sim.phase === 'done' && doneSent.current !== sim) {
      doneSent.current = sim;
      onHeight(sim.towerTop());
      onDone();
    }
  });
  return null;
};

/** A live piece, following its physics body. */
const LivePiece = ({
  simRef,
  index,
  kind,
}: {
  simRef: Ref<TowerSim | null>;
  index: number;
  kind: number;
}) => {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current;
    const p = simRef.current?.pieces[index];
    if (!g || !p) return;
    if (p.gone) {
      g.visible = false;
      return;
    }
    const t = p.body.translation();
    g.position.set(t.x, t.y, 0);
    g.rotation.z = p.body.rotation();
  });
  return (
    <group ref={ref}>
      <PieceMesh kind={kind} />
    </group>
  );
};

const PosedPiece = ({
  pose,
  z = 0,
  opacity = 1,
  color,
}: {
  pose: Pose;
  z?: number;
  opacity?: number;
  color?: string;
}) => (
  <group position={[pose.x, pose.y, z]} rotation={[0, 0, pose.a]}>
    <PieceMesh
      kind={pose.kind}
      opacity={opacity}
      {...(color ? { color } : {})}
    />
  </group>
);

const Platform = ({
  config,
  simRef,
}: {
  config: DayConfig;
  simRef: Ref<TowerSim | null>;
}) => {
  const plank = useRef<Group>(null);
  useFrame(() => {
    const sim = simRef.current;
    if (plank.current && sim)
      plank.current.rotation.z = sim.platform.rotation();
  });
  const color =
    config.twist === 'ice'
      ? '#bfe9ff'
      : config.twist === 'heavy'
        ? '#6b6f7a'
        : '#8a6a4a';
  return (
    <group>
      <group ref={plank} position={[0, -0.25, 0]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[config.platformHalf * 2, 0.5, DEPTH + 0.6]} />
          <meshStandardMaterial
            color={color}
            flatShading
            roughness={config.twist === 'ice' ? 0.15 : 0.9}
          />
        </mesh>
      </group>
      {config.twist === 'seesaw' ? (
        <mesh position={[0, -1.1, 0]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[1, 1, DEPTH]} />
          <meshStandardMaterial color="#5a4632" flatShading />
        </mesh>
      ) : null}
      <mesh position={[0, -5, 0]} receiveShadow>
        <boxGeometry args={[config.twist === 'seesaw' ? 0.5 : 1, 9, 1]} />
        <meshStandardMaterial color="#5a4632" flatShading />
      </mesh>
      {/* Height ruler, one tick per metre. */}
      {Array.from({ length: 31 }, (_, m) => (
        <mesh key={m} position={[-3.75, m, -0.6]}>
          <boxGeometry args={[m % 5 === 0 ? 0.5 : 0.25, 0.04, 0.04]} />
          <meshBasicMaterial color={m % 5 === 0 ? '#ffffff' : '#d8e8f5'} />
        </mesh>
      ))}
    </group>
  );
};

/** Streaks that blow across the screen on windy days. */
const Wind = ({ dir, camYRef }: { dir: number; camYRef: Ref<number> }) => {
  const refs = useRef<(Mesh | null)[]>([]);
  const seeds = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        y: ((i * 7.31) % 12) - 6,
        s: 4 + ((i * 3.7) % 4),
        o: i * 1.37,
      })),
    []
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    refs.current.forEach((m, i) => {
      const s = seeds[i];
      if (!m || !s) return;
      const span = 12;
      const x = ((((s.o + t * s.s) % span) + span) % span) - span / 2;
      m.position.set(dir * x, camYRef.current + s.y, -1.5);
    });
  });
  return (
    <group>
      {seeds.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
        >
          <boxGeometry args={[0.9, 0.03, 0.03]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.55} />
        </mesh>
      ))}
    </group>
  );
};

/** The next piece hanging over the tower, plus a drop guide. */
const AimGhost = ({
  simRef,
  aim,
  kind,
  waiting,
}: {
  simRef: Ref<TowerSim | null>;
  aim: Placement;
  kind: number;
  waiting: boolean;
}) => {
  const g = useRef<Group>(null);
  useFrame(({ clock }) => {
    const sim = simRef.current;
    if (!g.current || !sim) return;
    const y = sim.spawnY();
    g.current.position.set(
      aim.x,
      y + Math.sin(clock.elapsedTime * 3) * 0.04,
      0
    );
    g.current.visible = sim.phase === 'aim' || sim.phase === 'settling';
  });
  return (
    <group ref={g}>
      <group rotation={[0, 0, aim.rot * (Math.PI / 2)]}>
        <PieceMesh
          kind={kind}
          opacity={waiting ? 0.9 : 0.75}
          emissive="#ffffff"
        />
      </group>
      <mesh position={[0, -6, -0.05]}>
        <boxGeometry args={[0.03, 12, 0.03]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.35} />
      </mesh>
    </group>
  );
};

/** Follows the tower: the next piece stays near the top of the screen. */
const FollowCamera = ({
  simRef,
  mine,
  ghosts,
  insetTop,
  insetBottom,
  camYRef,
}: {
  simRef: Ref<TowerSim | null>;
  mine: Pose[] | null;
  ghosts: Tower[];
  insetTop: number;
  insetBottom: number;
  camYRef: Ref<number>;
}) => {
  const fitted = useRef('');
  const tallest = useMemo(() => {
    const hs = ghosts.map((t) => t.height);
    for (const p of mine ?? []) hs.push(p.y + 1);
    return Math.max(0, ...hs);
  }, [mine, ghosts]);
  useFrame(({ camera, size }, dt) => {
    if (!('isPerspectiveCamera' in camera)) return;
    const cam: PerspectiveCamera = camera;
    const availH = Math.max(100, size.height - insetTop - insetBottom);
    const aspect = size.width / availH;
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    const sim = simRef.current;
    // Visible height of the free area.
    let viewH = Math.max(VIEW_W / aspect, 9);
    let target: number;
    if (sim) {
      target = Math.max(viewH * 0.5 - 1.6, sim.spawnY() + 1 - viewH * 0.5);
    } else {
      viewH = Math.max(viewH, tallest + 4);
      target = Math.max(viewH * 0.5 - 1.6, tallest / 2);
    }
    // Camera distance so the free area shows `viewH` metres.
    const fullH = (viewH * size.height) / availH;
    const dist = fullH / 2 / tan;
    camYRef.current += (target - camYRef.current) * Math.min(1, dt * 3);
    cam.position.set(0, camYRef.current + 0.6, dist);
    cam.lookAt(0, camYRef.current, 0);
    const key = `${size.width}x${size.height}:${insetTop}:${insetBottom}`;
    if (fitted.current !== key) {
      fitted.current = key;
      cam.fov = FOV;
      cam.setViewOffset(
        size.width,
        size.height,
        0,
        (insetBottom - insetTop) / 2,
        size.width,
        size.height
      );
      cam.updateProjectionMatrix();
    }
  });
  return null;
};

export const Scene = (props: SceneProps) => {
  const { config, simRef, dropped, aim, mine, ghosts } = props;
  const camYRef = useRef(3);
  const { live } = props;
  const nextKind = config.pieces[dropped];
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ fov: FOV, position: [0, 3, 20], near: 0.1, far: 200 }}
      style={{ touchAction: 'none' }}
    >
      <color
        attach="background"
        args={[config.twist === 'wind' ? '#a9c6dd' : '#9ad1f5']}
      />
      <fog attach="fog" args={['#9ad1f5', 30, 90]} />
      <hemisphereLight args={['#ffffff', '#6b8f71', 1.2]} />
      <directionalLight
        position={[5, 12, 8]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={30}
        shadow-camera-bottom={-4}
      />
      <FollowCamera
        simRef={simRef}
        mine={mine}
        ghosts={ghosts}
        insetTop={props.insetTop}
        insetBottom={props.insetBottom}
        camYRef={camYRef}
      />
      <Stepper
        simRef={simRef}
        queuedRef={props.queuedRef}
        onDropped={props.onDropped}
        onDone={props.onDone}
        onHeight={props.onHeight}
      />
      <Platform config={config} simRef={simRef} />
      <mesh position={[0, -9.5, -10]} receiveShadow>
        <boxGeometry args={[120, 1, 40]} />
        <meshStandardMaterial color="#7fb069" flatShading />
      </mesh>
      {config.wind !== 0 && (
        <Wind dir={Math.sign(config.wind)} camYRef={camYRef} />
      )}
      {live &&
        Array.from({ length: dropped }, (_, i) => (
          <LivePiece
            key={`${props.runId}:${i}`}
            simRef={simRef}
            index={i}
            kind={config.pieces[i] ?? 0}
          />
        ))}
      {live && aim && nextKind !== undefined && (
        <AimGhost
          simRef={simRef}
          aim={aim}
          kind={nextKind}
          waiting={props.queued}
        />
      )}
      {!live && mine?.map((p, i) => <PosedPiece key={i} pose={p} />)}
      {ghosts.map((t, gi) =>
        t.poses.map((p, i) => (
          <PosedPiece
            key={`${gi}:${i}`}
            pose={p}
            z={-1.4 - gi * 0.05}
            opacity={gi === 0 ? 0.35 : 0.18}
            color={gi === 0 ? '#ffd23f' : '#ffffff'}
          />
        ))
      )}
    </Canvas>
  );
};
