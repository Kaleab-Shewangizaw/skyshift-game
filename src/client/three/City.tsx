import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  CITY_RADIUS,
  FACADE_COLORS,
  TILE,
  isLotTile,
  isPad,
  isRoadLine,
  tileAt,
  tileFromWorld,
  type Tile,
} from '../../shared/city';
import { makeRng } from '../../shared/rng';
import { PAD_TOP } from './layout';
import { QUALITY } from './quality';
import {
  dirtTexture,
  facadeTexture,
  nightWindowsTexture,
  padTexture,
  roadTexture,
} from './textures';

/** Buildings leave a sidewalk margin inside their tile. */
const BUILDING_FOOTPRINT = TILE - 2.6;
const CITY_EXTENT = (CITY_RADIUS + 0.5) * TILE;

const ROOF = new THREE.MeshStandardMaterial({
  color: '#8a8580',
  roughness: 0.9,
});

/** Box whose facade UVs repeat once per 4 m wide × 3.5 m tall window cell. */
const facadeBox = (w: number, h: number, d: number): THREE.BoxGeometry => {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  // Groups: +x, -x, +y, -y, +z, -z (4 vertices each).
  const scale = [
    [d / 4, h / 3.5],
    [d / 4, h / 3.5],
    [1, 1],
    [1, 1],
    [w / 4, h / 3.5],
    [w / 4, h / 3.5],
  ];
  for (let face = 0; face < 6; face++) {
    const [su = 1, sv = 1] = scale[face] ?? [];
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  }
  uv.needsUpdate = true;
  return g;
};

/** Facade materials are shared per color so the whole city costs few materials. */
const useFacadeMaterials = (night: boolean) => {
  const facade = useMemo(() => facadeTexture(), []);
  const lit = useMemo(() => {
    const t = nightWindowsTexture(2026);
    t.repeat.set(1 / 8, 1 / 8);
    return t;
  }, []);
  return useMemo(() => {
    // Built up front for the city's fixed palette; nothing is created during render.
    const make = (color: string): THREE.Material[] => {
      const side = new THREE.MeshStandardMaterial({
        map: facade,
        color,
        roughness: 0.85,
      });
      if (night) {
        side.emissiveMap = lit;
        side.emissive = new THREE.Color('#ffffff');
        side.emissiveIntensity = 1.1;
      }
      return [side, side, ROOF, ROOF, side, side];
    };
    const byColor = new Map(FACADE_COLORS.map((c) => [c, make(c)]));
    const fallback = make('#dddddd');
    return (color: string) => byColor.get(color) ?? fallback;
  }, [facade, lit, night]);
};

const BuildingMesh = ({
  t,
  materials,
  detail,
}: {
  t: Tile;
  materials: THREE.Material[];
  detail: boolean;
}) => {
  const geometry = useMemo(
    () => facadeBox(BUILDING_FOOTPRINT, t.height, BUILDING_FOOTPRINT),
    [t.height]
  );
  return (
    <group>
      <mesh
        geometry={geometry}
        material={materials}
        position={[0, t.height / 2, 0]}
        castShadow={detail}
        receiveShadow
      />
      {/* roof slab with a low parapet all round */}
      <mesh position={[0, t.height + 0.12, 0]} material={ROOF} receiveShadow>
        <boxGeometry args={[BUILDING_FOOTPRINT, 0.24, BUILDING_FOOTPRINT]} />
      </mesh>
      {PARAPETS.map((q) => (
        <mesh
          key={q.key}
          // Sits on top of the roof slab (no overlap, so no flickering edge).
          position={[q.x, t.height + 0.24 + 0.3, q.z]}
          material={PARAPET}
          castShadow={detail}
        >
          <boxGeometry args={q.size} />
        </mesh>
      ))}
      {/* ground-floor shop band in a darker tone */}
      <mesh position={[0, 1.6, 0]} material={SHOPFRONT}>
        <boxGeometry
          args={[BUILDING_FOOTPRINT + 0.06, 3.2, BUILDING_FOOTPRINT + 0.06]}
        />
      </mesh>
      {detail && <RoofKit seed={t.seed} top={t.height} />}
    </group>
  );
};

const PARAPET = new THREE.MeshStandardMaterial({
  color: '#9b968f',
  roughness: 0.85,
});
const SHOPFRONT = new THREE.MeshStandardMaterial({
  color: '#3a4350',
  metalness: 0.3,
  roughness: 0.35,
});
const P = BUILDING_FOOTPRINT / 2 - 0.12;
const PARAPETS: {
  key: string;
  x: number;
  z: number;
  size: [number, number, number];
}[] = [
  { key: 'n', x: 0, z: -P, size: [BUILDING_FOOTPRINT, 0.6, 0.24] },
  { key: 's', x: 0, z: P, size: [BUILDING_FOOTPRINT, 0.6, 0.24] },
  { key: 'w', x: -P, z: 0, size: [0.24, 0.6, BUILDING_FOOTPRINT - 0.48] },
  { key: 'e', x: P, z: 0, size: [0.24, 0.6, BUILDING_FOOTPRINT - 0.48] },
];
const STEEL_GREY = new THREE.MeshStandardMaterial({
  color: '#b8bcc2',
  metalness: 0.6,
  roughness: 0.35,
});
const TANK_WOOD = new THREE.MeshStandardMaterial({
  color: '#8a5a3c',
  roughness: 0.8,
});

/** Rooftop clutter: an AC unit or two, and sometimes a water tank on legs. */
const RoofKit = ({ seed, top }: { seed: number; top: number }) => {
  const rng = makeRng(seed ^ 0xa11);
  const units = 1 + Math.floor(rng() * 2);
  const tank = rng() < 0.45;
  const spots: [number, number][] = [
    [-2, -2],
    [2, 1.5],
    [-1.5, 2.2],
  ];
  return (
    <group position={[0, top + 0.24, 0]}>
      {spots.slice(0, units).map(([x, z]) => (
        <group key={`${x},${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.45, 0]} material={STEEL_GREY} castShadow>
            <boxGeometry args={[1.6, 0.9, 1.1]} />
          </mesh>
          <mesh position={[0, 0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.38, 16]} />
            <meshStandardMaterial color="#5b6068" />
          </mesh>
        </group>
      ))}
      {tank && (
        <group position={[2.2, 0, -2.2]}>
          {[-0.5, 0.5].map((x) =>
            [-0.5, 0.5].map((z) => (
              <mesh
                key={`${x}${z}`}
                position={[x, 0.6, z]}
                material={STEEL_GREY}
              >
                <boxGeometry args={[0.08, 1.2, 0.08]} />
              </mesh>
            ))
          )}
          <mesh position={[0, 1.85, 0]} material={TANK_WOOD} castShadow>
            <cylinderGeometry args={[0.85, 0.85, 1.4, 16]} />
          </mesh>
          <mesh position={[0, 2.75, 0]} material={TANK_WOOD} castShadow>
            <coneGeometry args={[0.92, 0.45, 16]} />
          </mesh>
        </group>
      )}
    </group>
  );
};

/** Road materials: dashed (center line along U) and plain for intersections. */
const useRoadMaterials = () =>
  useMemo(() => {
    const t = roadTexture();
    t.repeat.set(TILE / 8, 1);
    t.needsUpdate = true;
    return {
      dashed: new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }),
      plain: new THREE.MeshStandardMaterial({
        color: '#4a4d55',
        roughness: 0.95,
      }),
    };
  }, []);

const ZEBRA = new THREE.MeshStandardMaterial({
  color: '#f4f1ea',
  roughness: 1,
});

const RoadTile = ({
  t,
  mats,
}: {
  t: Tile;
  mats: ReturnType<typeof useRoadMaterials>;
}) => {
  const cross = isRoadLine(t.x) && isRoadLine(t.z);
  // A road on an x-line runs north-south (along z).
  const alongZ = isRoadLine(t.x) && !cross;
  return (
    <group>
      <mesh
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, alongZ ? Math.PI / 2 : 0]}
        material={cross ? mats.plain : mats.dashed}
        receiveShadow
      >
        <planeGeometry args={[TILE, TILE]} />
      </mesh>
      {cross &&
        [-1, 1].map((s) =>
          Array.from({ length: 5 }, (_, k) => (
            <mesh
              key={`${s},${k}`}
              position={[s * 4.6, 0.03, -4 + k * 2]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={ZEBRA}
            >
              <planeGeometry args={[2.2, 0.9]} />
            </mesh>
          ))
        )}
    </group>
  );
};

const ParkTile = () => (
  <group>
    <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[TILE - 1.6, TILE - 1.6]} />
      <meshStandardMaterial color="#7fb069" roughness={1} />
    </mesh>
    <mesh position={[0, 0.45, 2.5]} castShadow>
      <boxGeometry args={[2.4, 0.15, 0.7]} />
      <meshStandardMaterial color="#a0673a" />
    </mesh>
  </group>
);

/** Instanced trees and lamps along every street that still exists. */
const StreetFurniture = ({ night }: { night: boolean }) => {
  const spots = useMemo(() => {
    const trees: [number, number][] = [];
    const lamps: [number, number][] = [];
    const rng = makeRng(42);
    for (let x = -CITY_RADIUS; x <= CITY_RADIUS; x++) {
      for (let z = -CITY_RADIUS; z <= CITY_RADIUS; z++) {
        const t = tileAt(x, z);
        if (t.kind === 'road' || t.kind === 'lot') continue;
        const cx = x * TILE;
        const cz = z * TILE;
        const edge = TILE / 2 - 0.9;
        if (t.kind === 'park')
          trees.push([cx - 3, cz - 2], [cx + 3.2, cz - 1], [cx - 1, cz + 3.5]);
        const faces: [number, number, number, number][] = [
          [1, 0, edge, 0],
          [-1, 0, -edge, 0],
          [0, 1, 0, edge],
          [0, -1, 0, -edge],
        ];
        for (const [dx, dz, ox, oz] of faces) {
          if (tileAt(x + dx, z + dz).kind !== 'road') continue;
          // Along the edge: maybe a lamp in the middle, trees toward the corners.
          const px = cx + ox;
          const pz = cz + oz;
          const sx = dz !== 0 ? 1 : 0;
          const sz = dx !== 0 ? 1 : 0;
          if (rng() < 0.5) lamps.push([px, pz]);
          trees.push(
            [px + sx * 3.6, pz + sz * 3.6],
            [px - sx * 3.6, pz - sz * 3.6]
          );
        }
      }
    }
    return { trees, lamps };
  }, []);

  const trunk = useRef<THREE.InstancedMesh>(null);
  const crown = useRef<THREE.InstancedMesh>(null);
  const pole = useRef<THREE.InstancedMesh>(null);
  const bulb = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const rng = makeRng(7);
    spots.trees.forEach(([x, z], i) => {
      const s = 0.7 + rng() * 0.45;
      trunk.current?.setMatrixAt(
        i,
        m.compose(
          new THREE.Vector3(x, 1.2 * s, z),
          new THREE.Quaternion(),
          new THREE.Vector3(s, s, s)
        )
      );
      crown.current?.setMatrixAt(
        i,
        m.compose(
          new THREE.Vector3(x, 3.6 * s, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * 3, 0)),
          new THREE.Vector3(s, s, s)
        )
      );
    });
    spots.lamps.forEach(([x, z], i) => {
      pole.current?.setMatrixAt(i, m.makeTranslation(x, 2.5, z));
      bulb.current?.setMatrixAt(i, m.makeTranslation(x, 5.1, z));
    });
    for (const r of [trunk, crown, pole, bulb])
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [spots]);

  // Instance counts are fixed at creation, so the keys remount them when counts change.
  return (
    <group>
      <instancedMesh
        key={`t${spots.trees.length}`}
        ref={trunk}
        args={[undefined, undefined, spots.trees.length]}
        castShadow
      >
        <cylinderGeometry args={[0.25, 0.35, 2.4, 6]} />
        <meshStandardMaterial color="#7a5232" />
      </instancedMesh>
      <instancedMesh
        key={`c${spots.trees.length}`}
        ref={crown}
        args={[undefined, undefined, spots.trees.length]}
        castShadow
      >
        <icosahedronGeometry args={[2, 0]} />
        <meshStandardMaterial color="#5fae5a" flatShading />
      </instancedMesh>
      <instancedMesh
        key={`p${spots.lamps.length}`}
        ref={pole}
        args={[undefined, undefined, spots.lamps.length]}
        castShadow
      >
        <cylinderGeometry args={[0.12, 0.16, 5, 6]} />
        <meshStandardMaterial color="#4a4f57" />
      </instancedMesh>
      <instancedMesh
        key={`b${spots.lamps.length}`}
        ref={bulb}
        args={[undefined, undefined, spots.lamps.length]}
      >
        <sphereGeometry args={[0.35, 8, 6]} />
        <meshStandardMaterial
          color="#fff6d0"
          emissive="#ffd27a"
          emissiveIntensity={night ? 2.5 : 0.2}
        />
      </instancedMesh>
    </group>
  );
};

const CAR_COLORS = [
  '#e8574b',
  '#4fa8ff',
  '#ffc93c',
  '#ffffff',
  '#4cd964',
  '#3b3f4a',
  '#ff8a3d',
  '#b18cff',
];

/** Cars looping the ring road around the starting block. */
const Traffic = ({ night }: { night: boolean }) => {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const half = 2 * TILE;
  const cars = useMemo(
    () =>
      CAR_COLORS.slice(0, QUALITY.cars).map((color, i) => ({
        color,
        offset: (i / CAR_COLORS.length) * half * 8,
        speed: 7 + (i % 3) * 1.5,
        lane: i % 2,
      })),
    [half]
  );

  useFrame(({ clock }) => {
    cars.forEach((car, i) => {
      const g = refs.current[i];
      if (!g) return;
      // Inner lane runs clockwise, outer lane counter-clockwise.
      const dir = car.lane === 0 ? 1 : -1;
      const r = half + (car.lane === 0 ? -2.6 : 2.6);
      const side = r * 2;
      const loop = side * 4;
      const t =
        (((car.offset + dir * clock.elapsedTime * car.speed) % loop) + loop) %
        loop;
      const seg = Math.floor(t / side);
      const u = t - seg * side;
      const legs: [number, number, number][] = [
        [-r + u, -r, 0],
        [r, -r + u, -Math.PI / 2],
        [r - u, r, Math.PI],
        [-r, r - u, Math.PI / 2],
      ];
      const [x, z, heading] = legs[seg] ?? legs[0] ?? [0, 0, 0];
      g.position.set(x, 0, z);
      g.rotation.y = heading + (dir < 0 ? Math.PI : 0);
      const at = tileFromWorld(x, z);
      g.visible = tileAt(at.x, at.z).kind === 'road';
    });
  });

  return (
    <group>
      {cars.map((car, i) => (
        <group
          key={car.color}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <Car color={car.color} style={i % 3} night={night} />
        </group>
      ))}
    </group>
  );
};

// ---------- Cars ----------

type CarStyle = {
  len: number;
  h: number;
  cabin: number;
  cabinH: number;
  back: number;
};
/** Hatchback, sedan, van. */
const CAR_STYLES: CarStyle[] = [
  { len: 3.8, h: 0.7, cabin: 2.0, cabinH: 0.72, back: -0.35 },
  { len: 4.4, h: 0.62, cabin: 2.1, cabinH: 0.66, back: -0.15 },
  { len: 4.6, h: 1.0, cabin: 3.3, cabinH: 0.85, back: -0.45 },
];

const carGeometries = CAR_STYLES.map((st) => ({
  body: new RoundedBoxGeometry(st.len, st.h, 1.9, 3, 0.22),
  cabin: new RoundedBoxGeometry(st.cabin, st.cabinH, 1.72, 3, 0.2),
  bumper: new RoundedBoxGeometry(0.22, 0.28, 1.95, 2, 0.08),
}));
const WHEEL = new THREE.CylinderGeometry(0.4, 0.4, 0.28, 18);
const RIM = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12);
const LAMP = new THREE.BoxGeometry(0.06, 0.16, 0.38);
const MIRROR = new THREE.BoxGeometry(0.16, 0.12, 0.08);
const GLASS = new THREE.MeshStandardMaterial({
  color: '#1d2a38',
  metalness: 0.6,
  roughness: 0.08,
});
const TIRE = new THREE.MeshStandardMaterial({
  color: '#1b1b1d',
  roughness: 0.9,
});
const CHROME = new THREE.MeshStandardMaterial({
  color: '#d8dde3',
  metalness: 0.9,
  roughness: 0.25,
});
const TRIM = new THREE.MeshStandardMaterial({
  color: '#2a2c31',
  roughness: 0.6,
});

/** A little rounded car: painted body, dark glass cabin, wheels with rims, lights. */
const Car = ({
  color,
  style,
  night,
}: {
  color: string;
  style: number;
  night: boolean;
}) => {
  const st = CAR_STYLES[style] ?? CAR_STYLES[0];
  const g = carGeometries[style] ?? carGeometries[0];
  const paint = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        metalness: 0.35,
        roughness: 0.32,
      }),
    [color]
  );
  if (!st || !g) return null;
  const bodyY = 0.42 + st.h / 2;
  const roofY = 0.42 + st.h + st.cabinH / 2 - 0.08;
  const front = st.len / 2;
  return (
    <group>
      <mesh
        geometry={g.body}
        material={paint}
        position={[0, bodyY, 0]}
        castShadow
      />
      <mesh
        geometry={g.cabin}
        material={GLASS}
        position={[st.back, roofY, 0]}
        castShadow
      />
      {/* roof panel in body color over the glass */}
      <mesh
        position={[st.back, roofY + st.cabinH / 2 - 0.04, 0]}
        material={paint}
      >
        <boxGeometry args={[st.cabin - 0.3, 0.08, 1.6]} />
      </mesh>
      {[front, -front].map((x) => (
        <mesh
          key={x}
          geometry={g.bumper}
          material={TRIM}
          position={[x, 0.55, 0]}
        />
      ))}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <group
            key={`${sx}${sz}`}
            position={[sx * (front - 0.8), 0.4, sz * 0.88]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <mesh geometry={WHEEL} material={TIRE} castShadow />
            <mesh geometry={RIM} material={CHROME} />
          </group>
        ))
      )}
      {[-0.6, 0.6].map((z) => (
        <mesh
          key={`h${z}`}
          geometry={LAMP}
          position={[front + 0.01, bodyY + 0.05, z]}
        >
          <meshStandardMaterial
            color="#fff8d0"
            emissive="#fff3b0"
            emissiveIntensity={night ? 3 : 0.4}
          />
        </mesh>
      ))}
      {[-0.65, 0.65].map((z) => (
        <mesh
          key={`t${z}`}
          geometry={LAMP}
          position={[-front - 0.01, bodyY + 0.05, z]}
        >
          <meshStandardMaterial
            color="#c21d1d"
            emissive="#ff2a2a"
            emissiveIntensity={night ? 2 : 0.35}
          />
        </mesh>
      ))}
      {[-1, 1].map((sz) => (
        <mesh
          key={`m${sz}`}
          geometry={MIRROR}
          material={paint}
          position={[
            st.back + st.cabin / 2 - 0.05,
            bodyY + st.h / 2 + 0.05,
            sz * 1.0,
          ]}
        />
      ))}
    </group>
  );
};

const Clouds = ({ wind }: { wind: number }) => {
  const group = useRef<THREE.Group>(null);
  const clouds = useMemo(() => {
    const rng = makeRng(99);
    return Array.from({ length: QUALITY.clouds }, () => ({
      x: (rng() - 0.5) * 300,
      y: 80 + rng() * 30,
      z: (rng() - 0.5) * 300,
      s: 4 + rng() * 5,
      puffs: Array.from({ length: 4 }, () => ({
        px: (rng() - 0.5) * 3,
        py: (rng() - 0.5) * 0.8,
        pz: (rng() - 0.5) * 2,
        r: 0.8 + rng() * 0.6,
      })),
    }));
  }, []);
  useFrame(({ camera }, dt) => {
    const g = group.current;
    if (!g) return;
    for (const c of g.children) {
      c.position.x += dt * (2 + wind * 4);
      if (c.position.x > 160) c.position.x = -160;
      // A pulled-back camera can end up inside a cloud: hide the ones too close.
      c.visible = c.position.distanceTo(camera.position) > 70;
    }
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <group key={i} position={[c.x, c.y, c.z]} scale={c.s}>
          {c.puffs.map(({ px, py, pz, r }, k) => (
            <mesh key={k} position={[px, py, pz]}>
              <sphereGeometry args={[r, 10, 8]} />
              <meshStandardMaterial
                color="#ffffff"
                roughness={1}
                emissive="#ffffff"
                emissiveIntensity={0.25}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

const FENCE = new THREE.MeshStandardMaterial({
  color: '#ff9f43',
  roughness: 0.7,
  transparent: true,
  opacity: 0.85,
});

/** Dirt on the site, pads where it's buildable, and a fence around it all. */
const Site = ({ pads }: { pads: readonly string[] }) => {
  const dirt = useMemo(() => {
    const t = dirtTexture();
    t.repeat.set(1.5, 1.5);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
  }, []);
  const { tiles, slabs, fences } = useMemo(() => {
    const tiles: [number, number][] = [];
    const slabs: [number, number][] = [];
    const fences: { x: number; z: number; alongX: boolean }[] = [];
    const h = TILE / 2;
    for (let x = -CITY_RADIUS; x <= CITY_RADIUS; x++) {
      for (let z = -CITY_RADIUS; z <= CITY_RADIUS; z++) {
        if (!isLotTile(x, z)) continue;
        if (isPad(pads, x, z)) slabs.push([x, z]);
        else tiles.push([x, z]);
        if (!isLotTile(x, z - 1))
          fences.push({ x: x * TILE, z: z * TILE - h, alongX: true });
        if (!isLotTile(x, z + 1))
          fences.push({ x: x * TILE, z: z * TILE + h, alongX: true });
        if (!isLotTile(x - 1, z))
          fences.push({ x: x * TILE - h, z: z * TILE, alongX: false });
        if (!isLotTile(x + 1, z))
          fences.push({ x: x * TILE + h, z: z * TILE, alongX: false });
      }
    }
    return { tiles, slabs, fences };
  }, [pads]);
  return (
    <group>
      {tiles.map(([x, z]) => (
        <mesh
          key={`${x},${z}`}
          position={[x * TILE, 0.04, z * TILE]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={dirt}
          receiveShadow
        >
          <planeGeometry args={[TILE, TILE]} />
        </mesh>
      ))}
      {slabs.map(([x, z]) => (
        <Pad key={`${x},${z}`} x={x} z={z} />
      ))}
      {fences.map((f) => (
        <mesh
          key={`${f.x},${f.z},${f.alongX}`}
          position={[f.x, 1, f.z]}
          material={FENCE}
          castShadow
        >
          <boxGeometry args={f.alongX ? [TILE, 2, 0.2] : [0.2, 2, TILE]} />
        </mesh>
      ))}
    </group>
  );
};

/** Site cabin and material stacks inside the starting block (cleared away once their spot gets a pad). */
const SiteProps = ({ pads }: { pads: readonly string[] }) => (
  <group>
    <group
      position={[-12, 0, 12]}
      rotation={[0, 0.3, 0]}
      visible={!isPad(pads, -1, 1)}
    >
      <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
        <boxGeometry args={[6, 2.8, 2.6]} />
        <meshStandardMaterial color="#3d7ea6" />
      </mesh>
      <mesh position={[0.8, 1.7, 1.31]}>
        <boxGeometry args={[1.6, 0.9, 0.05]} />
        <meshStandardMaterial
          color="#d6f0ff"
          emissive="#bfe3ff"
          emissiveIntensity={0.3}
        />
      </mesh>
    </group>
    <group position={[12, 0, 12]} visible={!isPad(pads, 1, 1)}>
      {[0, 1, 2].map((r) =>
        [0, 1].map((c) => (
          <mesh
            key={`b${r}${c}`}
            position={[c * 1.3 - 0.65, 0.35 + r * 0.6, 0]}
            castShadow
          >
            <boxGeometry args={[1.2, 0.55, 1.2]} />
            <meshStandardMaterial color="#c8644a" />
          </mesh>
        ))
      )}
      {[0, 1, 2, 3].map((r) => (
        <mesh key={`s${r}`} position={[0, 0.2 + r * 0.32, -3]} castShadow>
          <boxGeometry args={[6, 0.3, 0.45]} />
          <meshStandardMaterial
            color="#8fa3b3"
            metalness={0.5}
            roughness={0.45}
          />
        </mesh>
      ))}
      <mesh position={[-3, 0.5, -1.4]} castShadow>
        <boxGeometry args={[1.4, 1, 1.4]} />
        <meshStandardMaterial color="#b5ab9c" />
      </mesh>
    </group>
  </group>
);

/** Pads fill their tile, so neighboring pads join into one level floor. */
const PAD_SIZE = TILE;
const PAD_HEIGHT = PAD_TOP;
const padGeometry = new THREE.BoxGeometry(PAD_SIZE, PAD_HEIGHT, PAD_SIZE);
let padMaterial: THREE.MeshStandardMaterial | null = null;
/** Shared concrete material, created on first use (canvas textures need the DOM). */
const getPadMaterial = (): THREE.MeshStandardMaterial => {
  padMaterial ??= new THREE.MeshStandardMaterial({
    map: padTexture(),
    roughness: 0.85,
  });
  return padMaterial;
};

/** A finished foundation pad: buildable ground. */
const Pad = ({ x, z }: { x: number; z: number }) => (
  <group position={[x * TILE, 0, z * TILE]}>
    <mesh
      position={[0, PAD_HEIGHT / 2, 0]}
      geometry={padGeometry}
      material={getPadMaterial()}
      receiveShadow
    />
  </group>
);

type CityProps = {
  night: boolean;
  wind: number;
  ground: string;
  pads: readonly string[];
};

export const City = ({ night, wind, ground, pads }: CityProps) => {
  const facadeFor = useFacadeMaterials(night);
  const roads = useRoadMaterials();
  const tiles = useMemo(() => {
    const out: Tile[] = [];
    for (let x = -CITY_RADIUS; x <= CITY_RADIUS; x++) {
      for (let z = -CITY_RADIUS; z <= CITY_RADIUS; z++) {
        const t = tileAt(x, z);
        if (t.kind !== 'lot') out.push(t);
      }
    }
    return out;
  }, []);

  return (
    <group>
      {/* sidewalks under the whole city, and the far ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[CITY_EXTENT * 2, CITY_EXTENT * 2]} />
        <meshStandardMaterial color="#d6cfc2" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[2000, 2000]} />
        <meshStandardMaterial color={ground} roughness={1} />
      </mesh>
      {tiles.map((t) => (
        <group key={`${t.x},${t.z}`} position={[t.x * TILE, 0, t.z * TILE]}>
          {t.kind === 'road' && <RoadTile t={t} mats={roads} />}
          {t.kind === 'park' && <ParkTile />}
          {t.kind === 'building' && (
            <BuildingMesh
              t={t}
              materials={facadeFor(t.color)}
              detail={Math.max(Math.abs(t.x), Math.abs(t.z)) <= 5}
            />
          )}
        </group>
      ))}
      <Site pads={pads} />
      <SiteProps pads={pads} />
      <StreetFurniture night={night} />
      <Traffic night={night} />
      <Clouds wind={wind} />
    </group>
  );
};
