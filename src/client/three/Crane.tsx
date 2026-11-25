import { useMemo } from 'react';
import * as THREE from 'three';
import { latticeTexture } from './textures';

const YELLOW = '#f2b632';
const MAST = 2;
const JIB_LENGTH = 26;
/** The jib's fixed pose: turned away over the street, hook half way out. */
const SLEW = 2.6;
const TROLLEY = 10;
const HOOK_Y = 8;

/** Mast height for a building whose top is `buildingTop` meters up. */
const mastHeight = (buildingTop: number): number =>
  Math.max(32, buildingTop + 14);

type Props = {
  /** Where the mast stands. */
  x: number;
  z: number;
  /** Top of the building (m). The crane always stands taller. */
  buildingTop: number;
};

/** Tower crane on the site: scenery that always stands taller than the build. */
export const Crane = ({ x, z, buildingTop }: Props) => {
  const height = mastHeight(buildingTop);
  const drop = Math.max(0.5, height - HOOK_Y);

  const lattice = useMemo(() => {
    const t = latticeTexture();
    t.repeat.set(1, height / MAST);
    return t;
  }, [height]);
  const jibLattice = useMemo(() => {
    const t = latticeTexture();
    t.rotation = Math.PI / 2;
    t.repeat.set(1, JIB_LENGTH / 1.5);
    return t;
  }, []);

  return (
    <group position={[x, 0, z]}>
      {/* concrete base */}
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[4, 1, 4]} />
        <meshStandardMaterial color="#9a958d" />
      </mesh>
      {/* lattice mast */}
      <mesh position={[0, height / 2, 0]} castShadow>
        <boxGeometry args={[MAST, height, MAST]} />
        <meshStandardMaterial
          map={lattice}
          transparent
          alphaTest={0.5}
          side={THREE.DoubleSide}
          color="#ffffff"
        />
      </mesh>
      <group rotation={[0, SLEW, 0]} position={[0, height, 0]}>
        {/* cab */}
        <mesh position={[0.6, -0.8, 1.6]} castShadow>
          <boxGeometry args={[2, 2, 1.8]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        <mesh position={[1.62, -0.6, 1.6]}>
          <boxGeometry args={[0.05, 1.1, 1.4]} />
          <meshStandardMaterial
            color="#9fd8e8"
            emissive="#bfe3ff"
            emissiveIntensity={0.25}
          />
        </mesh>
        {/* jib */}
        <mesh position={[JIB_LENGTH / 2, 0.8, 0]} castShadow>
          <boxGeometry args={[JIB_LENGTH, 1.5, 1.5]} />
          <meshStandardMaterial
            map={jibLattice}
            transparent
            alphaTest={0.5}
            side={THREE.DoubleSide}
            color="#ffffff"
          />
        </mesh>
        {/* counter-jib and counterweight */}
        <mesh position={[-5, 0.8, 0]} castShadow>
          <boxGeometry args={[10, 1.2, 1.5]} />
          <meshStandardMaterial
            map={jibLattice}
            transparent
            alphaTest={0.5}
            side={THREE.DoubleSide}
            color="#ffffff"
          />
        </mesh>
        <mesh position={[-9, 0.1, 0]} castShadow>
          <boxGeometry args={[2.4, 2, 2]} />
          <meshStandardMaterial color="#6f7a86" />
        </mesh>
        <mesh position={[0, 3.2, 0]} castShadow>
          <coneGeometry args={[0.9, 4.5, 4]} />
          <meshStandardMaterial color={YELLOW} />
        </mesh>
        {/* trolley, cable and hook */}
        <group position={[TROLLEY, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.4, 0.5, 1.6]} />
            <meshStandardMaterial color="#4a4f57" />
          </mesh>
          <mesh position={[0, -drop / 2, 0]} scale={[1, drop, 1]}>
            <cylinderGeometry args={[0.05, 0.05, 1, 4]} />
            <meshStandardMaterial color="#333" />
          </mesh>
          <group position={[0, -drop, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.9, 0.9, 0.6]} />
              <meshStandardMaterial color="#ffc93c" />
            </mesh>
            <mesh position={[0, -0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
              <torusGeometry args={[0.3, 0.09, 6, 12, Math.PI * 1.4]} />
              <meshStandardMaterial
                color="#555"
                metalness={0.6}
                roughness={0.4}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
};
