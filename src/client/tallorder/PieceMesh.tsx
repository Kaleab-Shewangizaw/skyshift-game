import { useMemo, type ReactNode } from 'react';
import { ExtrudeGeometry, Shape } from 'three';
import { PIECES, type Part } from '../../shared/tallorder/pieces';

/** Thickness of the pieces toward the camera (they live on one plane). */
export const DEPTH = 0.9;

const TriPart = ({
  pts,
  children,
}: {
  pts: readonly (readonly [number, number])[];
  children: ReactNode;
}) => {
  const geo = useMemo(() => {
    const s = new Shape();
    pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    s.closePath();
    const g = new ExtrudeGeometry(s, { depth: DEPTH, bevelEnabled: false });
    g.translate(0, 0, -DEPTH / 2);
    return g;
  }, [pts]);
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      {children}
    </mesh>
  );
};

const PartMesh = ({ part, material }: { part: Part; material: ReactNode }) => {
  switch (part.type) {
    case 'box':
      return (
        <mesh position={[part.cx, part.cy, 0]} castShadow receiveShadow>
          <boxGeometry args={[part.hx * 2, part.hy * 2, DEPTH]} />
          {material}
        </mesh>
      );
    case 'round':
      // Side-on, an upright cylinder looks like the 2D rounded rectangle.
      return (
        <mesh castShadow receiveShadow>
          <cylinderGeometry
            args={[
              part.hx + part.r,
              part.hx + part.r,
              (part.hy + part.r) * 2,
              14,
            ]}
          />
          {material}
        </mesh>
      );
    case 'ball':
      return (
        <mesh castShadow receiveShadow>
          <icosahedronGeometry args={[part.r, 1]} />
          {material}
        </mesh>
      );
    case 'tri':
      return <TriPart pts={part.pts}>{material}</TriPart>;
  }
};

export const PieceMesh = ({
  kind,
  opacity = 1,
  color,
  emissive,
}: {
  kind: number;
  opacity?: number;
  color?: string;
  emissive?: string;
}) => {
  const def = PIECES[kind];
  if (!def) return null;
  const material = (
    <meshStandardMaterial
      color={color ?? def.color}
      flatShading
      transparent={opacity < 1}
      opacity={opacity}
      depthWrite={opacity >= 1}
      emissive={emissive ?? '#000000'}
      emissiveIntensity={emissive ? 0.4 : 0}
    />
  );
  return (
    <group>
      {def.parts.map((p, i) => (
        <PartMesh key={i} part={p} material={material} />
      ))}
    </group>
  );
};

/** Flat icon for the "next pieces" list. */
export const PieceIcon = ({
  kind,
  size = 34,
}: {
  kind: number;
  size?: number;
}) => {
  const def = PIECES[kind];
  if (!def) return null;
  return (
    <svg width={size} height={size} viewBox="-1.1 -1.1 2.2 2.2">
      <g
        transform="scale(1,-1)"
        fill={def.color}
        stroke="#3b2a1a"
        strokeWidth={0.08}
      >
        {def.parts.map((p, i) => {
          if (p.type === 'box')
            return (
              <rect
                key={i}
                x={p.cx - p.hx}
                y={p.cy - p.hy}
                width={p.hx * 2}
                height={p.hy * 2}
              />
            );
          if (p.type === 'round')
            return (
              <rect
                key={i}
                x={-p.hx - p.r}
                y={-p.hy - p.r}
                width={(p.hx + p.r) * 2}
                height={(p.hy + p.r) * 2}
                rx={0.12}
              />
            );
          if (p.type === 'ball') return <circle key={i} r={p.r} />;
          return (
            <polygon
              key={i}
              points={p.pts.map(([x, y]) => `${x},${y}`).join(' ')}
            />
          );
        })}
      </g>
    </svg>
  );
};
