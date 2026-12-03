import { makeRng } from '../rng.ts';
import { climbed, wobble, type Chaser } from './chasers.ts';
import { detSin } from './detmath.ts';
import { SIM } from './tuning.ts';

// Outclimb's rules. Pure and deterministic, no physics engine: the server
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
// Pip stands on top of the tower, and an alien climbs after Pip in its own
// gait (see chasers.ts). Every block the player loses (a miss or a topple)
// is a bump and lets it jump closer; a piece that stays on is never a bump,
// however far off-centre; every PERFECT stuns it and knocks it down (more with
// the combo, and a grapple burst every few). Being caught is worked out from
// time alone, so it happens even if the player stops tapping.
//
// Lives: every SIM.lifeEvery PERFECTs in a row earn one (at most
// SIM.maxLives). When the alien would get Pip (a bump while it's right
// behind, or it climbs up to Pip), a life is spent instead: Pip kicks it
// SIM.rescueGap below and it's stunned for a moment. Rescues are worked out
// on the same grid as catches, so the server replays them exactly.
//
// The run is endless: one tower, one alien, and it only gets faster. Every
// SIM.rushLevelBlocks drops the alien climbs a level faster (the rush), so
// sooner or later it catches Pip; the score is how high Pip got, plus the
// combo bonus.

export type SimConfig = {
  /** Varies the swing's starting point (practice runs use a random seed). */
  seed: number;
  swingAmp: number;
  swingPeriodMs: number;
  /** Who chases Pip; null = nobody (for tests). */
  chaser: Chaser | null;
  /** Multiplies the alien's climb (the day's difficulty). */
  speed: number;
};

/** A run with the standard swing (tests and tools). */
export const makeConfig = (
  seed: number,
  chaser: Chaser | null = 'gloop',
  speed: number = SIM.practiceSpeed
): SimConfig => ({
  seed,
  swingAmp: SIM.swingAmp,
  swingPeriodMs: SIM.swingPeriodMs,
  chaser,
  speed,
});

/** The rush level after this many drops (0 at the start). */
export const rushLevel = (dropped: number): number =>
  Math.min(SIM.rushMaxLevel, Math.floor(dropped / SIM.rushLevelBlocks));

/** How much faster the alien climbs at this many drops (1 at the start). */
export const rushSpeed = (dropped: number): number =>
  1 + SIM.rushPerLevel * rushLevel(dropped);

export type Placed = {
  /** Drop index of this piece. */
  index: number;
  /** Centre x, metres, relative to the building's centre. */
  x: number;
  /** Bottom y, metres, relative to the building's roof. */
  y: number;
  w: number;
  h: number;
  mass: number;
};

export type DropResult = 'perfect' | 'land' | 'miss';
export type Outcome = 'running' | 'caught';

export type DropEvent = {
  index: number;
  /** When it was dropped (after clamping to the earliest allowed time), ms. */
  t: number;
  /** Where the hook released it. */
  releaseX: number;
  result: DropResult;
  /** Where it came to rest (centre x, bottom y, relative to the roof);
   *  for a miss, where it passed. */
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
  /** Pip's height after this drop (absolute), metres. */
  height: number;
  /** Centre x of the top piece after this drop (where Pip stands). */
  topX: number;
  /** This drop was a bump (a lost block or a sloppy landing). */
  bump: boolean;
  /** How far the chaser jumped closer because of the bump, metres. */
  gain: number;
  /** How far a PERFECT knocked the chaser down, metres (0 otherwise). */
  knock: number;
  /** How far it actually ended up further from Pip because of the knock,
   *  metres: less than `knock` when the leash already held it back. */
  pushBack: number;
  /** This PERFECT set off a grapple burst. */
  grapple: boolean;
  /** The rush level after this drop. */
  level: number;
  /** This drop raised the rush level. */
  levelUp: boolean;
  /** The chaser is stunned (not climbing) until this time, ms. */
  stunUntil: number;
  /** Chaser height right after this drop, metres. */
  chaserY: number;
  /** This PERFECT earned a life. */
  lifeGained: boolean;
  /** A life saved Pip from this drop's bump. */
  rescued: boolean;
  /** Lives held after this drop. */
  lives: number;
  outcome: Outcome;
};

/** A life spent: when, and whether a bump (rather than the climb) did it. */
export type Rescue = { t: number; bump: boolean };

export type SimResult = {
  events: DropEvent[];
  /** Pip's final height, metres. */
  height: number;
  /** Final score, metres: height plus the combo bonus. */
  score: number;
  bestCombo: number;
  /** Lives spent saving Pip. */
  rescues: number;
  standing: number;
  dropped: number;
  outcome: Outcome;
  /** When the run ended, ms (caught: the moment the chaser reached Pip). */
  endT: number | null;
};

/** The rock Pip starts on, as a support level. */
const BASE = { x: 0, w: SIM.baseW };

/**
 * Swing period after this many drops, ms: it keeps getting faster as the
 * tower grows, closing in on SIM.minSwingPeriodMs but never reaching it.
 */
export const swingPeriod = (config: SimConfig, dropped: number): number =>
  SIM.minSwingPeriodMs +
  (config.swingPeriodMs - SIM.minSwingPeriodMs) *
    Math.pow(SIM.swingSpeedup, dropped);

/** Knockback for a PERFECT at this combo count, metres. */
export const perfectKnock = (combo: number): number =>
  Math.min(
    SIM.perfectKnockMax,
    SIM.perfectKnock + SIM.perfectKnockPerCombo * Math.max(0, combo - 1)
  );

/** How far ahead caughtAt() looks, ms. */
const CATCH_HORIZON_MS = 30 * 60 * 1000;
/** Being caught is checked on this grid, ms. */
const GRID = 10;

/**
 * Worst support ratio in the live top of the tower: for each level that
 * holds part of the top SIM.settleWindow pieces, (centre of mass above it −
 * its centre) / its half-width. |ratio| > 1 means it can't hold what's on
 * it. Pieces further down have settled: they are solid ground, so an old
 * mistake deep in the tower can never bring it down later.
 */
const stability = (
  stack: readonly Placed[]
): { lean: number; failAt: number | null } => {
  let lean = 0;
  let failAt: number | null = null;
  // Walk down from the top, accumulating mass and moment of the load.
  let mass = 0;
  let moment = 0;
  const lowest = Math.max(-1, stack.length - 1 - SIM.settleWindow);
  for (let k = stack.length - 1; k >= lowest; k--) {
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
  /** Lives held (see SIM.lifeEvery). */
  lives = 0;
  /** Every life spent, in order. */
  readonly rescues: Rescue[] = [];
  /** Time of the last drop, ms (null before the first). */
  private lastT: number | null = null;
  /** Swing phase at lastT, and angular speed since then (rad/ms). */
  private phase: number;
  private omega: number;
  /** Chaser height at chaserT, not counting its wobble. */
  private chaserBase: number = SIM.chaserStart;
  /** It climbs from here on (later than the last drop while it's stunned). */
  private chaserT = 0;
  /** Rubber-band multiplier since the last drop (fixed per drop). */
  private chaserMul = 1;
  /** Next grid time the catch check hasn't looked at yet, ms. */
  private scanT = 0;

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
    return this.height + this.bonus;
  }

  /** The swing's current period, ms. */
  get period(): number {
    return swingPeriod(this.config, this.dropped);
  }

  /** The current rush level. */
  get level(): number {
    return rushLevel(this.dropped);
  }

  /** Earliest time the next drop can happen, ms. */
  get nextDropAt(): number {
    if (this.lastT === null) return 0;
    return this.lastT + SIM.dropGapMs;
  }

  /** Chaser height at time t (t >= the last drop), metres. */
  chaserY(t: number): number {
    const kind = this.config.chaser;
    if (kind === null) return SIM.chaserStart;
    if (this.endT !== null) t = Math.min(t, this.endT);
    const last = this.lastT ?? 0;
    const climb =
      t > this.chaserT
        ? this.config.speed *
          this.chaserMul *
          climbed(kind, this.chaserT, t, last)
        : 0;
    return this.chaserBase + climb + wobble(kind, t);
  }

  /**
   * When the chaser next reaches Pip if nothing changes, ms (Infinity if
   * never within half an hour): the catch, or a rescue if Pip has a life.
   * Checked on a 10 ms grid, so it's the same everywhere. Doesn't change
   * any state.
   */
  caughtAt(): number {
    if (this.outcome === 'caught') return this.endT ?? Infinity;
    if (this.config.chaser === null) return Infinity;
    const pip = this.height;
    for (let g = this.scanT; g <= this.scanT + CATCH_HORIZON_MS; g += GRID)
      if (this.chaserY(g) >= pip) return g;
    return Infinity;
  }

  /**
   * Mark the run caught if the chaser reaches Pip by time t. Scans forward
   * from where the last check stopped, so calling it every frame is cheap.
   */
  checkCaught(t: number): boolean {
    if (this.outcome !== 'running') return this.outcome === 'caught';
    if (this.config.chaser === null) return false;
    const pip = this.height;
    const until = Math.min(t, this.scanT + CATCH_HORIZON_MS);
    for (let g = this.scanT; g <= until; g += GRID)
      if (this.chaserY(g) >= pip) {
        // A life saves Pip: the scan goes on with the alien kicked down.
        if (this.lives > 0) {
          this.rescue(g, false);
          continue;
        }
        this.outcome = 'caught';
        this.endT = g;
        return true;
      }
    this.scanT = Math.floor(until / GRID) * GRID + GRID;
    return false;
  }

  /** Caught right now at time t (after a drop changed things)? */
  private caughtNow(t: number): void {
    if (this.config.chaser === null || this.outcome !== 'running') return;
    if (this.chaserY(t) >= this.height) {
      if (this.lives > 0) this.rescue(t, false);
      else {
        this.outcome = 'caught';
        this.endT = t;
      }
    }
    this.scanT = Math.floor(t / GRID) * GRID + GRID;
  }

  /** Spend a life at time t: Pip kicks the alien down and it's stunned. */
  private rescue(t: number, bump: boolean): void {
    const kind = this.config.chaser;
    if (kind === null) return;
    this.lives--;
    this.chaserBase = this.height - SIM.rescueGap - wobble(kind, t);
    this.chaserT = Math.max(this.chaserT, t + SIM.rescueStunMs);
    this.rescues.push({ t, bump });
  }

  /** The crane swings around the top piece (the tower can drift). */
  get swingCentre(): number {
    return this.stack[this.stack.length - 1]?.x ?? BASE.x;
  }

  /** Hook position at time t (t >= the last drop), metres. */
  hookX(t: number): number {
    const since = this.lastT === null ? t : t - this.lastT;
    const a = (this.phase + this.omega * since) % (2 * Math.PI);
    return this.swingCentre + this.config.swingAmp * detSin(a);
  }

  /** The piece that drops next (all standard blocks for now). */
  nextPiece(): { w: number; h: number } {
    return { w: SIM.blockW, h: SIM.blockH };
  }

  drop(requestedT: number): DropEvent | null {
    if (this.finished || this.dropped >= SIM.maxPieces) return null;
    const t = Math.max(requestedT, this.nextDropAt);
    // Too late: the chaser got Pip before this tap.
    if (this.checkCaught(t)) return null;
    const releaseX = this.hookX(t);
    const { w, h } = this.nextPiece();
    const index = this.dropped;

    // Advance the swing: keep the phase continuous, then speed up a little.
    const since = this.lastT === null ? t : t - this.lastT;
    this.phase = (this.phase + this.omega * since) % (2 * Math.PI);
    this.omega = (2 * Math.PI) / swingPeriod(this.config, index + 1);
    const prevDrop = this.lastT ?? 0;
    this.lastT = t;

    const before = this.height;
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
    let lifeGained = false;
    if (result === 'miss') this.combo = 0;
    else {
      this.stack.push({ index, x, y, w, h, mass: w * h });
      if (result === 'perfect') {
        this.combo++;
        if (
          this.combo % SIM.lifeEvery === 0 &&
          this.lives < SIM.maxLives &&
          this.config.chaser !== null
        ) {
          this.lives++;
          lifeGained = true;
        }
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.bonus += SIM.comboBonusM * Math.min(this.combo, SIM.comboBonusCap);
      } else this.combo = 0;
      // Topple from the lowest failing level until what's left stands.
      for (let s = stability(this.stack); s.failAt !== null;) {
        const gone = this.stack.splice(s.failAt + 1);
        toppled = [...gone.map((p) => p.index).reverse(), ...toppled];
        if (toppleDir === 0) toppleDir = s.lean < 0 ? -1 : 1;
        s = stability(this.stack);
      }
      if (toppled.length) this.combo = 0;
    }
    this.lean = stability(this.stack).lean;

    // A bump: a lost block (a miss, or pieces toppling off). Anything that
    // stays on the tower is fine, however far off-centre.
    const bump = result === 'miss' || toppled.length > 0;

    // Settle where the chaser got to. Then a bump brings it right behind
    // Pip (or, if it already was, it has Pip); a PERFECT stuns it and knocks
    // it down; and it's never further behind than the leash.
    const kind = this.config.chaser;
    const grapple =
      result === 'perfect' &&
      this.combo > 0 &&
      this.combo % SIM.grappleEvery === 0;
    const knock =
      kind !== null && result === 'perfect'
        ? perfectKnock(this.combo) + (grapple ? SIM.grappleBurstM : 0)
        : 0;
    let gain = 0;
    let pushBack = 0;
    let bumpCaught = false;
    let rescued = false;
    if (kind !== null) {
      if (t > this.chaserT)
        this.chaserBase +=
          this.config.speed *
          this.chaserMul *
          climbed(kind, this.chaserT, t, prevDrop);
      const wob = wobble(kind, t);
      if (bump) {
        if (before - (this.chaserBase + wob) < SIM.hotGap) {
          if (this.lives > 0) rescued = true;
          else bumpCaught = true;
        } else {
          const close = this.height - SIM.closeGap - wob;
          gain = Math.max(0, close - this.chaserBase);
          this.chaserBase += gain;
        }
      }
      const beforeKnock = this.chaserBase;
      const leash = this.height - SIM.leashGap - wob;
      this.chaserBase = Math.max(this.chaserBase - knock, leash);
      // Measured against where the leash alone would have put it.
      pushBack = Math.max(0, Math.max(beforeKnock, leash) - this.chaserBase);
    }
    this.chaserT = Math.max(
      this.chaserT,
      t + (knock > 0 ? SIM.perfectStunMs : 0)
    );
    // The rush: faster every few blocks, for good.
    this.chaserMul = rushSpeed(index + 1);
    if (rescued) this.rescue(t, true);
    if (bumpCaught) {
      this.outcome = 'caught';
      this.endT = t;
      this.scanT = Math.floor(t / GRID) * GRID + GRID;
    }
    // A topple dropping Pip can also mean it has Pip right now.
    this.caughtNow(t);
    const level = rushLevel(index + 1);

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
      topX: this.stack[this.stack.length - 1]?.x ?? 0,
      bump,
      gain,
      knock,
      pushBack,
      grapple,
      level,
      levelUp: level > rushLevel(index),
      stunUntil: this.chaserT,
      chaserY: this.chaserY(t),
      lifeGained,
      rescued,
      lives: this.lives,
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
      rescues: this.rescues.length,
      standing: this.stack.length,
      dropped: this.dropped,
      outcome: this.outcome,
      endT: this.endT,
    };
  }
}

/**
 * Play a whole run from its drop times (ms since the run started). If the
 * taps run out before the end, the chaser keeps climbing until it catches Pip.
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
