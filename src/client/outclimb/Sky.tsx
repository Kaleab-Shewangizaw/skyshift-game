import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BackSide,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Fog,
  type Group,
  type InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MirroredRepeatWrapping,
  ShaderMaterial,
  Texture,
  type PlaneGeometry,
  Shape,
  ShapeGeometry,
  Object3D,
  type PointsMaterial,
} from 'three';
import type { Chaser } from '../../shared/outclimb/daily';
import { makeRng } from '../../shared/rng';
import { LOOKS } from './looks';
import type { Run } from './run';
import { artFor, artTexture } from './art/load';
import { createGlowSpriteTexture } from './textures';
import type { ArtName } from './art/names';

// The world around the tower, and how it changes as Pip climbs: the sky
// goes from the alien's dawn to dusk, night and finally space; three layers
// of skyline sink away below; clouds stream past (the sense of speed); stars
// come out up high. Everything follows the camera, so it never runs out.

/** Sky colours by altitude (metres): [height, horizon, zenith]. */
const STAGES: readonly [number, string, string][] = [
  [0, '', ''],
  [45, '#f39a7b', '#5d4fa8'],
  [110, '#3b3c86', '#15123a'],
  [220, '#1c1846', '#040310'],
];

const tmpA = new Color();
const tmpB = new Color();

/** Horizon and zenith colours at this altitude. */
const skyAt = (y: number, dawn: string, out: [Color, Color]) => {
  const stages = STAGES.map(([h, a, b], i): [number, string, string] =>
    i === 0
      ? [h, mixHex('#ff8f7a', dawn, 0.15), mixHex('#7a6ee0', dawn, 0.1)]
      : [h, a, b]
  );
  let i = 0;
  while (i < stages.length - 2 && y > stages[i + 1]![0]) i++;
  const [h0, a0, b0] = stages[i]!;
  const [h1, a1, b1] = stages[i + 1]!;
  const k = Math.min(1, Math.max(0, (y - h0) / (h1 - h0)));
  const s = k * k * (3 - 2 * k);
  out[0].set(a0).lerp(tmpA.set(a1), s);
  out[1].set(b0).lerp(tmpB.set(b1), s);
};

const mixHex = (a: string, b: string, k: number) =>
  `#${new Color(a).lerp(new Color(b), k).getHexString()}`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAG = /* glsl */ `
  uniform vec3 horizon;
  uniform vec3 zenith;
  varying vec3 vDir;
  void main() {
    float h = clamp(vDir.y * 1.6 + 0.25, 0.0, 1.0);
    vec3 c = mix(horizon, zenith, pow(h, 0.8));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Gradient sky dome, fog to match, and stars up high. */
const Dome = ({
  runRef,
  chaser,
}: {
  runRef: { current: Run };
  chaser: Chaser;
}) => {
  const dome = useRef<Mesh>(null);
  const stars = useRef<Mesh>(null);
  const starMat = useRef<PointsMaterial>(null);
  const fog = useRef<Fog>(null);
  const cols = useMemo((): [Color, Color] => [new Color(), new Color()], []);
  const uniforms = useMemo(
    () => ({ horizon: { value: new Color() }, zenith: { value: new Color() } }),
    []
  );
  const starGeo = useMemo(() => {
    const rng = makeRng(77);
    const pos: number[] = [];
    for (let i = 0; i < 420; i++) {
      // Upper hemisphere, mostly in front of the camera.
      const a = (rng() - 0.5) * Math.PI * 1.4;
      const e = 0.05 + rng() * 1.3;
      pos.push(Math.sin(a) * 140, Math.sin(e) * 140, -Math.cos(a) * 140);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    return g;
  }, []);
  useFrame(({ camera }) => {
    const run = runRef.current;
    skyAt(run.camY, LOOKS[chaser].sky, cols);
    uniforms.horizon.value.copy(cols[0]);
    uniforms.zenith.value.copy(cols[1]);
    fog.current?.color.copy(cols[0]);
    dome.current?.position.copy(camera.position);
    stars.current?.position.copy(camera.position);
    if (starMat.current)
      starMat.current.opacity = Math.min(1, Math.max(0, (run.camY - 60) / 90));
  });
  return (
    <group>
      <fog ref={fog} attach="fog" args={['#ffffff', 30, 120]} />
      <mesh ref={dome} renderOrder={-2}>
        <sphereGeometry args={[150, 24, 16]} />
        <shaderMaterial
          side={BackSide}
          depthWrite={false}
          fog={false}
          uniforms={uniforms}
          vertexShader={SKY_VERT}
          fragmentShader={SKY_FRAG}
        />
      </mesh>
      <points ref={stars} geometry={starGeo} renderOrder={-1}>
        <pointsMaterial
          ref={starMat}
          map={starDot}
          color="#fff8e0"
          size={2.2}
          sizeAttenuation
          transparent
          opacity={0}
          depthWrite={false}
          fog={false}
        />
      </points>
    </group>
  );
};

type Tower = { x: number; w: number; h: number };

/** What the skyline silhouettes fade to up high. */
const NIGHT = new Color('#231d4a');

/** Stars are soft round dots, not squares. */
const starDot = createGlowSpriteTexture();

/** The skyline stops following the camera above this height, metres. */
const SKYLINE_FOLLOW_MAX = 70;

/** One layer of skyline: silhouettes plus a sprinkle of lit windows. */
const SkylineLayer = ({
  runRef,
  z,
  parallax,
  color,
  windowColor,
  seed,
  scale,
}: {
  runRef: { current: Run };
  z: number;
  parallax: number;
  color: string;
  windowColor: string;
  seed: number;
  scale: number;
}) => {
  const group = useRef<Group>(null);
  const windows = useRef<InstancedMesh>(null);
  const { towers, lit } = useMemo(() => {
    const rng = makeRng(seed);
    const towers: Tower[] = [];
    for (let x = -60 * scale; x < 60 * scale;) {
      const w = (2.2 + rng() * 3.2) * scale;
      towers.push({ x: x + w / 2, w, h: (6 + rng() * rng() * 26) * scale });
      x += w + rng() * 0.8 * scale;
    }
    const lit: [number, number][] = [];
    for (const t of towers)
      for (let y = 1.2 * scale; y < t.h - 0.8 * scale; y += 1.1 * scale)
        for (
          let x = t.x - t.w / 2 + 0.6 * scale;
          x < t.x + t.w / 2 - 0.4 * scale;
          x += 0.9 * scale
        )
          if (rng() < 0.18) lit.push([x, y]);
    return { towers, lit };
  }, [seed, scale]);

  useEffect(() => {
    const m = windows.current;
    if (!m) return;
    const o = new Object3D();
    lit.forEach(([x, y], i) => {
      o.position.set(x, y, 1.01);
      o.scale.set(0.3 * scale, 0.42 * scale, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [lit, scale]);

  // One shared wall material, darkened toward night as Pip climbs.
  const wall = useMemo(
    () => new MeshBasicMaterial({ color, fog: false }),
    [color]
  );
  useFrame(() => {
    const night = Math.min(1, Math.max(0, (runRef.current.camY - 40) / 110));
    wall.color.set(color).lerp(NIGHT, night * 0.85);
    // Sinks away slower than the tower (it's far off), until Pip is well
    // above the rooftops; then it's left behind for good.
    const g = group.current;
    const follow = Math.min(runRef.current.camY, SKYLINE_FOLLOW_MAX);
    if (g) g.position.set(0, follow * parallax - 8, z);
  });
  return (
    <group ref={group}>
      {towers.map((t, i) => (
        <mesh key={i} position={[t.x, t.h / 2, 0]}>
          <boxGeometry args={[t.w, t.h, 2]} />
          <primitive object={wall} attach="material" />
        </mesh>
      ))}
      <instancedMesh ref={windows} args={[undefined, undefined, lit.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={windowColor} fog={false} />
      </instancedMesh>
    </group>
  );
};

const STRIP_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// The strip, tinted and hazed toward the sky (far layers fade into it),
// standing on a solid base of its own bottom colour so no sky shows below.
const STRIP_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform float repeat;
  uniform float offset;
  uniform float split;
  uniform vec3 tint;
  uniform vec3 base;
  uniform vec3 haze;
  uniform float hazeAmt;
  varying vec2 vUv;
  void main() {
    vec4 c;
    if (vUv.y < split) c = vec4(base, 1.0);
    else {
      vec2 uv = vec2(vUv.x * repeat + offset, (vUv.y - split) / (1.0 - split));
      c = texture2D(map, uv);
      c.rgb *= tint;
    }
    c.rgb = mix(c.rgb, haze, hazeAmt);
    if (c.a < 0.01) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`;

/** How far each painted layer's base runs down below the strip, metres. */
const STRIP_BASE = 60;

/** A painted skyline strip (art/PROMPTS.md), in place of a drawn layer. */
const PaintedSkyline = ({
  runRef,
  art,
  z,
  parallax,
  height,
  span,
  tint = '#ffffff',
  base,
  haze,
  offset = 0,
}: {
  runRef: { current: Run };
  art: ArtName;
  z: number;
  parallax: number;
  /** How tall the strip stands, metres. */
  height: number;
  /** How wide the city runs, metres (the strip repeats, mirrored). */
  span: number;
  /** Multiplies the art (darker for nearer copies). */
  tint?: string;
  /** The colour along the strip's bottom edge, continued below it. */
  base: string;
  /** How much the layer fades into the sky, 0..1. */
  haze: number;
  /** Shifts the strip sideways, in repeats (so two copies don't line up). */
  offset?: number;
}) => {
  const mesh = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  const frame = artFor(art)?.[0];
  const material = useMemo(() => {
    if (!frame) return null;
    const map = artTexture(frame.url).clone();
    map.wrapS = MirroredRepeatWrapping;
    map.needsUpdate = true;
    return new ShaderMaterial({
      uniforms: {
        map: { value: map },
        repeat: { value: span / ((height * frame.w) / frame.h) },
        offset: { value: offset },
        split: { value: STRIP_BASE / (STRIP_BASE + height) },
        tint: { value: new Color(tint) },
        base: { value: new Color(base).multiply(new Color(tint)) },
        haze: { value: new Color() },
        hazeAmt: { value: haze },
      },
      vertexShader: STRIP_VERT,
      fragmentShader: STRIP_FRAG,
      transparent: true,
      depthWrite: false,
    });
  }, [frame, height, span, tint, base, haze, offset]);
  useEffect(
    () => () => {
      const map: unknown = material?.uniforms.map?.value;
      if (map instanceof Texture) map.dispose();
      material?.dispose();
    },
    [material]
  );
  useFrame(({ scene }) => {
    const m = mesh.current;
    if (!m) return;
    const u = m.material.uniforms;
    // Haze toward the sky's horizon colour (the fog tracks it), so the
    // city goes from dawn to dusk to night along with the sky.
    const night = Math.min(1, Math.max(0, (runRef.current.camY - 40) / 110));
    const fogColor = scene.fog?.color;
    const hz = u.haze?.value;
    if (fogColor && hz instanceof Color) hz.copy(fogColor);
    const amt = u.hazeAmt;
    if (amt) amt.value = Math.min(0.85, haze + night * 0.25);
    const follow = Math.min(runRef.current.camY, SKYLINE_FOLLOW_MAX);
    const full = height + STRIP_BASE;
    m.position.set(0, follow * parallax - 8 + height - full / 2, z);
  });
  if (!material) return null;
  return (
    <mesh ref={mesh} material={material} scale={[span, height + STRIP_BASE, 1]}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
};

type Cloud = { x: number; y: number; z: number; s: number; drift: number };

/** Bumps along the top of a cloud: [x, y, radius]. */
const BUMPS: readonly [number, number, number][] = [
  [-1.45, 0, 0.62],
  [-0.55, 0.22, 0.95],
  [0.55, 0.08, 0.82],
  [1.45, -0.05, 0.6],
];

/** A flat-bottomed, bumpy-topped cloud, like the key art's. */
const cloudShape = (() => {
  const shape = new Shape();
  const x0 = -2.05;
  const x1 = 2.05;
  shape.moveTo(x0, 0);
  for (let x = x0; x <= x1 + 1e-6; x += 0.05) {
    let y = 0;
    for (const [cx, cy, r] of BUMPS) {
      const d = x - cx;
      if (Math.abs(d) < r) y = Math.max(y, cy + Math.sqrt(r * r - d * d));
    }
    shape.lineTo(x, y);
  }
  shape.lineTo(x1, 0);
  shape.lineTo(x0, 0);
  return new ShapeGeometry(shape, 4);
})();

const CLOUD_COUNT = 16;
/** Clouds live in this band around the camera, metres. */
const CLOUD_BAND = 34;

/** Puffy clouds that stream down past the tower as it climbs. */
const Clouds = ({
  runRef,
  chaser,
}: {
  runRef: { current: Run };
  chaser: Chaser;
}) => {
  const cols = useMemo((): [Color, Color] => [new Color(), new Color()], []);
  const tint = useMemo(() => new Color(), []);
  const refs = useRef<(Group | null)[]>([]);
  const rng = useMemo(() => makeRng(911), []);
  const clouds = useMemo<Cloud[]>(
    () =>
      Array.from({ length: CLOUD_COUNT }, (_, i) => ({
        x: (rng() - 0.5) * 30,
        // Nothing low over the city; they start a little way up.
        y: 14 + i * (CLOUD_BAND / CLOUD_COUNT) * 1.6 + rng() * 2,
        z: -5 - rng() * 14,
        s: 0.7 + rng() * 1.1,
        drift: (rng() - 0.5) * 0.5 || 0.1,
      })),
    [rng]
  );
  useFrame((_, dt) => {
    const camY = runRef.current.camY;
    // Lit by the sky: warm at dusk, dim blue at night.
    skyAt(camY, LOOKS[chaser].sky, cols);
    const night = Math.min(1, Math.max(0, (camY - 50) / 120));
    const lit = tint
      .set('#ffffff')
      .lerp(cols[0], 0.25)
      .lerp(cols[1], night * 0.55);
    clouds.forEach((c, i) => {
      c.x += c.drift * dt;
      if (c.x > 18) c.x = -18;
      if (c.x < -18) c.x = 18;
      // Recycle above once it has scrolled well below.
      if (c.y < camY - CLOUD_BAND / 2 - 6) {
        c.y += CLOUD_BAND + 12;
        c.x = (rng() - 0.5) * 30;
      }
      const g = refs.current[i];
      if (!g) return;
      g.position.set(c.x, c.y, c.z);
      for (const m of g.children)
        if (m instanceof Mesh && m.material instanceof MeshBasicMaterial)
          m.material.color.copy(lit);
    });
  });
  return (
    <group>
      {clouds.map((c, i) => (
        <group
          key={i}
          ref={(g) => {
            refs.current[i] = g;
          }}
          scale={c.s}
        >
          <mesh geometry={cloudShape}>
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.55}
              depthWrite={false}
              fog={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/** The sky, the city around the tower, and the clouds. */
export const Sky = ({
  runRef,
  chaser,
}: {
  runRef: { current: Run };
  chaser: Chaser;
}) => (
  <group>
    <Dome runRef={runRef} chaser={chaser} />
    {artFor('skyline-far') ? (
      <PaintedSkyline
        runRef={runRef}
        art="skyline-far"
        z={-80}
        parallax={0.75}
        height={24}
        span={264}
        base="#8d85b4"
        haze={0.4}
      />
    ) : (
      <SkylineLayer
        runRef={runRef}
        z={-80}
        parallax={0.75}
        color="#9a8ad8"
        windowColor="#c9b8ff"
        seed={3}
        scale={2.2}
      />
    )}
    {artFor('skyline-mid') ? (
      <>
        <PaintedSkyline
          runRef={runRef}
          art="skyline-mid"
          z={-45}
          parallax={0.55}
          height={15}
          span={180}
          tint="#d9ccff"
          base="#3b3459"
          haze={0.22}
        />
        {/* The nearest layer: the same city, closer, darker, shifted. */}
        <PaintedSkyline
          runRef={runRef}
          art="skyline-mid"
          z={-30}
          parallax={0.35}
          height={12}
          span={140}
          tint="#9c8cd6"
          base="#3b3459"
          haze={0.05}
          offset={0.43}
        />
      </>
    ) : (
      <>
        <SkylineLayer
          runRef={runRef}
          z={-45}
          parallax={0.55}
          color="#6f5fbf"
          windowColor="#ffcf7a"
          seed={5}
          scale={1.5}
        />
        <SkylineLayer
          runRef={runRef}
          z={-30}
          parallax={0.35}
          color="#45397f"
          windowColor="#ffd66b"
          seed={8}
          scale={1.1}
        />
      </>
    )}
    <Clouds runRef={runRef} chaser={chaser} />
  </group>
);
