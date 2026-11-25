import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Color,
  type Group,
  type Mesh,
  type MeshStandardMaterial,
  type OrthographicCamera,
} from 'three';
import {
  DIRS,
  SIZE,
  cellAt,
  cellX,
  cellY,
  stepDir,
  type Board,
  type Dir,
  type Piece,
} from '../../shared/onespark/sim';
import { sfx } from '../lib/sfx';
import type { Playback } from './playback';

/** Chain clock in ms, owned by the scene and advanced every frame. */
type Clock = { current: number };

const since = (
  play: Playback | null,
  ms: number,
  cell: number
): number | null => {
  const e = play?.byCell.get(cell);
  if (!play || !e) return null;
  const s = (ms - e.t * play.tickMs) / 1000;
  return s >= 0 ? s : null;
};

// ---------------------------------------------------------------------------

const YAW: Record<Dir, number> = {
  0: Math.PI / 2,
  1: 0,
  2: -Math.PI / 2,
  3: Math.PI,
};
const wx = (cell: number) => cellX(cell) - (SIZE - 1) / 2;
const wz = (cell: number) => cellY(cell) - (SIZE - 1) / 2;

const COLORS = {
  tileA: '#f3e3c3',
  tileB: '#e6d1aa',
  slab: '#8a6a4a',
  domino: '#fdfbf6',
  dominoDots: '#2d2a32',
  barrel: '#e5483a',
  barrelBand: '#5a2320',
  ball: '#3d7dd8',
  fuse: '#b98b56',
  fuseBurnt: '#3a3431',
  crate: '#a66a33',
  glass: '#9fe3ff',
  select: '#ffd23f',
  heat: '#ff3d2e',
  mine: '#18c3ff',
};

type PieceProps = {
  cell: number;
  piece: Piece;
  play: Playback | null;
  clockRef: Clock;
  selected: boolean;
  onPick: (cell: number) => void;
  /** Cells around holding fuses, for the rope arms. */
  fuseArms: Dir[];
};

const ease = (t: number) => (t >= 1 ? 1 : t * t);

/** Pseudo-random but stable per cell. */
const jitter = (cell: number, k: number) => {
  const s = Math.sin(cell * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Flying bits after a barrel or glass goes off. */
const Burst = ({
  cell,
  play,
  clockRef,
  color,
  count,
  speed,
  size,
  opacity = 1,
}: {
  cell: number;
  play: Playback | null;
  clockRef: Clock;
  color: string;
  count: number;
  speed: number;
  size: number;
  opacity?: number;
}) => {
  const refs = useRef<(Mesh | null)[]>([]);
  const dirs = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + jitter(cell, i) * 0.8;
        return {
          vx: Math.cos(a) * speed * (0.6 + jitter(cell, i + 9) * 0.6),
          vz: Math.sin(a) * speed * (0.6 + jitter(cell, i + 19) * 0.6),
          vy: 2.5 + jitter(cell, i + 29) * 3,
          spin: 6 + jitter(cell, i) * 10,
        };
      }),
    [cell, count, speed]
  );
  useFrame(() => {
    const s = since(play, clockRef.current, cell);
    refs.current.forEach((m, i) => {
      if (!m) return;
      const d = dirs[i]!;
      if (s === null || s > 0.9) {
        m.visible = false;
        return;
      }
      m.visible = true;
      m.position.set(d.vx * s, 0.4 + d.vy * s - 9 * s * s, d.vz * s);
      if (m.position.y < 0.05) m.position.y = 0.05;
      m.rotation.set(d.spin * s, d.spin * s * 0.7, 0);
      const k = 1 - Math.max(0, (s - 0.6) / 0.3);
      m.scale.setScalar(k);
    });
  });
  return (
    <group>
      {dirs.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          visible={false}
          castShadow
        >
          <boxGeometry args={[size, size, size]} />
          <meshStandardMaterial
            color={color}
            transparent={opacity < 1}
            opacity={opacity}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
};

/** Expanding fireball. */
const Flash = ({
  cell,
  play,
  clockRef,
}: {
  cell: number;
  play: Playback | null;
  clockRef: Clock;
}) => {
  const ref = useRef<Mesh>(null);
  const mat = useRef<MeshStandardMaterial>(null);
  useFrame(() => {
    const s = since(play, clockRef.current, cell);
    if (!ref.current || !mat.current) return;
    if (s === null || s > 0.45) {
      ref.current.visible = false;
      return;
    }
    ref.current.visible = true;
    const k = s / 0.45;
    ref.current.scale.setScalar(0.3 + k * 1.7);
    mat.current.opacity = 1 - k;
  });
  return (
    <mesh ref={ref} position={[0, 0.4, 0]} visible={false}>
      <icosahedronGeometry args={[0.6, 1]} />
      <meshStandardMaterial
        ref={mat}
        color="#ffb347"
        emissive="#ff7b00"
        emissiveIntensity={2}
        transparent
        flatShading
      />
    </mesh>
  );
};

/** Small arrow on the floor showing which way a domino or ball goes. */
const FacingArrow = ({ hidden }: { hidden: boolean }) => (
  <mesh
    position={[0.38, 0.03, 0]}
    rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
    visible={!hidden}
  >
    <coneGeometry args={[0.13, 0.22, 3]} />
    <meshStandardMaterial color="#2d2a32" />
  </mesh>
);

const PieceView = ({
  cell,
  piece,
  play,
  clockRef,
  selected,
  onPick,
  fuseArms,
}: PieceProps) => {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const mat = useRef<MeshStandardMaterial>(null);

  // Rolling balls: where they end up.
  const event = play?.byCell.get(cell);
  const rollTo = event?.kind === 'ball' ? event.to : null;

  useFrame(({ clock }) => {
    const r = root.current;
    const b = body.current;
    if (!r || !b) return;
    const s = since(play, clockRef.current, cell);
    // Selection bob.
    r.position.y =
      selected && s === null
        ? 0.08 + Math.sin(clock.elapsedTime * 6) * 0.06
        : 0;
    if (mat.current) {
      mat.current.emissive.set(selected ? COLORS.select : '#000000');
      mat.current.emissiveIntensity = selected
        ? 0.5 + Math.sin(clock.elapsedTime * 6) * 0.25
        : 0;
    }

    switch (piece.kind) {
      case 'domino': {
        // Pivot on the front bottom edge and fall forward.
        const k = s === null ? 0 : ease(Math.min(1, s / 0.26));
        const bounce =
          s !== null && s > 0.26 && s < 0.4
            ? Math.sin(((s - 0.26) / 0.14) * Math.PI) * 0.12
            : 0;
        b.rotation.z = -(k * 1.45 - bounce);
        break;
      }
      case 'barrel': {
        const gone = s !== null && s > 0.07;
        b.visible = !gone;
        b.scale.setScalar(s !== null && !gone ? 1 + s * 4 : 1);
        break;
      }
      case 'glass':
        b.visible = s === null;
        break;
      case 'fuse': {
        if (!mat.current) break;
        if (s === null) mat.current.color.set(COLORS.fuse);
        else {
          mat.current.color.set(COLORS.fuseBurnt);
          mat.current.emissive.set('#ff6a00');
          mat.current.emissiveIntensity = Math.max(0, 2.5 - s * 8);
        }
        b.scale.y = s === null ? 1 : Math.max(0.35, 1 - s * 3);
        break;
      }
      case 'ball': {
        if (s === null || rollTo === null || event?.kind !== 'ball' || !play) {
          b.position.set(0, 0, 0);
          break;
        }
        const dur = Math.max(1, event.until - event.t) * (play.tickMs / 1000);
        const k = Math.min(1, s / dur);
        const dist =
          Math.abs(cellX(rollTo) - cellX(cell)) +
          Math.abs(cellY(rollTo) - cellY(cell));
        // Local +x is the facing direction (root is yawed).
        b.position.x = k * dist;
        b.rotation.z = (-k * dist) / 0.3;
        break;
      }
    }
  });

  const pick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onPick(cell);
  };
  const triggered = play?.byCell.has(cell) ?? false;
  const directional = piece.kind === 'domino' || piece.kind === 'ball';
  const yaw = directional ? YAW[piece.dir] : 0;

  return (
    <group position={[wx(cell), 0, wz(cell)]}>
      <group ref={root} rotation={[0, yaw, 0]} onPointerDown={pick}>
        {/* Generous invisible hit box so phones can tap small pieces. */}
        <mesh position={[0, 0.4, 0]} visible={false}>
          <boxGeometry args={[0.95, 0.9, 0.95]} />
        </mesh>
        {directional && <FacingArrow hidden={triggered} />}
        {piece.kind === 'domino' && (
          <group ref={body} position={[0.09, 0, 0]}>
            <mesh position={[-0.09, 0.45, 0]} castShadow>
              <boxGeometry args={[0.18, 0.9, 0.62]} />
              <meshStandardMaterial
                ref={mat}
                color={COLORS.domino}
                flatShading
              />
            </mesh>
            {[0.62, 0.28].map((y) => (
              <mesh
                key={y}
                position={[-0.181, y, 0]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.06, 0.06, 0.01, 8]} />
                <meshStandardMaterial color={COLORS.dominoDots} />
              </mesh>
            ))}
          </group>
        )}
        {piece.kind === 'barrel' && (
          <group ref={body}>
            <mesh position={[0, 0.32, 0]} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 0.64, 10]} />
              <meshStandardMaterial
                ref={mat}
                color={COLORS.barrel}
                flatShading
              />
            </mesh>
            {[0.14, 0.5].map((y) => (
              <mesh key={y} position={[0, y, 0]}>
                <cylinderGeometry args={[0.315, 0.315, 0.06, 10]} />
                <meshStandardMaterial color={COLORS.barrelBand} flatShading />
              </mesh>
            ))}
          </group>
        )}
        {piece.kind === 'ball' && (
          <group ref={body}>
            <mesh position={[0, 0.3, 0]} castShadow>
              <icosahedronGeometry args={[0.3, 1]} />
              <meshStandardMaterial ref={mat} color={COLORS.ball} flatShading />
            </mesh>
          </group>
        )}
        {piece.kind === 'fuse' && (
          <group ref={body}>
            <mesh position={[0, 0.09, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.18, 0.18, 7]} />
              <meshStandardMaterial ref={mat} color={COLORS.fuse} flatShading />
            </mesh>
            {fuseArms.map((d) => {
              const [dx, dz] = stepDir(d);
              return (
                <mesh
                  key={d}
                  position={[dx * 0.25, 0.07, dz * 0.25]}
                  rotation={[
                    dz !== 0 ? Math.PI / 2 : 0,
                    0,
                    dx !== 0 ? Math.PI / 2 : 0,
                  ]}
                >
                  <cylinderGeometry args={[0.07, 0.07, 0.5, 6]} />
                  <meshStandardMaterial
                    color={triggered ? COLORS.fuseBurnt : COLORS.fuse}
                    flatShading
                  />
                </mesh>
              );
            })}
          </group>
        )}
        {piece.kind === 'crate' && (
          <group ref={body} rotation={[0, (jitter(cell, 1) - 0.5) * 0.4, 0]}>
            <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.76, 0.76, 0.76]} />
              <meshStandardMaterial
                ref={mat}
                color={COLORS.crate}
                flatShading
              />
            </mesh>
            <mesh position={[0, 0.38, 0]}>
              <boxGeometry args={[0.8, 0.16, 0.8]} />
              <meshStandardMaterial color="#7a4a22" flatShading />
            </mesh>
          </group>
        )}
        {piece.kind === 'glass' && (
          <group ref={body}>
            <mesh position={[0, 0.36, 0]}>
              <boxGeometry args={[0.66, 0.72, 0.66]} />
              <meshStandardMaterial
                ref={mat}
                color={COLORS.glass}
                transparent
                opacity={0.5}
                roughness={0.1}
              />
            </mesh>
          </group>
        )}
      </group>
      {piece.kind === 'barrel' && (
        <>
          <Flash cell={cell} play={play} clockRef={clockRef} />
          <Burst
            cell={cell}
            play={play}
            clockRef={clockRef}
            color="#5a2320"
            count={7}
            speed={2.4}
            size={0.14}
          />
        </>
      )}
      {piece.kind === 'glass' && (
        <Burst
          cell={cell}
          play={play}
          clockRef={clockRef}
          color={COLORS.glass}
          count={8}
          speed={1.6}
          size={0.12}
          opacity={0.7}
        />
      )}
      {selected && !triggered && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.38, 0.5, 24]} />
          <meshBasicMaterial color={COLORS.select} />
        </mesh>
      )}
    </group>
  );
};

// ---------------------------------------------------------------------------

const Tiles = ({
  heat,
  mine,
}: {
  heat: number[] | null;
  mine: number | null;
}) => {
  const max = heat ? Math.max(1, ...heat) : 1;
  return (
    <group>
      <mesh position={[0, -0.26, 0]} receiveShadow>
        <boxGeometry args={[SIZE + 0.5, 0.5, SIZE + 0.5]} />
        <meshStandardMaterial color={COLORS.slab} flatShading />
      </mesh>
      {Array.from({ length: SIZE * SIZE }, (_, cell) => {
        const base = new Color(
          (cellX(cell) + cellY(cell)) % 2 ? COLORS.tileB : COLORS.tileA
        );
        const h = heat?.[cell] ?? 0;
        if (h > 0) base.lerp(new Color(COLORS.heat), 0.25 + 0.75 * (h / max));
        return (
          <group key={cell} position={[wx(cell), 0, wz(cell)]}>
            <mesh position={[0, -0.005, 0]} receiveShadow>
              <boxGeometry args={[0.98, 0.01, 0.98]} />
              <meshStandardMaterial color={base} />
            </mesh>
            {mine === cell && (
              <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.4, 0.49, 24]} />
                <meshBasicMaterial color={COLORS.mine} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
};

/** Fixed isometric camera that keeps the whole board in the free area. */
const IsoCamera = ({
  insetTop,
  insetBottom,
}: {
  insetTop: number;
  insetBottom: number;
}) => {
  const fitted = useRef('');
  useFrame(({ camera, size }) => {
    const key = `${size.width}x${size.height}:${insetTop}:${insetBottom}`;
    if (fitted.current === key || !('isOrthographicCamera' in camera)) return;
    fitted.current = key;
    const cam: OrthographicCamera = camera;
    const availH = Math.max(120, size.height - insetTop - insetBottom);
    cam.zoom = Math.min(size.width / 10.8, availH / 8.2);
    cam.lookAt(0, 0.3, 0);
    // Shift the view so the board centres in the gap between the HUD bars.
    cam.setViewOffset(
      size.width,
      size.height,
      0,
      (insetBottom - insetTop) / 2,
      size.width,
      size.height
    );
    cam.updateProjectionMatrix();
  });
  return null;
};

/** Advances the chain clock, fires sounds, shakes the camera. */
const Driver = ({
  play,
  clockRef,
  onProgress,
  onDone,
}: {
  play: Playback | null;
  clockRef: Clock;
  onProgress: (count: number) => void;
  onDone: () => void;
}) => {
  const next = useRef(0);
  const shake = useRef(0);
  const done = useRef(false);
  const { camera } = useThree();
  useLayoutEffect(() => {
    next.current = 0;
    done.current = false;
    clockRef.current = 0;
  }, [play, clockRef]);
  useFrame((st, dt) => {
    if (play && !done.current) {
      clockRef.current += Math.min(dt, 0.05) * 1000;
      let fired = false;
      while (next.current < play.events.length) {
        const e = play.events[next.current]!;
        if (e.t * play.tickMs > clockRef.current) break;
        const combo = Math.min(1, next.current / 25);
        if (next.current === 0) sfx.spark();
        if (e.kind === 'domino') sfx.topple(combo);
        if (e.kind === 'barrel') {
          sfx.explode(combo);
          shake.current = Math.min(0.5, shake.current + 0.22);
        }
        if (e.kind === 'fuse') sfx.burn();
        if (e.kind === 'glass') sfx.glass(combo);
        if (e.kind === 'ball') sfx.roll();
        next.current++;
        fired = true;
      }
      if (fired) onProgress(next.current);
      if (clockRef.current >= play.endMs) {
        done.current = true;
        onDone();
      }
    }
    shake.current *= Math.exp(-dt * 7);
    const s = shake.current;
    const t = st.clock.elapsedTime;
    camera.position.set(
      10 + Math.sin(t * 53) * s,
      10 + Math.sin(t * 61) * s * 0.6,
      10 + Math.cos(t * 47) * s
    );
  });
  return null;
};

export type SceneProps = {
  board: Board;
  play: Playback | null;
  selected: number | null;
  onPick: (cell: number) => void;
  onProgress: (count: number) => void;
  onDone: () => void;
  heat: number[] | null;
  mine: number | null;
  insetTop: number;
  insetBottom: number;
};

export const Scene = ({
  board,
  play,
  selected,
  onPick,
  onProgress,
  onDone,
  heat,
  mine,
  insetTop,
  insetBottom,
}: SceneProps) => {
  const clockRef = useRef(0);
  const fuseArms = useMemo(
    () =>
      board.map((p, cell) =>
        p?.kind !== 'fuse'
          ? []
          : DIRS.filter((d) => {
              const [dx, dy] = stepDir(d);
              const n = cellAt(cellX(cell) + dx, cellY(cell) + dy);
              return n !== null && board[n]?.kind === 'fuse';
            })
      ),
    [board]
  );
  return (
    <Canvas
      orthographic
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [10, 10, 10], zoom: 40, near: 0.1, far: 100 }}
      onPointerMissed={() => onPick(-1)}
      style={{ touchAction: 'none' }}
    >
      <color attach="background" args={['#2b2140']} />
      <hemisphereLight args={['#fff6e0', '#3b2a50', 1.1]} />
      <directionalLight
        position={[4, 9, 2]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
      />
      <IsoCamera insetTop={insetTop} insetBottom={insetBottom} />
      <Driver
        play={play}
        clockRef={clockRef}
        onProgress={onProgress}
        onDone={onDone}
      />
      <Tiles heat={heat} mine={mine} />
      {board.map((p, cell) =>
        p ? (
          <PieceView
            key={`${cell}:${p.kind}:${p.dir}`}
            cell={cell}
            piece={p}
            play={play}
            clockRef={clockRef}
            selected={selected === cell}
            onPick={onPick}
            fuseArms={fuseArms[cell] ?? []}
          />
        ) : null
      )}
    </Canvas>
  );
};
