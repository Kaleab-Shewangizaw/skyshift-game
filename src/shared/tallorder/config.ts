import { dayNumber } from '../day.ts';
import { hashString, makeRng, pickCyclic } from '../rng.ts';
import { KIND } from './pieces.ts';

export const PIECE_COUNT = 20;

export const TWISTS = [
  'normal',
  'narrow',
  'seesaw',
  'ice',
  'wind',
  'heavy',
] as const;
export type Twist = (typeof TWISTS)[number];

export const TWIST_INFO: Record<Twist, { name: string; blurb: string }> = {
  normal: { name: 'Calm day', blurb: 'No tricks. Just stack.' },
  narrow: { name: 'Narrow base', blurb: 'The platform is half as wide.' },
  seesaw: { name: 'Seesaw', blurb: 'The platform tips. Keep it balanced.' },
  ice: { name: 'Ice', blurb: 'Everything is slippery.' },
  wind: { name: 'Windy', blurb: 'A steady wind pushes everything sideways.' },
  heavy: { name: 'Heavy', blurb: 'Dense pieces that fall hard.' },
};

export type DayConfig = {
  pieces: number[];
  twist: Twist;
  /** Platform half-width, metres. */
  platformHalf: number;
  /** Sideways acceleration from wind, m/s² (signed; 0 when calm). */
  wind: number;
  friction: number;
  density: number;
  gravity: number;
};

const WEIGHTS: readonly (readonly [number, number])[] = [
  [KIND.block, 22],
  [KIND.wide, 14],
  [KIND.wedge, 12],
  [KIND.cylinder, 14],
  [KIND.lshape, 14],
  [KIND.tshape, 14],
  [KIND.ball, 10],
];
const WEIGHT_SUM = WEIGHTS.reduce((s, [, w]) => s + w, 0);

/** The day's 20 pieces and twist. The same for everyone on that day. */
export const dailyConfig = (dateKey: string): DayConfig => {
  const rng = makeRng(hashString(`tallorder:${dateKey}`));
  const pieces: number[] = [];
  let balls = 0;
  while (pieces.length < PIECE_COUNT) {
    let r = rng() * WEIGHT_SUM;
    let kind: number = KIND.block;
    for (const [k, w] of WEIGHTS) {
      r -= w;
      if (r < 0) {
        kind = k;
        break;
      }
    }
    const prev = pieces[pieces.length - 1];
    // A fair start, and at most two (never back-to-back) balls.
    if (pieces.length === 0 && (kind === KIND.ball || kind === KIND.wedge))
      continue;
    if (kind === KIND.ball && (balls >= 2 || prev === KIND.ball)) continue;
    if (kind === KIND.ball) balls++;
    pieces.push(kind);
  }
  const twist = pickCyclic(TWISTS, dayNumber(dateKey), 'tallorder-twist');
  return {
    pieces,
    twist,
    platformHalf: twist === 'narrow' ? 1.1 : 2,
    wind: twist === 'wind' ? (rng() < 0.5 ? -1.4 : 1.4) : 0,
    friction: twist === 'ice' ? 0.08 : 0.8,
    density: twist === 'heavy' ? 3 : 1,
    gravity: twist === 'heavy' ? -16 : -9.81,
  };
};
