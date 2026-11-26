import { makeRng } from '../rng.ts';
import { detSin } from './detmath.ts';
import { SIM } from './tuning.ts';

// Highwater's rules. Pure and deterministic, no physics engine: the server
// re-runs `simulate` on the submitted drop times to score official runs.
//
// The crane swings the hook on a pendulum that is a function of time only.
// Tapping releases the piece straight down from where the hook is:
// - within SIM.perfectThreshold of the piece below: PERFECT, snaps centred,
//   combo +1
// - otherwise it lands where it is, offset; combo resets
// - no overlap with the piece below at all: a miss, the piece is lost
// Then the tower is checked level by level: if the centre of mass of
// everything above a piece is past that piece's edge, everything above it
// topples off and is lost. The worst level's ratio is the tower's lean.
//
// Pip stands on top of the tower. A flood rises at a constant rate; every
// piece that falls in (a miss or a topple) knocks it back by its mass. The
// run ends when all the pieces are placed (survived) or the flood reaches
// Pip's feet (caught). Being caught is worked out from time alone, so it
// happens even if the player stops tapping.

export type SimConfig = {
  /** Varies the swing's starting point (practice runs use a random seed). */
  seed: number;
  /** Pieces in the run; null = endless practice. */
  pieceCount: number | null;
  swingAmp: number;
  swingPeriodMs: number;
  /** Flood rise, metres per second (0 = no flood, for tests). */
  riseRate: number;
};

export const makeConfig = (
  seed: number,
  pieceCount: number | null,
  riseRate: number = SIM.riseRate.water
): SimConfig => ({
  seed,
  pieceCount,
  swingAmp: SIM.swingAmp,
  swingPeriodMs: SIM.swingPeriodMs,
  riseRate,
});

export type Placed = {
  /** Drop index of this piece. */
  index: number;
  /** Centre x, metres. */
  x: number;
  /** Bottom y, metres (0 = top of the base). */
  y: number;
  w: number;
  h: number;
  mass: number;
};

export type DropResult = 'perfect' | 'land' | 'miss';
export type Outcome = 'running' | 'survived' | 'caught';

export type DropEvent = {
  index: number;
  /** When it was dropped (after clamping to the earliest allowed time), ms. */
  t: number;
  /** Where the hook released it. */
  releaseX: number;
  result: DropResult;
  /** Where it came to rest (centre x, bottom y); for a miss, where it passed. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Landing x minus the support's x, before any snap. */
  offset: number;
  /** 0..1, how hard it hit (for shake and sound). */
  impact: number;
  combo: number;
  /** Drop indices of pieces that toppled off as a result (top first). */
  toppled: number[];
  /** Which way they fell: -1 left, 1 right, 0 none. */
  toppleDir: number;
  /** Signed lean after this drop: worst level's centre-of-mass ratio. */
  lean: number;
  /** Tower height = Pip's height after this drop. */
  height: number;
  /** How far everything that fell in pushed the flood down, metres. */
  knock: number;
  /** Flood level right after this drop, metres. */
  level: number;
  outcome: Outcome;
};

export type SimResult = {
  events: DropEvent[];
  /** Pip's final height, metres. */
  height: number;
  /** Final score, metres: height, plus bonuses if Pip survived. */
  score: number;
  bestCombo: number;
  standing: number;
  dropped: number;
  outcome: Outcome;
  /** When the run ended, ms (caught: the moment the flood reached Pip). */
  endT: number | null;
};

/** The rock Pip starts on, as a support level. */
const BASE = { x: 0, w: SIM.baseW };

/**
 * Worst support ratio in the tower: for each level (the base, then each
 * piece), (centre of mass above it − its centre) / its half-width.
 * |ratio| > 1 means it can't hold what's on it.
 */
const stability = (
  stack: readonly Placed[]
): { lean: number; failAt: number | null } => {
  let lean = 0;
  let failAt: number | null = null;
  // Walk down from the top, accumulating mass and moment of the load.
  let mass = 0;
  let moment = 0;
  for (let k = stack.length - 1; k >= -1; k--) {
    const above = stack[k + 1];
    if (above) {
      mass += above.mass;
      moment += above.mass * above.x;
    }
    if (mass === 0) continue;
    const support = k >= 0 ? stack[k]! : BASE;
    const ratio = (moment / mass - support.x) / (support.w / 2);
    if (Math.abs(ratio) > Math.abs(lean)) lean = ratio;
    // Keep the lowest failing level: everything above it goes.
    if (Math.abs(ratio) > 1) failAt = k;
  }
  return { lean, failAt };
};

export class Tower {
  readonly config: SimConfig;
  readonly stack: Placed[] = [];
  readonly events: DropEvent[] = [];
  combo = 0;
  bestCombo = 0;
  bonus = 0;
  lean = 0;
  outcome: Outcome = 'running';
  endT: number | null = null;
  /** Time of the last drop, ms (null before the first). */
  private lastT: number | null = null;
  /** Swing phase at lastT, and angular speed since then (rad/ms). */
  private phase: number;
  private omega: number;
  /** Flood level at floodT. */
  private floodAt: number = SIM.floodStart;
  private floodT = 0;

  constructor(config: SimConfig) {
    this.config = config;
    // The seed picks where in the swing the run starts.
    this.phase = makeRng(config.seed)() * 2 * Math.PI;
    this.omega = (2 * Math.PI) / config.swingPeriodMs;
  }

  get dropped(): number {
    return this.events.length;
  }

  get finished(): boolean {
    return this.outcome !== 'running';
  }

  /** Top of the tower, which is where Pip stands. */
  get height(): number {
    const top = this.stack[this.stack.length - 1];
    return top ? top.y + top.h : 0;
  }

  get score(): number {
    return this.outcome === 'survived'
      ? this.height + this.bonus + SIM.survivalBonus
      : this.height;
  }

  /** Earliest time the next drop can happen, ms. */
  get nextDropAt(): number {
    return this.lastT === null ? 0 : this.lastT + SIM.dropGapMs;
  }

  /** Flood level at time t (t >= the last drop), metres. */
  level(t: number): number {
    if (this.endT !== null) t = Math.min(t, this.endT);
    return this.floodAt + (this.config.riseRate * (t - this.floodT)) / 1000;
  }

  /** When the flood will reach Pip if nothing changes, ms (Infinity if never). */
  caughtAt(): number {
    const gap = this.height - this.floodAt;
    if (gap <= 0) return this.floodT;
    if (this.config.riseRate <= 0) return Infinity;
    return this.floodT + (gap * 1000) / this.config.riseRate;
  }

  /** Mark the run caught if the flood has reached Pip by time t. */
  checkCaught(t: number): boolean {
    if (this.outcome !== 'running') return this.outcome === 'caught';
    const c = this.caughtAt();
    if (c === Infinity || c > t) return false;
    this.outcome = 'caught';
    this.endT = c;
    // Lock the level where it caught Pip.
    this.floodAt = this.level(c);
    this.floodT = c;
    return true;
  }

  /** Hook position at time t (t >= the last drop), metres. */
  hookX(t: number): number {
    const since = this.lastT === null ? t : t - this.lastT;
    const a = (this.phase + this.omega * since) % (2 * Math.PI);
    return this.config.swingAmp * detSin(a);
  }

  /** The piece that drops next (all standard blocks for now). */
  nextPiece(): { w: number; h: number } {
    return { w: SIM.blockW, h: SIM.blockH };
  }

  drop(requestedT: number): DropEvent | null {
    if (this.finished) return null;
    const t = Math.max(requestedT, this.nextDropAt);
    // Too late: the flood got Pip before this tap.
    if (this.checkCaught(t)) return null;
    const releaseX = this.hookX(t);
    const { w, h } = this.nextPiece();
    const index = this.dropped;

    // Advance the swing: keep the phase continuous, then speed up a little.
    const since = this.lastT === null ? t : t - this.lastT;
    this.phase = (this.phase + this.omega * since) % (2 * Math.PI);
    const period = Math.max(
      SIM.minSwingPeriodMs,
      this.config.swingPeriodMs * (1 - SIM.swingSpeedupPerPiece * (index + 1))
    );
    this.omega = (2 * Math.PI) / period;
    this.lastT = t;

    const top = this.stack[this.stack.length - 1];
    const support = top ?? { x: BASE.x, w: BASE.w, y: 0, h: 0 };
    const y = top ? top.y + top.h : 0;
    const offset = releaseX - support.x;
    const overlap = (support.w + w) / 2 - Math.abs(offset);

    let result: DropResult;
    let x = releaseX;
    if (overlap <= 0) result = 'miss';
    else if (Math.abs(offset) < SIM.perfectThreshold * w) {
      result = 'perfect';
      x = support.x;
    } else result = 'land';

    let toppled: number[] = [];
    let toppleDir = 0;
    let lostMass = 0;
    if (result === 'miss') {
      this.combo = 0;
      lostMass = w * h;
    } else {
      this.stack.push({ index, x, y, w, h, mass: w * h });
      if (result === 'perfect') {
        this.combo++;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.bonus += SIM.comboBonusM * Math.min(this.combo, SIM.comboBonusCap);
      } else this.combo = 0;
      // Topple from the lowest failing level until what's left stands.
      for (let s = stability(this.stack); s.failAt !== null;) {
        const gone = this.stack.splice(s.failAt + 1);
        for (const p of gone) lostMass += p.mass;
        toppled = [...gone.map((p) => p.index).reverse(), ...toppled];
        if (toppleDir === 0) toppleDir = s.lean < 0 ? -1 : 1;
        s = stability(this.stack);
      }
      if (toppled.length) this.combo = 0;
    }
    this.lean = stability(this.stack).lean;

    // Everything that fell in pushes the flood back.
    const knock = SIM.knockPerMass * lostMass;
    this.floodAt = Math.max(SIM.floodFloor, this.level(t) - knock);
    this.floodT = t;
    // A topple can drop Pip straight into it.
    this.checkCaught(t);
    if (
      this.outcome === 'running' &&
      this.config.pieceCount !== null &&
      this.dropped + 1 >= this.config.pieceCount
    ) {
      this.outcome = 'survived';
      this.endT = t;
    }

    const impact =
      result === 'miss'
        ? 0
        : result === 'perfect'
          ? 0.55
          : Math.min(1, 0.4 + Math.abs(offset) / support.w);
    const event: DropEvent = {
      index,
      t,
      releaseX,
      result,
      x,
      y,
      w,
      h,
      offset,
      impact,
      combo: this.combo,
      toppled,
      toppleDir,
      lean: this.lean,
      height: this.height,
      knock,
      level: this.floodAt,
      outcome: this.outcome,
    };
    this.events.push(event);
    return event;
  }

  result(): SimResult {
    return {
      events: this.events,
      height: this.height,
      score: this.score,
      bestCombo: this.bestCombo,
      standing: this.stack.length,
      dropped: this.dropped,
      outcome: this.outcome,
      endT: this.endT,
    };
  }
}

/**
 * Play a whole run from its drop times (ms since the run started). If the
 * taps run out before the end, the flood keeps rising until it catches Pip.
 */
export const simulate = (
  dropTimes: readonly number[],
  config: SimConfig
): SimResult => {
  const tower = new Tower(config);
  for (const t of dropTimes) if (!tower.drop(t)) break;
  tower.checkCaught(Infinity);
  return tower.result();
};
