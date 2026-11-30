import type { Chaser, DayConfig } from '../../shared/outclimb/daily';
import { Tower, type DropEvent, type Outcome } from '../../shared/outclimb/sim';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { sfx } from '../lib/sfx';

// One run's live state: the sim plus everything the player sees. Kept out of
// React (it changes every frame); the scene reads it in useFrame, and React
// only hears about drops, landings, pops and the end through the
// listeners. Everything here is in world coordinates: the building stands
// at x = 0 and its roof (the base the blocks stand on) is at y = 0.

export type VisState = 'falling' | 'placed' | 'toppling' | 'missed';

export type VisPiece = {
  index: number;
  w: number;
  h: number;
  state: VisState;
  /** Centre x and bottom y, metres (world). */
  x: number;
  y: number;
  rot: number;
  vx: number;
  vy: number;
  vr: number;
  // Falling from the hook.
  fromX: number;
  fromY: number;
  fromRot: number;
  /** Where it comes to rest (world). */
  toX: number;
  toY: number;
  fallT: number;
  fallDur: number;
  event: DropEvent;
  /** Run time it landed, s (for squash and stretch). */
  landedAt: number | null;
  gone: boolean;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** Gravity on this particle, m/s² (negative floats up). */
  g: number;
  color?: string;
};

export type ShockRing = {
  x: number;
  y: number;
  age: number;
  life: number;
  maxScale: number;
  color: string;
};

/** A bolt Pip threw at the alien after a PERFECT. */
export type Bolt = {
  fromX: number;
  fromY: number;
  /** Run time thrown, s. */
  at: number;
  knock: number;
  hit: boolean;
};

export type PipState =
  'hang' | 'climb' | 'fall' | 'cheer' | 'grapple' | 'caught';

/**
 * Pip, the climber, clinging to the tower's right face. Purely visual: the
 * sim only knows the tower height. `y` is Pip's height (the tower top Pip
 * holds on to); the model hangs PIP_HANG below it.
 */
export type Pip = {
  state: PipState;
  x: number;
  y: number;
  /** Run time the current state began, s. */
  since: number;
  fromY: number;
  toY: number;
  /** Seconds of the current move. */
  dur: number;
  /** Run time of the last landing, s (for a bounce). */
  landedAt: number;
  /** A PERFECT is waiting for Pip to finish climbing before the cheer. */
  cheerNext: boolean;
  /** A grapple burst is waiting for Pip to finish climbing. */
  grappleNext: boolean;
  panic: boolean;
};

/** Pip's feet hang this far below the tower top, metres. */
export const PIP_HANG = 0.95;
/** Pip's body centre sits this far out from the tower's face, metres. */
const PIP_OUT = 0.2;

export type Pop =
  | { id: number; kind: 'perfect'; combo: number }
  | { id: number; kind: 'grapple' }
  | { id: number; kind: 'miss' }
  | { id: number; kind: 'topple'; count: number }
  | { id: number; kind: 'speed'; level: number }
  | { id: number; kind: 'bump' };

export type Hud = {
  score: number;
  height: number;
  /** Combo bonus so far, metres. */
  bonus: number;
  combo: number;
  dropped: number;
  lean: number;
  outcome: Outcome;
  /** The rush level (the alien speeds up each level). */
  level: number;
};

/** What React needs to mount a piece's mesh. */
export type PieceInfo = { index: number; w: number; h: number };

/** The building the tower stands on: where it is and its roof height. */
export type BuildingInfo = { k: number; x: number; roof: number; look: number };

export type RunListeners = {
  onPieces: (pieces: PieceInfo[]) => void;
  onHud: (hud: Hud) => void;
  onPop: (pop: Pop) => void;
  /** The alien arrives ("THE SWARM"). */
  onSting?: (alien: Chaser) => void;
};

/** Gap between the hook and the top of the hanging piece. */
const HANG = 0.35;
const GONE_BELOW = 14;
const PIP_FALL_G = 22;

export class Run {
  readonly config: DayConfig;
  readonly tower: Tower;
  /** Run time, seconds (slows down during slow-mo). */
  time = 0;
  timeScale = 1;
  private slowMoLeft = 0;
  readonly pieces: VisPiece[] = [];
  readonly dust: Particle[] = [];
  readonly sparks: Particle[] = [];
  readonly rings: ShockRing[] = [];
  readonly bolts: Bolt[] = [];
  readonly building: BuildingInfo;
  shake = 0;
  /** Eased top of the current building's tower (crane and camera follow). */
  craneTop = 0;
  /** The crane follows the top piece sideways (fast), the camera too (gently). */
  craneX = 0;
  camX = 0;
  camY = 2;
  /** The alien as drawn: eases toward the sim, so a jump reads as a lunge. */
  chaserY: number;
  /** Run time of the alien's last lunge, and of the last bolt hit, s. */
  lungeAt = -1;
  hitAt = -1;
  /** Run time the alien appeared, s (for a pop-in). */
  alienAt = 0;
  /** The alien is stunned (not climbing) until this sim time, ms. */
  stunUntil = 0;
  /** Jumps the sim already gave the alien, held back until the block falls. */
  private heldGain = 0;
  /** Knockback the sim already applied, held back until the bolt hits. */
  private heldKnock = 0;
  readonly pip: Pip;
  private creakIn = 0;
  private popId = 0;
  private endSent = false;
  /** 0..1: how close the alien (or a topple) is. Drives sound and screen. */
  danger = 0;
  /** Real seconds since the run began (heartbeat timing ignores slow-mo). */
  realTime = 0;
  /** realTime of the last heartbeat, for the vignette pulse. */
  beatAt = -10;
  private beatIn = 0.4;
  private growlIn = 3;
  /** performance.now() when the run ended, or null while it's running. */
  endedAt: number | null = null;
  private readonly on: RunListeners;

  constructor(config: DayConfig, on: RunListeners) {
    this.config = config;
    this.on = on;
    this.tower = new Tower(config);
    this.chaserY = this.tower.chaserY(0);
    this.building = { k: 0, x: 0, roof: 0, look: config.look };
    this.pip = {
      state: 'hang',
      x: FEEL.buildingWidth / 2 + PIP_OUT,
      y: 0,
      since: 0,
      fromY: 0,
      toY: 0,
      dur: 0,
      landedAt: -1,
      cheerNext: false,
      grappleNext: false,
      panic: false,
    };
  }

  /** The alien chasing Pip. */
  get chaser(): Chaser {
    return this.config.chaser;
  }

  get seed(): number {
    return this.config.seed;
  }

  get clockMs(): number {
    return Math.round(this.time * 1000);
  }

  /** The next piece is on the hook and can be dropped. */
  get ready(): boolean {
    return !this.tower.finished && this.clockMs >= this.tower.nextDropAt;
  }

  /** 0..1: how far the next piece has come down to the hook. */
  get arrival(): number {
    const gap = SIM.dropGapMs;
    const since = this.clockMs - (this.tower.nextDropAt - gap);
    return this.tower.dropped === 0 ? 1 : Math.min(1, Math.max(0, since / gap));
  }

  /** Hook position and rope angle (a real pendulum arc around the pivot). */
  hook(): {
    x: number;
    y: number;
    angle: number;
    pivotX: number;
    pivotY: number;
  } {
    // Where the hook is in its swing, around the (eased) crane position.
    const swing = this.tower.finished
      ? 0
      : this.tower.hookX(
          Math.max(this.clockMs, this.tower.nextDropAt - SIM.dropGapMs)
        ) - this.tower.swingCentre;
    const pivotY = this.craneTop + FEEL.hookGap + FEEL.ropeLength;
    const L = FEEL.ropeLength;
    // After a drop, the next piece is lowered in on the rope from above.
    const lift = (1 - this.arrival) ** 2 * 3;
    const y = pivotY - Math.sqrt(Math.max(0, L * L - swing * swing)) + lift;
    return {
      x: this.craneX + swing,
      y,
      angle: Math.asin(Math.max(-1, Math.min(1, swing / L))),
      pivotX: this.craneX,
      pivotY,
    };
  }

  /** The roof the tower stands on. */
  private get roofY(): number {
    return this.building.roof;
  }

  /** Sideways sway at height y, from the tower's lean. */
  swayAt(y: number): number {
    const lean = Math.min(1, Math.abs(this.tower.lean));
    const span = Math.max(1, this.craneTop - this.roofY);
    const k = Math.min(1, Math.max(0, (y - this.roofY) / span)) ** 1.5;
    return (
      FEEL.swayAmp *
      lean *
      k *
      Math.sin((this.time * 1000 * 2 * Math.PI) / FEEL.swayPeriodMs)
    );
  }

  /**
   * x of the tower's face at height y, as drawn: side -1 is the left face,
   * 1 the right. Below the roof it's the building's wall; above the top,
   * the top piece's face.
   */
  faceAt(y: number, side: number): number {
    if (y < this.roofY) return (side * FEEL.buildingWidth) / 2;
    let best: VisPiece | null = null;
    for (const p of this.pieces) {
      if (p.state !== 'placed') continue;
      if (y >= p.y && y < p.y + p.h)
        return p.x + (side * p.w) / 2 + this.swayAt(y);
      if (!best || p.y > best.y) best = p;
    }
    return best
      ? best.x + (side * best.w) / 2 + this.swayAt(best.y + best.h)
      : (side * SIM.baseW) / 2;
  }

  /** The top placed piece, as drawn (or null if still on the roof). */
  visibleTop(): VisPiece | null {
    let best: VisPiece | null = null;
    for (const p of this.pieces)
      if (p.state === 'placed' && (!best || p.y > best.y)) best = p;
    return best;
  }

  /** Where the next falling block wants to land (world coords). */
  landingTarget(): { x: number; y: number; w: number } {
    const top = this.visibleTop();
    if (!top) return { x: 0, y: this.roofY, w: SIM.baseW };
    return { x: top.x + this.swayAt(top.y), y: top.y + top.h, w: top.w };
  }

  /** Tap: release the piece on the hook. */
  drop(): boolean {
    if (!this.ready) return false;
    const h = this.hook();
    const event = this.tower.drop(this.clockMs);
    if (!event) return false;
    this.heldGain += event.gain;
    this.heldKnock += event.pushBack;
    if (event.knock > 0) this.stunUntil = event.stunUntil;
    const fromY = h.y - HANG - event.h;
    const toY = event.y;
    const fall = Math.max(0.01, fromY - toY);
    this.pieces.push({
      index: event.index,
      w: event.w,
      h: event.h,
      state: 'falling',
      x: event.releaseX,
      y: fromY,
      rot: -h.angle * 0.6,
      vx: 0,
      vy: 0,
      vr: 0,
      fromX: event.releaseX,
      fromY,
      fromRot: -h.angle * 0.6,
      toX: event.x,
      toY,
      fallT: 0,
      fallDur: Math.sqrt((2 * fall) / FEEL.fallGravity),
      event,
      landedAt: null,
      gone: false,
    });
    sfx.release();
    this.emitPieces();
    return true;
  }

  update(realDt: number): void {
    // Slow-mo counts down in real time, then eases back to full speed.
    if (this.slowMoLeft > 0) {
      this.slowMoLeft -= realDt * 1000;
      this.timeScale = FEEL.slowMoScale;
    } else this.timeScale += (1 - this.timeScale) * Math.min(1, realDt * 6);
    const dt = realDt * this.timeScale;
    this.time += dt;
    const g = FEEL.fallGravity;

    // The alien: eases after the sim so jumps read as lunges and knockback
    // lands with the bolt.
    const target =
      this.tower.chaserY(this.clockMs) - this.heldGain + this.heldKnock;
    this.chaserY +=
      (target - this.chaserY) * Math.min(1, realDt * FEEL.chaserEase);

    let cleanup = false;
    for (const p of this.pieces) {
      if (p.gone) continue;
      if (p.state === 'falling') {
        p.fallT += dt;
        const k = Math.min(1, p.fallT / p.fallDur);
        p.y = p.fromY - 0.5 * g * p.fallT * p.fallT;
        // PERFECT drops get pulled onto the centre as they fall.
        p.x = p.fromX + (p.toX - p.fromX) * k * k;
        p.rot = p.fromRot * (1 - k);
        if (p.fallT >= p.fallDur) this.land(p);
      } else if (p.state === 'toppling' || p.state === 'missed') {
        p.vy -= g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
      if (p.y < this.camY - GONE_BELOW) p.gone = true;
      if (p.gone) cleanup = true;
    }
    if (cleanup) {
      const keep = this.pieces.filter((p) => !p.gone);
      this.pieces.length = 0;
      this.pieces.push(...keep);
      this.emitPieces();
    }

    stepParticles(this.dust, dt, 3);
    stepParticles(this.sparks, dt, 1.5);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.age += dt;
      if (r.age >= r.life) this.rings.splice(i, 1);
    }
    this.updateBolts();

    // Camera and crane ease toward the tower top; never snap.
    const top = this.visibleTop();
    const topY = top ? top.y + top.h : this.roofY;
    const ease = 1 - Math.exp(-realDt * FEEL.cameraEase);
    this.craneTop += (topY - this.craneTop) * ease;
    this.camY += (this.craneTop + FEEL.cameraAboveTop - this.camY) * ease;
    this.craneX +=
      (this.tower.swingCentre - this.craneX) *
      (1 - Math.exp(-realDt * FEEL.craneFollow));
    this.camX += (this.craneX - this.camX) * ease;
    this.shake *= Math.exp(-realDt * FEEL.shakeDecay);

    this.updatePip(dt);
    this.updateUrgency(realDt);

    // The alien caught Pip (it can happen between taps).
    if (!this.endSent && this.tower.checkCaught(this.clockMs)) this.end();

    // Creak while the tower leans hard.
    const lean = Math.abs(this.tower.lean);
    if (!this.tower.finished && lean > FEEL.leanWarn) {
      this.creakIn -= realDt;
      if (this.creakIn <= 0) {
        sfx.creak();
        const severity = (lean - FEEL.leanWarn) / (1 - FEEL.leanWarn);
        this.creakIn = FEEL.creakEvery * (1.6 - severity) + Math.random() * 0.4;
      }
    }
  }

  /** Bolts fly to where the alien is drawn; on a hit, the knockback shows. */
  private updateBolts() {
    for (const b of this.bolts) {
      if (b.hit) continue;
      if ((this.time - b.at) * 1000 >= FEEL.boltMs) {
        b.hit = true;
        this.heldKnock = Math.max(0, this.heldKnock - b.knock);
        this.hitAt = this.time;
        sfx.bonk();
        this.shake += 0.1;
        const hx = this.faceAt(this.chaserY - 1, 1) + 0.3;
        const hy = this.chaserY - 0.6;
        this.burstSparks(hx, hy, 10, '#7cf7ff');
        this.rings.push({
          x: hx,
          y: hy,
          age: 0,
          life: 0.35,
          maxScale: 1.8,
          color: '#7cf7ff',
        });
      }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--)
      if (this.bolts[i]!.hit && this.time - this.bolts[i]!.at > 1)
        this.bolts.splice(i, 1);
  }

  /** Danger, heartbeat and growls: the chase you can hear. */
  private updateUrgency(realDt: number) {
    this.realTime += realDt;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    let target = 0;
    if (!this.tower.finished) {
      const gap = this.pip.y - this.chaserY;
      const chase = clamp(1 - (gap - 0.5) / (FEEL.dangerRange - 0.5));
      const lean = clamp(
        (Math.abs(this.tower.lean) - FEEL.leanWarn) / (1 - FEEL.leanWarn)
      );
      target = Math.max(chase, lean * 0.8);
    }
    this.danger += (target - this.danger) * Math.min(1, realDt * 4);
    if (this.tower.finished) return;
    // A heartbeat once it's close, faster and louder as it closes in.
    this.beatIn -= realDt;
    if (this.danger < 0.03) this.beatIn = Math.min(this.beatIn, 0.15);
    else if (this.beatIn <= 0) {
      sfx.heartbeat(this.danger);
      this.beatAt = this.realTime;
      this.beatIn =
        FEEL.beatSlowS + (FEEL.beatFastS - FEEL.beatSlowS) * this.danger;
    }
    if (this.danger > 0.5) {
      this.growlIn -= realDt;
      if (this.growlIn <= 0) {
        sfx.growl(this.chaser);
        this.growlIn = 1.2 + Math.random() * 2.3;
      }
    }
  }

  // ---------------------------------------------------------------------
  // Pip
  // ---------------------------------------------------------------------

  private pipMove(state: PipState, toY: number, dur: number) {
    const p = this.pip;
    p.state = state;
    p.since = this.time;
    p.fromY = p.y;
    p.toY = toY;
    p.dur = dur;
  }

  /** Something landed (or fell off): Pip climbs onto the new top. */
  private pipToTop(e: DropEvent, perfect: boolean) {
    const p = this.pip;
    if (p.state === 'caught') return;
    p.cheerNext = perfect;
    p.grappleNext = e.grapple;
    if (e.height < p.y - 0.2) {
      // The blocks went from under Pip's hands: slip down to what's left.
      this.pipMove('fall', e.height, 0);
    } else if (e.height > p.y + 0.01) {
      // Hand over hand up the side of the new block.
      this.pipMove('climb', e.height, FEEL.pipClimbMs / 1000);
      sfx.hop();
    } else this.pipLand();
  }

  private updatePip(dt: number) {
    const p = this.pip;
    const t = this.time - p.since;
    if (p.state === 'climb') {
      const k = Math.min(1, t / p.dur);
      // Quick pull, then settle.
      p.y = p.fromY + (p.toY - p.fromY) * (1 - (1 - k) * (1 - k));
      if (k >= 1) this.pipLand();
    } else if (p.state === 'grapple') {
      // Zoom up on the grapple line, then drop back onto the tower.
      const up = FEEL.grappleUpMs / 1000;
      const down = FEEL.grappleDownMs / 1000;
      if (t < up)
        p.y = p.toY + FEEL.grappleRise * Math.sin((t / up) * (Math.PI / 2));
      else if (t < up + down) {
        const k = (t - up) / down;
        p.y = p.toY + FEEL.grappleRise * (1 - k * k);
      } else {
        p.y = p.toY;
        this.pipLand();
      }
    } else if (p.state === 'fall') {
      p.y -= PIP_FALL_G * t * dt;
      if (p.y <= p.toY) {
        p.y = p.toY;
        this.pipLand();
      }
    } else if (p.state === 'cheer') {
      if (t > 0.6) p.state = 'hang';
    } else if (p.state === 'caught') {
      // Grabbed: Pip is dragged down a little.
      p.y = p.toY - Math.min(0.6, t * 0.5);
    } else if (p.state === 'hang') {
      // Hold on to the top as it is drawn.
      const top = this.visibleTop();
      p.y = top ? top.y + top.h : this.roofY;
    }
    // Always against the right face, at chest height.
    p.x = this.faceAt(p.y - 0.35, 1) + PIP_OUT;
    p.panic =
      p.state === 'caught' ||
      Math.abs(this.tower.lean) > FEEL.leanWarn ||
      p.y - this.chaserY < FEEL.pipPanicGap;
  }

  private pipLand() {
    const p = this.pip;
    p.y = p.toY;
    p.landedAt = this.time;
    p.since = this.time;
    if (p.grappleNext) {
      // Grapple burst: zoom up, then back down onto the same spot.
      p.grappleNext = false;
      p.state = 'grapple';
      sfx.grapple();
      this.shake += 0.3;
      this.burstSparks(p.x, p.y, 16, '#7cf7ff');
      this.rings.push({
        x: p.x,
        y: p.y,
        age: 0,
        life: 0.55,
        maxScale: 2.8,
        color: '#7cf7ff',
      });
      this.pop({ id: ++this.popId, kind: 'grapple' });
      return;
    }
    if (p.cheerNext) {
      p.state = 'cheer';
      p.cheerNext = false;
      sfx.cheer();
    } else p.state = 'hang';
  }

  // ---------------------------------------------------------------------

  private land(p: VisPiece): void {
    const e = p.event;
    p.fallT = p.fallDur;
    if (e.gain > 0) this.lunge(e.gain);
    if (e.result === 'miss') {
      p.state = 'missed';
      const dir = Math.sign(e.offset) || 1;
      p.vx = dir * 2.2;
      p.vy = -FEEL.fallGravity * p.fallDur;
      p.vr = -dir * 4;
      sfx.whoosh();
      this.pop({ id: ++this.popId, kind: 'miss' });
      this.pipToTop(e, false);
      this.afterLanding(e);
      return;
    }
    p.state = 'placed';
    p.x = p.toX;
    p.y = p.toY;
    p.rot = 0;
    p.landedAt = this.time;
    sfx.thud(e.impact);
    this.shake += e.impact * FEEL.shakeStrength;
    this.puff(p.x, p.y, e.w, e.impact);

    if (e.result === 'perfect') {
      sfx.chime(e.combo);
      this.pop({ id: ++this.popId, kind: 'perfect', combo: e.combo });
      this.burstSparks(
        p.x,
        p.y + p.h * 0.5,
        12 + Math.min(e.combo, 8) * 2,
        e.combo >= 5 ? '#7cf7ff' : '#ffd84d'
      );
      this.rings.push({
        x: p.x,
        y: p.y + 0.05,
        age: 0,
        life: 0.45,
        maxScale: 1.9 + Math.min(e.combo, 6) * 0.25,
        color: e.combo >= 5 ? '#7cf7ff' : '#ffe066',
      });
      if (e.combo >= FEEL.slowMoCombo) this.slowMoLeft = FEEL.slowMoMs;
      // Pip grabs a bolt off the new block and throws it at the alien.
      if (e.knock > 0)
        this.bolts.push({
          fromX: this.pip.x,
          fromY: this.pip.y - 0.4,
          at: this.time,
          knock: e.pushBack,
          hit: false,
        });
    }
    if (e.toppled.length) this.topple(e.toppled, e.toppleDir);
    else if (e.bump) this.pop({ id: ++this.popId, kind: 'bump' });
    this.pipToTop(e, e.result === 'perfect');
    this.afterLanding(e);
  }

  private afterLanding(e: DropEvent) {
    // The rush: the alien just got faster. Say so, loudly.
    if (e.levelUp && e.outcome === 'running') {
      this.pop({ id: ++this.popId, kind: 'speed', level: e.level });
      sfx.sting(this.chaser);
      this.shake += 0.2;
    }
    this.emitHud();
    if (e.outcome !== 'running') this.end();
  }

  private end() {
    if (this.endSent) return;
    this.endSent = true;
    this.endedAt = performance.now();
    const p = this.pip;
    p.state = 'caught';
    p.since = this.time;
    p.toY = p.y;
    sfx.caught();
    this.shake += 0.4;
    this.emitHud();
  }

  /** Lost blocks: the alien jumps closer now. */
  private lunge(gain: number): void {
    this.heldGain = Math.max(0, this.heldGain - gain);
    this.lungeAt = this.time;
    sfx.lunge(this.chaser);
    this.shake += 0.12;
  }

  private topple(indices: number[], dir: number): void {
    const falling = this.pieces
      .filter((p) => indices.includes(p.index))
      .sort((a, b) => a.y - b.y);
    falling.forEach((p, j) => {
      p.state = 'toppling';
      // Higher pieces swing out faster, like the top of a falling stack.
      p.vx = dir * (2.2 + j * 0.6 + Math.random() * 0.8);
      p.vy = 1 + Math.random() * 1.5;
      p.vr = -dir * (1.6 + j * 0.35 + Math.random() * 1.2);
    });
    sfx.crash(indices.length);
    this.shake += FEEL.toppleShake * Math.min(1.5, 0.5 + indices.length * 0.2);
    this.pop({ id: ++this.popId, kind: 'topple', count: indices.length });
  }

  private puff(x: number, y: number, w: number, impact: number): void {
    const n = Math.round(FEEL.dustCount * (0.5 + impact));
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      this.dust.push({
        x: x + side * (w / 2) * (0.7 + Math.random() * 0.3),
        y: y + 0.05,
        vx: side * (1.2 + Math.random() * 2.2) * (0.6 + impact),
        vy: 0.4 + Math.random() * 1.2,
        age: 0,
        life: 0.45 + Math.random() * 0.4,
        size: 0.1 + Math.random() * 0.14,
        g: 3,
      });
    }
  }

  private burstSparks(
    x: number,
    y: number,
    count: number,
    color: string
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 2.2 + Math.random() * 3.8;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 1.2,
        age: 0,
        life: 0.35 + Math.random() * 0.3,
        size: 0.08 + Math.random() * 0.08,
        g: 6,
        color,
      });
    }
  }

  private pop(p: Pop): void {
    this.on.onPop(p);
  }

  private emitPieces(): void {
    this.on.onPieces(
      this.pieces.map((p) => ({ index: p.index, w: p.w, h: p.h }))
    );
  }

  private emitHud(): void {
    this.on.onHud(this.hud());
  }

  /** The current HUD values. */
  hud(): Hud {
    const t = this.tower;
    return {
      score: t.score,
      height: t.height,
      bonus: t.bonus,
      combo: t.combo,
      dropped: t.dropped,
      lean: t.lean,
      outcome: t.outcome,
      level: t.level,
    };
  }

  /** The first alien's sting, when the run starts. */
  start(): void {
    this.alienAt = this.time;
    sfx.sting(this.chaser);
    this.on.onSting?.(this.chaser);
  }
}

/** Move particles; drag slows dust, `g` is per particle. */
const stepParticles = (list: Particle[], dt: number, drag: number) => {
  for (const d of list) {
    d.age += dt;
    d.vy -= d.g * dt;
    if (drag) d.vx *= 1 - Math.min(1, dt * drag);
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  for (let i = list.length - 1; i >= 0; i--)
    if (list[i]!.age >= list[i]!.life) list.splice(i, 1);
};
