import { detSin } from './detmath.ts';
import { SIM } from './tuning.ts';

// The four chasers and how each one climbs. Every gait is a pure function of
// time (and of the last drop, for the shadow), so the server can replay it.

export const CHASERS = ['blob', 'golem', 'bats', 'shadow'] as const;
export type Chaser = (typeof CHASERS)[number];

/**
 * Metres climbed between `from` and `to` (ms, to >= from), not counting the
 * jumps a player's mistakes give it. `lastDrop` is the time of the last drop.
 */
export const climbed = (
  kind: Chaser,
  from: number,
  to: number,
  lastDrop: number
): number => {
  switch (kind) {
    case 'blob': {
      // Steady.
      return (SIM.chasers.blob.rate * (to - from)) / 1000;
    }
    case 'golem': {
      // Slow, then a big leap every few seconds.
      const { rate, leapEveryMs, leapMs } = SIM.chasers.golem;
      return (
        stairs(to, rate, leapEveryMs, leapMs) -
        stairs(from, rate, leapEveryMs, leapMs)
      );
    }
    case 'bats': {
      // Fast; the jitter is added on top in `wobble`.
      return (SIM.chasers.bats.rate * (to - from)) / 1000;
    }
    case 'shadow': {
      // Speeds up the longer the player waits since the last drop.
      const { rate, extra, rampMs } = SIM.chasers.shadow;
      return (
        shadowArea(to - lastDrop, rate, extra, rampMs) -
        shadowArea(from - lastDrop, rate, extra, rampMs)
      );
    }
  }
};

/** Extra up-and-down on top of the climb (bats flutter). */
export const wobble = (kind: Chaser, t: number): number => {
  if (kind !== 'bats') return 0;
  const { jitter, jitterPeriodMs } = SIM.chasers.bats;
  const a = ((2 * Math.PI * t) / jitterPeriodMs) % (2 * Math.PI);
  // Two sines at odd ratios read as erratic.
  return jitter * (0.7 * detSin(a) + 0.3 * detSin((a * 2.7) % (2 * Math.PI)));
};

/** Golem height at time t: holds still, then leaps (smoothstep) each period. */
const stairs = (t: number, rate: number, every: number, leapMs: number) => {
  const n = Math.floor(t / every);
  const into = t - n * every;
  // Leap at the end of each period, gaining a whole period's climb.
  const k = into < every - leapMs ? 0 : (into - (every - leapMs)) / leapMs;
  const smooth = k * k * (3 - 2 * k);
  return ((rate * every) / 1000) * (n + smooth);
};

/** ∫ speed over [0, s] ms, where speed ramps from rate to rate + extra. */
const shadowArea = (s: number, rate: number, extra: number, rampMs: number) => {
  if (s <= 0) return 0;
  const ramp = Math.min(s, rampMs);
  // Linear ramp part, then flat at full speed.
  const rampPart = rate * ramp + (extra * ramp * ramp) / (2 * rampMs);
  const flat = s > rampMs ? (rate + extra) * (s - rampMs) : 0;
  return (rampPart + flat) / 1000;
};
