import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';

// The site worker: flavour only. Stands by the lot and hammers away, and
// braces for it when the ground shakes.

type Props = {
  position: [number, number, number];
  /** Facing (radians around y). */
  heading: number;
  /** 0..1: how hard the ground is shaking right now. */
  shakingRef: RefObject<number>;
};

export const Worker = ({ position, heading, shakingRef }: Props) => {
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const shake = shakingRef.current ?? 0;
    // Hammering with the right arm; arms up over the head when it shakes.
    if (armR.current)
      armR.current.rotation.x =
        shake > 0.05 ? -2.7 : -1.2 - Math.max(0, Math.sin(t * 5)) * 0.9;
    if (armL.current) armL.current.rotation.x = shake > 0.05 ? -2.7 : -0.3;
    if (torso.current) {
      torso.current.rotation.z = shake * Math.sin(t * 23) * 0.12;
      torso.current.position.y = shake > 0.05 ? -0.12 : 0;
    }
    const knees = shake > 0.05 ? 0.35 : 0;
    if (legL.current) legL.current.rotation.x = knees;
    if (legR.current) legR.current.rotation.x = -knees;
  });
  return (
    <group position={position} rotation={[0, heading, 0]}>
      <WorkerModel
        legL={legL}
        legR={legR}
        armL={armL}
        armR={armR}
        torso={torso}
      />
    </group>
  );
};

const SKIN = '#f1c27d';
const VEST = '#ff8a1f';
const STRIPE = '#e8ff6a';
const JEANS = '#2f4b7c';
const BOOT = '#4a3423';
const HAT = '#ffd23f';

export type ModelRefs = {
  legL: RefObject<THREE.Group | null>;
  legR: RefObject<THREE.Group | null>;
  armL: RefObject<THREE.Group | null>;
  armR: RefObject<THREE.Group | null>;
  torso: RefObject<THREE.Group | null>;
};

/** A rounded, toy-like construction worker. Limbs pivot at hips and shoulders. */
export const WorkerModel = ({
  legL,
  legR,
  armL,
  armR,
  torso,
  vest = VEST,
}: ModelRefs & { vest?: string }) => (
  <group>
    {[legL, legR].map((ref, i) => (
      <group key={i} ref={ref} position={[i === 0 ? -0.12 : 0.12, 0.92, 0]}>
        <mesh position={[0, -0.41, 0]} castShadow>
          <capsuleGeometry args={[0.1, 0.62, 6, 12]} />
          <meshStandardMaterial color={JEANS} roughness={0.8} />
        </mesh>
        <mesh position={[0, -0.86, 0.05]} castShadow>
          <boxGeometry args={[0.2, 0.13, 0.32]} />
          <meshStandardMaterial color={BOOT} roughness={0.7} />
        </mesh>
      </group>
    ))}
    <group ref={torso}>
      <mesh position={[0, 0.97, 0]}>
        <cylinderGeometry args={[0.215, 0.215, 0.07, 20]} />
        <meshStandardMaterial color="#5a3b22" />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow>
        <capsuleGeometry args={[0.23, 0.22, 8, 20]} />
        <meshStandardMaterial color={vest} roughness={0.6} />
      </mesh>
      {[1.15, 1.33].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.236, 0.236, 0.05, 24, 1, true]} />
          <meshStandardMaterial
            color={STRIPE}
            emissive="#c8e04a"
            emissiveIntensity={0.35}
          />
        </mesh>
      ))}
      {[armL, armR].map((ref, i) => (
        <group
          key={i}
          ref={ref}
          position={[i === 0 ? -0.3 : 0.3, 1.48, 0]}
          rotation={[0, 0, i === 0 ? 0.12 : -0.12]}
        >
          <mesh position={[0, -0.26, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.38, 6, 12]} />
            <meshStandardMaterial color={vest} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.56, 0]} castShadow>
            <sphereGeometry args={[0.085, 14, 10]} />
            <meshStandardMaterial color={SKIN} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 1.6, 0]}>
        <cylinderGeometry args={[0.07, 0.08, 0.12, 12]} />
        <meshStandardMaterial color={SKIN} />
      </mesh>
      <mesh position={[0, 1.78, 0]} castShadow>
        <sphereGeometry args={[0.2, 24, 18]} />
        <meshStandardMaterial color={SKIN} roughness={0.7} />
      </mesh>
      {[-0.07, 0.07].map((x) => (
        <mesh key={x} position={[x, 1.8, 0.178]}>
          <sphereGeometry args={[0.028, 10, 8]} />
          <meshStandardMaterial color="#2a1d14" />
        </mesh>
      ))}
      <mesh position={[0, 1.75, 0.2]}>
        <sphereGeometry args={[0.03, 10, 8]} />
        <meshStandardMaterial color="#e3a96b" />
      </mesh>
      {/* hard hat: dome, brim and a center ridge */}
      <mesh position={[0, 1.83, 0]} castShadow>
        <sphereGeometry
          args={[0.225, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]}
        />
        <meshStandardMaterial color={HAT} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.835, 0.04]}>
        <cylinderGeometry args={[0.28, 0.28, 0.025, 28]} />
        <meshStandardMaterial color={HAT} roughness={0.35} />
      </mesh>
      <mesh position={[0, 2.02, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.035, 0.022, 6, 12]} />
        <meshStandardMaterial color={HAT} roughness={0.35} />
      </mesh>
    </group>
  </group>
);
