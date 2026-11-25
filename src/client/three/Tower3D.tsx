import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  stockOf,
  type DayConfig,
  type FloorStatus,
  type SimPiece,
  type StockId,
} from '../../shared/sim';
import { dustAt, floorMatrices } from '../game/quake';
import { DURATION, startOf, type QuakeAnim } from '../game/quakeTiming';
import { BAY, STOREY_H, floorY, gridPos } from './layout';

// The player's tower: every piece drawn with one instanced mesh per look,
// plus the tap targets for the current tool on the current floor.

const COLUMN_W = 0.32;
const BEAM_H = 0.26;
const BEAM_W = 0.22;
const SLAB_H = 0.2;
const BRACE_W = 0.09;
const BRACE_LEN = Math.hypot(BAY, STOREY_H);
const BRACE_ANGLE = Math.atan2(STOREY_H, BAY);

/** Base color of each kind of piece (tinted per floor after a wobble check). */
const LOOK: Record<
  Exclude<StockId, 'damper'>,
  { color: string; metal: number }
> = {
  'column:timber': { color: '#b9814a', metal: 0 },
  'column:concrete': { color: '#a9a59d', metal: 0 },
  'column:steel': { color: '#4f7397', metal: 0.5 },
  beam: { color: '#3f6688', metal: 0.5 },
  slab: { color: '#cdc8bd', metal: 0 },
  brace: { color: '#e2572c', metal: 0.4 },
};
type LookId = keyof typeof LOOK;
const LOOKS = Object.keys(LOOK).filter((k): k is LookId => k in LOOK);

const TINT: Record<FloorStatus, THREE.Color> = {
  safe: new THREE.Color('#2fbf5b'),
  strained: new THREE.Color('#f2c230'),
  failed: new THREE.Color('#e5372b'),
  collapsed: new THREE.Color('#e5372b'),
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);

/** A piece's resting transforms (braces are two crossed bars). */
const restOf = (p: SimPiece, lot: DayConfig['lot']): THREE.Matrix4[] => {
  const gx = (i: number) => gridPos(i, lot.w);
  const gz = (i: number) => gridPos(i, lot.d);
  const base = floorY(p.floor);
  const m = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rot?: THREE.Euler
  ) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler()),
      new THREE.Vector3(sx, sy, sz)
    );
  switch (p.kind) {
    case 'column':
      return [
        m(gx(p.x), base + STOREY_H / 2, gz(p.z), COLUMN_W, STOREY_H, COLUMN_W),
      ];
    case 'beam': {
      const y = base + STOREY_H - SLAB_H - BEAM_H / 2;
      return p.dir === 'x'
        ? [m(gx(p.x) + BAY / 2, y, gz(p.z), BAY, BEAM_H, BEAM_W)]
        : [m(gx(p.x), y, gz(p.z) + BAY / 2, BEAM_W, BEAM_H, BAY)];
    }
    case 'slab':
      return [
        m(
          gx(p.x) + BAY / 2,
          base + STOREY_H - SLAB_H / 2,
          gz(p.z) + BAY / 2,
          BAY + 0.02,
          SLAB_H,
          BAY + 0.02
        ),
      ];
    case 'brace': {
      const y = base + STOREY_H / 2;
      return [1, -1].map((s) =>
        p.dir === 'x'
          ? m(
              gx(p.x) + BAY / 2,
              y,
              gz(p.z),
              BRACE_LEN,
              BRACE_W,
              BRACE_W,
              new THREE.Euler(0, 0, s * BRACE_ANGLE)
            )
          : m(
              gx(p.x),
              y,
              gz(p.z) + BAY / 2,
              BRACE_W,
              BRACE_W,
              BRACE_LEN,
              new THREE.Euler(-s * BRACE_ANGLE, 0, 0)
            )
      );
    }
    case 'damper':
      return [];
  }
};

/** Where a piece's tap target sits on its floor (world x, z). */
const spotOf = (p: SimPiece, lot: DayConfig['lot']): [number, number] => {
  if (p.kind === 'damper') return [0, 0];
  const x = gridPos(p.x, lot.w);
  const z = gridPos(p.z, lot.d);
  if (p.kind === 'column') return [x, z];
  if (p.kind === 'slab') return [x + BAY / 2, z + BAY / 2];
  return p.dir === 'x' ? [x + BAY / 2, z] : [x, z + BAY / 2];
};

type Props = {
  layout: readonly SimPiece[];
  day: DayConfig;
  /** The floor being edited: its grid and tap targets are shown. */
  floor: number;
  /** Tap targets on that floor (pieces to add, or to remove), or none while viewing. */
  targets: readonly SimPiece[];
  /** Colors the tap targets: green to add, red to remove. */
  erasing: boolean;
  onPick: (p: SimPiece) => void;
  /** Floor colors from the last wobble check, bottom first. */
  tint: readonly FloorStatus[] | null;
  /** The quake being played, if any. Read every frame. */
  animRef: RefObject<QuakeAnim | null>;
};

export const Tower3D = (p: Props) => {
  const { layout, day } = p;
  const lot = day.lot;
  const floors = useMemo(
    () => layout.reduce((n, q) => Math.max(n, q.floor + 1), 0),
    [layout]
  );
  // Instances per look: resting transform and floor.
  const groups = useMemo(() => {
    const out = new Map<LookId, { rest: THREE.Matrix4[]; floor: number[] }>();
    for (const id of LOOKS) out.set(id, { rest: [], floor: [] });
    for (const q of layout) {
      const id = stockOf(q);
      if (id === 'damper') continue;
      const g = out.get(id);
      if (!g) continue;
      for (const r of restOf(q, lot)) {
        g.rest.push(r);
        g.floor.push(q.floor);
      }
    }
    return out;
  }, [layout, lot]);
  const damper = layout.find((q) => q.kind === 'damper');

  // One transform per floor, rewritten every frame while a quake plays.
  const floorRef = useRef<THREE.Matrix4[]>([]);
  const meshes = useRef(new Map<LookId, THREE.InstancedMesh>());
  const damperRef = useRef<THREE.Group>(null);
  const dust = useRef<THREE.Points>(null);
  const tmp = useMemo(() => new THREE.Matrix4(), []);
  const color = useMemo(() => new THREE.Color(), []);

  const write = () => {
    for (const [id, g] of groups) {
      const mesh = meshes.current.get(id);
      if (!mesh) continue;
      g.rest.forEach((r, i) => {
        const f = floorRef.current[g.floor[i] ?? 0];
        mesh.setMatrixAt(i, f ? tmp.multiplyMatrices(f, r) : r);
      });
      mesh.count = g.rest.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    const d = damperRef.current;
    if (d && damper) {
      const f = floorRef.current[damper.floor];
      d.matrixAutoUpdate = false;
      d.matrix.copy(f ?? tmp.identity());
      d.matrixWorldNeedsUpdate = true;
    }
  };

  // Colors: the look's own, or the floor's wobble verdict.
  useLayoutEffect(() => {
    for (const [id, g] of groups) {
      const mesh = meshes.current.get(id);
      if (!mesh) continue;
      const base = new THREE.Color(LOOK[id].color);
      g.floor.forEach((f, i) => {
        const s = p.tint?.[f];
        color.copy(base);
        if (s) color.lerp(TINT[s], 0.7);
        mesh.setColorAt(i, color);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [groups, p.tint, color]);

  useLayoutEffect(() => {
    // One transform per floor, rewritten every frame while a quake plays.
    const fm = floorRef.current;
    while (fm.length < Math.max(floors, 1)) fm.push(new THREE.Matrix4());
    for (const m of fm) m.identity();
    write();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, floors]);

  const was = useRef(false);
  useFrame(({ clock }) => {
    const a = p.animRef.current;
    if (!a) {
      if (was.current) {
        for (const m of floorRef.current) m.identity();
        write();
        was.current = false;
        if (dust.current) dust.current.visible = false;
      }
      return;
    }
    const t = Math.min(
      clock.elapsedTime - startOf(a, clock.elapsedTime),
      DURATION[a.mode] + 0.5
    );
    floorMatrices(a, t, floorRef.current);
    write();
    was.current = true;
    const d = dust.current;
    if (d) {
      const k = dustAt(a, t);
      d.visible = k >= 0;
      if (k >= 0 && a.result.failureFloor !== null) {
        d.position.y = floorY(a.result.failureFloor);
        d.scale.setScalar(1 + k * 2.2);
        if (d.material instanceof THREE.PointsMaterial)
          d.material.opacity = 0.75 * (1 - k);
      }
    }
  });

  const capacity = (n: number) =>
    Math.max(16, 2 ** Math.ceil(Math.log2(n + 1)));

  return (
    <group>
      {LOOKS.map((id) => {
        const g = groups.get(id);
        const n = g?.rest.length ?? 0;
        const look = LOOK[id];
        return (
          <instancedMesh
            key={`${id}:${capacity(n)}`}
            ref={(m: THREE.InstancedMesh | null) => {
              if (m) meshes.current.set(id, m);
              else meshes.current.delete(id);
            }}
            args={[unitBox, undefined, capacity(n)]}
            frustumCulled={false}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color="#ffffff"
              roughness={look.metal ? 0.45 : 0.85}
              metalness={look.metal}
            />
          </instancedMesh>
        );
      })}
      {damper && (
        <group ref={damperRef}>
          <mesh
            position={[0, floorY(damper.floor) + STOREY_H - 1.2, 0]}
            castShadow
          >
            <sphereGeometry args={[0.7, 24, 16]} />
            <meshStandardMaterial
              color="#f2b632"
              metalness={0.6}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, floorY(damper.floor) + STOREY_H - 0.6, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.8, 6]} />
            <meshStandardMaterial color="#333" />
          </mesh>
        </group>
      )}
      <Dust ref={dust} />
      {p.targets.length > 0 && (
        <Targets
          floor={p.floor}
          lot={lot}
          targets={p.targets}
          erasing={p.erasing}
          onPick={p.onPick}
        />
      )}
    </group>
  );
};

/** The editing floor: a faint grid, a tap plane and a marker on every target. */
const Targets = ({
  floor,
  lot,
  targets,
  erasing,
  onPick,
}: {
  floor: number;
  lot: DayConfig['lot'];
  targets: readonly SimPiece[];
  erasing: boolean;
  onPick: (p: SimPiece) => void;
}) => {
  const y = floorY(floor) + 0.04;
  const spots = useMemo(
    () => targets.map((t) => ({ t, at: spotOf(t, lot) })),
    [targets, lot]
  );
  const ring = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ring.current;
    if (!m) return;
    const tmp = new THREE.Matrix4();
    spots.forEach((s, i) => {
      const scale =
        s.t.kind === 'slab' || s.t.kind === 'damper'
          ? 1.5
          : s.t.kind === 'column'
            ? 0.75
            : 0.9;
      m.setMatrixAt(
        i,
        tmp.compose(
          new THREE.Vector3(s.at[0], y + 0.02, s.at[1]),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(-Math.PI / 2, 0, 0)
          ),
          new THREE.Vector3(scale, scale, scale)
        )
      );
    });
    m.count = spots.length;
    m.instanceMatrix.needsUpdate = true;
  }, [spots, y]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current)
      mat.current.opacity = 0.55 + Math.sin(clock.elapsedTime * 4) * 0.2;
  });

  const tap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return; // a drag to orbit, not a tap
    e.stopPropagation();
    let best: SimPiece | null = null;
    let bestD = BAY * 0.7;
    for (const s of spots) {
      const d = Math.hypot(s.at[0] - e.point.x, s.at[1] - e.point.z);
      if (d < bestD) {
        bestD = d;
        best = s.t;
      }
    }
    if (best) onPick(best);
  };

  const w = lot.w * BAY;
  const d = lot.d * BAY;
  return (
    <group>
      <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={tap}>
        <planeGeometry args={[w + BAY * 1.4, d + BAY * 1.4]} />
        <meshBasicMaterial
          color="#38b6ff"
          transparent
          opacity={0.08}
          depthWrite={false}
        />
      </mesh>
      <gridHelper
        args={[Math.max(w, d), Math.max(lot.w, lot.d), '#38b6ff', '#38b6ff']}
        position={[0, y, 0]}
        scale={[w / Math.max(w, d), 1, d / Math.max(w, d)]}
      />
      <instancedMesh
        key={Math.max(16, spots.length)}
        ref={ring}
        args={[undefined, undefined, Math.max(16, spots.length)]}
        frustumCulled={false}
        renderOrder={3}
      >
        <ringGeometry args={[0.22, 0.36, 24]} />
        <meshBasicMaterial
          ref={mat}
          color={erasing ? '#ff4b3a' : '#20e070'}
          transparent
          depthTest={false}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
};

/** A puff of dust where the tower gave way. */
const Dust = ({ ref }: { ref: RefObject<THREE.Points | null> }) => {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 260;
    const pos = new Float32Array(n * 3);
    // Deterministic scatter: a squat ring of dust around the lot.
    for (let i = 0; i < n; i++) {
      const a = i * 2.399963;
      const r = 2 + ((i * 7919) % 100) / 18;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = ((i * 104729) % 100) / 25;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  return (
    <points ref={ref} geometry={geo} visible={false}>
      <pointsMaterial
        color="#cbbfa8"
        size={1.4}
        transparent
        opacity={0.7}
        depthWrite={false}
      />
    </points>
  );
};
