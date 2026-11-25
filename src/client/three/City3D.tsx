import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { DayConfig, FloorStatus, SimPiece } from '../../shared/sim';
import {
  DURATION,
  envelope,
  startOf,
  type QuakeAnim,
} from '../game/quakeTiming';
import { City } from './City';
import { Crane } from './Crane';
import { BAY, CRANE_POS, STOREY_H, floorY } from './layout';
import { QUALITY } from './quality';
import { Tower3D } from './Tower3D';
import { Worker } from './Worker';

export type City3DProps = {
  layout: readonly SimPiece[];
  day: DayConfig;
  floor: number;
  targets: readonly SimPiece[];
  erasing: boolean;
  onPick: (p: SimPiece) => void;
  tint: readonly FloorStatus[] | null;
  animRef: RefObject<QuakeAnim | null>;
  /** Frame the whole tower (during and after the quake) instead of one floor. */
  overview: boolean;
  /** Pixels covered by the HUD at the top and the controls at the bottom. */
  insetTop: number;
  insetBottom: number;
};

const FOV = 50;
// One daytime look for now; the art pass (phase 5) restyles the scene.
const SKY_TOP = '#9ed4f2';
const SKY_HORIZON = '#e7f6ff';
const GROUND = '#7fa7b8';
const night = false;
/** The lot's pad: the center city tile. */
const PADS = ['0,0'];

export const City3D = (p: City3DProps) => {
  const top = useMemo(
    () => p.layout.reduce((h, q) => Math.max(h, floorY(q.floor + 1)), 0),
    [p.layout]
  );
  // How hard the ground shakes right now, for the worker (updated each frame).
  const shakingRef = useRef(0);
  const lotEdge = (Math.max(p.day.lot.w, p.day.lot.d) * BAY) / 2;
  return (
    <Canvas
      shadows={QUALITY.softShadows ? 'soft' : true}
      dpr={QUALITY.dpr}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl, scene }) => {
        // Soft studio reflections, so steel and glass actually shine.
        const pmrem = new THREE.PMREMGenerator(gl);
        scene.environment = pmrem.fromScene(
          new RoomEnvironment(),
          0.04
        ).texture;
        scene.environmentIntensity = 0.35;
        pmrem.dispose();
      }}
      camera={{ fov: FOV, near: 0.6, far: 1500, position: [22, 18, 26] }}
      style={{ touchAction: 'none' }}
    >
      <Sky top={SKY_TOP} horizon={SKY_HORIZON} night={night} />
      <Lights night={night} />
      <Shake animRef={p.animRef} shakingRef={shakingRef}>
        <City night={night} wind={p.day.wind} ground={GROUND} pads={PADS} />
        <Crane x={CRANE_POS[0]} z={CRANE_POS[1]} buildingTop={top} />
        <Tower3D
          layout={p.layout}
          day={p.day}
          floor={p.floor}
          targets={p.targets}
          erasing={p.erasing}
          onPick={p.onPick}
          tint={p.tint}
          animRef={p.animRef}
        />
        <Worker
          position={[lotEdge + 1.6, floorY(0), lotEdge + 1.2]}
          heading={-2.4}
          shakingRef={shakingRef}
        />
      </Shake>
      <CameraRig floor={p.floor} overview={p.overview} top={top} />
      <ViewOffset insetTop={p.insetTop} insetBottom={p.insetBottom} />
    </Canvas>
  );
};

/** Jolts the whole world while the ground shakes (the camera stays put). */
const Shake = ({
  animRef,
  shakingRef,
  children,
}: {
  animRef: RefObject<QuakeAnim | null>;
  shakingRef: RefObject<number>;
  children: ReactNode;
}) => {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const a = animRef.current;
    const t = a ? clock.elapsedTime - startOf(a, clock.elapsedTime) : Infinity;
    const env = a && t < DURATION[a.mode] ? envelope(a.mode, t) : 0;
    shakingRef.current = env;
    const k = env * (a?.mode === 'official' ? 0.22 : 0.1);
    g.current?.position.set(
      Math.sin(clock.elapsedTime * 47) * k,
      Math.sin(clock.elapsedTime * 31) * k * 0.4,
      Math.cos(clock.elapsedTime * 41) * k
    );
  });
  return <group ref={g}>{children}</group>;
};

/** Orbit camera around the lot: drag to turn, pinch or scroll to zoom. Follows the floor being edited. */
const CameraRig = ({
  floor,
  overview,
  top,
}: {
  floor: number;
  overview: boolean;
  /** Height of the tower's top (m). */
  top: number;
}) => {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const orbit = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const c = new OrbitControls(get().camera, gl.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.enablePan = false;
    c.minDistance = 8;
    c.maxDistance = 140;
    c.minPolarAngle = 0.2;
    c.maxPolarAngle = Math.PI / 2 - 0.05;
    c.target.set(0, floorY(0) + STOREY_H, 0);
    c.update();
    orbit.current = c;
    return () => {
      c.dispose();
      orbit.current = null;
    };
  }, [get, gl]);
  useFrame((state, dt) => {
    const c = orbit.current;
    if (!c) return;
    // Glide the focus (and the camera with it) to the floor being edited,
    // or to the middle of the tower when watching the whole thing.
    const ease = Math.min(1, dt * 3);
    const want = overview
      ? Math.max(STOREY_H, top * 0.5)
      : floorY(floor) + STOREY_H * 0.5;
    const dy = (want - c.target.y) * ease;
    if (Math.abs(dy) > 1e-4) {
      c.target.y += dy;
      state.camera.position.y += dy;
    }
    // Back off far enough to fit the whole tower in view.
    if (overview) {
      const fit = top * 1.25 + 12;
      const off = state.camera.position.clone().sub(c.target);
      const d = off.length();
      if (d < fit - 0.05) {
        off.setLength(d + (fit - d) * ease);
        state.camera.position.copy(c.target).add(off);
      }
    }
    c.update();
  });
  return null;
};

/** Gradient sky dome; fog fades the city into the horizon color. */
const Sky = ({
  top,
  horizon,
  night,
}: {
  top: string;
  horizon: string;
  night: boolean;
}) => {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(top) },
          horizon: { value: new THREE.Color(horizon) },
        },
        vertexShader: `varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vPos;
          void main(){ float t = clamp(vPos.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(t, 0.8)), 1.0); }`,
      }),
    [top, horizon]
  );
  return (
    <>
      <color attach="background" args={[horizon]} />
      <fog attach="fog" args={[horizon, night ? 200 : 260, 760]} />
      <mesh material={material} renderOrder={-1}>
        <sphereGeometry args={[900, 32, 16]} />
      </mesh>
    </>
  );
};

const Lights = ({ night }: { night: boolean }) => {
  const sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    const s = sun.current;
    if (!s) return;
    const cam = s.shadow.camera;
    cam.left = -70;
    cam.right = 70;
    cam.top = 70;
    cam.bottom = -70;
    cam.near = 1;
    cam.far = 260;
    cam.updateProjectionMatrix();
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.04;
  }, []);
  return (
    <>
      <hemisphereLight
        args={[
          night ? '#5b6fb5' : '#dff1ff',
          night ? '#2a2540' : '#c9b48a',
          night ? 0.55 : 1.15,
        ]}
      />
      <directionalLight
        ref={sun}
        position={night ? [-50, 90, 40] : [60, 100, 45]}
        intensity={night ? 0.5 : 2.4}
        color={night ? '#aab8ff' : '#fff1d6'}
        castShadow
        shadow-mapSize={[QUALITY.shadowMap, QUALITY.shadowMap]}
      />
      {!night && (
        <mesh position={[240, 260, -420]}>
          <sphereGeometry args={[22, 24, 16]} />
          <meshBasicMaterial color="#fff6c8" fog={false} />
        </mesh>
      )}
      {night && (
        <mesh position={[-200, 240, -420]}>
          <sphereGeometry args={[16, 24, 16]} />
          <meshBasicMaterial color="#fff6d5" fog={false} />
        </mesh>
      )}
    </>
  );
};

/** Shift the projection so the scene centers in the visible gap, not the whole screen. */
const ViewOffset = ({
  insetTop,
  insetBottom,
}: {
  insetTop: number;
  insetBottom: number;
}) => {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const h = size.height;
    const gapCenter = insetTop + (h - insetTop - insetBottom) / 2;
    camera.setViewOffset(size.width, h, 0, h / 2 - gapCenter, size.width, h);
    camera.updateProjectionMatrix();
  }, [camera, size, insetTop, insetBottom]);
  return null;
};
