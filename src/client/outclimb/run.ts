import type { Chaser, DayConfig } from '../../shared/outclimb/daily';
import { Tower, type DropEvent, type Outcome } from '../../shared/outclimb/sim';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { sfx } from '../lib/sfx';

// One run's live state: the sim plus everything the player sees. Kept out of
// React (it changes every frame); the scene reads it in useFrame, and React
// only hears about drops, landings, pops, buildings and the end through the
// listeners. Everything here is in world coordinates: building k stands at
// x = buildingX(k), and heights are absolute.

export const buildingX = (k: number) => k * FEEL.buildingGap;

export type VisState = 'falling' | 'placed' | 'toppling' | 'missed';

export type VisPiece = {
  index: number;
  building: number;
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
  | 'idle'
  | 'ledge'
  | 'hop'
  | 'fall'
  | 'cheer'
  | 'grapple'
  | 'run'
  | 'leap'
  | 'caught'
  | 'escaped';

/** Pip, the climber. Purely visual: the sim only knows the tower height. */
export type Pip = {
  state: PipState;
  x: number;
  y: number;
  /** Which way Pip faces, -1 or 1. */
  face: number;
  /** Run time the current state began, s. */
  since: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** Seconds of the current move. */
  dur: number;
  /** Run time of the last landing, s (for a bounce). */
  landedAt: number;
  /** A PERFECT is waiting for Pip to land before the cheer. */
  cheerNext: boolean;
  /** A grapple burst is waiting for Pip to land. */
  grappleNext: boolean;
  panic: boolean;
};

export type Pop =
  | { id: number; kind: 'perfect'; combo: number }
  | { id: number; kind: 'grapple' }
  | { id: number; kind: 'miss' }
  | { id: number; kind: 'topple'; count: number };

export type Hud = {
  score: number;
  height: number;
  /** Combo bonus so far, metres (paid if Pip survives). */
  bonus: number;
  combo: number;
  dropped: number;
  lean: number;
  outcome: Outcome;
  /** Which building Pip is on (0-based). */
  building: number;
};

/** What React needs to mount a piece's mesh. */
export type PieceInfo = { index: number; w: number; h: number };

/** A building that's been reached: where it stands and its roof height. */
export type BuildingInfo = { k: number; x: number; roof: number; look: number };

export type RunListeners = {
  onPieces: (pieces: PieceInfo[]) => void;
  onHud: (hud: Hud) => void;
  onPop: (pop: Pop) => void;
  onBuildings?: (buildings: BuildingInfo[]) => void;
  /** A new alien arrives ("THE SWARM"). */
  onSting?: (alien: Chaser) => void;
};

/** Gap between the hook and the top of the hanging piece. */
const HANG = 0.35;
const GONE_BELOW = 14;
/** How far Pip's feet sit below the top when hanging on the ledge. */
const LEDGE_DROP = 0.55;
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
  readonly bolts: Bolt[] = [];
  readonly buildings: BuildingInfo[];
  shake = 0;
  /** Eased top of the current building's tower (crane and camera follow). */
  craneTop = 0;
  /** Eased x of the crane and camera (they move to each new building). */
  craneX = 0;
  camY = 2;
  /** The alien as drawn: eases toward the sim, so a jump reads as a lunge. */
  chaserY: number;
  /** Run time of the alien's last lunge, and of the last bolt hit, s. */
  lungeAt = -1;
  hitAt = -1;
  /** The alien is hidden during the rooftop cinematic, until its sting. */
  alienShown = true;
  /** Run time the current alien appeared, s (for a pop-in). */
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
  /** Run time a pending sting fires, s. */
  private stingAt: number | null = null;
  /** performance.now() when the run ended, or null while it's running. */
  endedAt: number | null = null;
  private readonly on: RunListeners;

  constructor(config: DayConfig, on: RunListeners) {
    this.config = config;
    this.on = on;
    this.tower = new Tower(config);
    this.chaserY = this.tower.chaserY(0);
    this.buildings = [{ k: 0, x: 0, roof: 0, look: config.buildings[0]!.look }];
    this.pip = {
      state: 'idle',
      x: 0,
      y: 0,
      face: 1,
      since: 0,
      fromX: 0,
      fromY: 0,
      toX: 0,
      toY: 0,
      dur: 0,
      landedAt: -1,
      cheerNext: false,
      grappleNext: false,
      panic: false,
    };
  }

  /** The alien on the building Pip is on now. */
  get chaser(): Chaser {
    return this.config.buildings[this.tower.building]!.chaser;
  }

  get seed(): number {
    return this.config.seed;
  }

  get clockMs(): number {
    return Math.round(this.time * 1000);
  }

  /** x of the building Pip is on. */
  get buildingX(): number {
    return buildingX(this.tower.building);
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
  hook(): { x: number; y: number; angle: number; pivotY: number } {
    const swing = this.tower.finished
      ? 0
      : this.tower.hookX(
          Math.max(this.clockMs, this.tower.nextDropAt - SIM.dropGapMs)
        );
    const pivotY = this.craneTop + FEEL.hookGap + FEEL.ropeLength;
    const L = FEEL.ropeLength;
    // After a drop, the next piece is lowered in on the rope from above.
    const lift = (1 - this.arrival) ** 2 * 3;
    const y = pivotY - Math.sqrt(Math.max(0, L * L - swing * swing)) + lift;
    return {
      x: this.craneX + swing,
      y,
      angle: Math.asin(Math.max(-1, Math.min(1, swing / L))),
      pivotY,
    };
  }

  /** Base (roof) of the building Pip is on, as drawn. */
  private get roofY(): number {
    return this.buildings[this.buildings.length - 1]!.roof;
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

  /** The top placed piece of the current building, as drawn. */
  private visibleTop(): VisPiece | null {
    let best: VisPiece | null = null;
    for (const p of this.pieces)
      if (
        p.state === 'placed' &&
        p.building === this.tower.building &&
        (!best || p.y > best.y)
      )
        best = p;
    return best;
  }

  /** Tap: release the piece on the hook. */
  drop(): boolean {
    if (!this.ready) return false;
    const h = this.hook();
    const event = this.tower.drop(this.clockMs);
    if (!event) return false;
    this.heldGain += event.gain;
    this.heldKnock += event.knock;
    if (event.knock > 0) this.stunUntil = event.stunUntil;
    const bx = buildingX(event.building);
    const fromY = h.y - HANG - event.h;
    const toY = event.baseY + event.y;
    const fall = Math.max(0.01, fromY - toY);
    this.pieces.push({
      index: event.index,
      building: event.building,
      w: event.w,
      h: event.h,
      state: 'falling',
      x: bx + event.releaseX,
      y: fromY,
      rot: -h.angle * 0.6,
      vx: 0,
      vy: 0,
      vr: 0,
      fromX: bx + event.releaseX,
      fromY,
      fromRot: -h.angle * 0.6,
      toX: bx + event.x,
      toY,
      fallT: 0,
      fallDur: Math.sqrt((2 * fall) / FEEL.fallGravity),
      event,
      landedAt: null,
      gone: false,
    });
    this.pipToLedge();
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
    if (this.alienShown)
      this.chaserY +=
        (target - this.chaserY) * Math.min(1, realDt * FEEL.chaserEase);
    else this.chaserY = target;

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
    this.updateBolts();

    // Camera and crane ease toward the current building's top; never snap.
    const top = this.visibleTop();
    const topY = top ? top.y + top.h : this.roofY;
    const ease = 1 - Math.exp(-realDt * FEEL.cameraEase);
    this.craneTop += (topY - this.craneTop) * ease;
    this.craneX += (this.buildingX - this.craneX) * ease;
    this.camY += (this.craneTop + FEEL.cameraAboveTop - this.camY) * ease;
    this.shake *= Math.exp(-realDt * FEEL.shakeDecay);

    this.updatePip(dt);
    if (this.stingAt !== null && this.time >= this.stingAt) {
      this.stingAt = null;
      this.alienShown = true;
      this.alienAt = this.time;
      sfx.sting(this.chaser);
      this.shake += 0.25;
      this.on.onSting?.(this.chaser);
    }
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
    // Quiet on the rooftops between buildings.
    if (!this.tower.finished && !this.tower.inTransition && this.alienShown) {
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

  private pipMove(state: PipState, toX: number, toY: number, dur: number) {
    const p = this.pip;
    p.state = state;
    p.since = this.time;
    p.fromX = p.x;
    p.fromY = p.y;
    p.toX = toX;
    p.toY = toY;
    p.dur = dur;
    if (toX !== p.x) p.face = toX > p.x ? 1 : -1;
  }

  private get pipBusy(): boolean {
    const s = this.pip.state;
    return s === 'caught' || s === 'escaped' || s === 'run' || s === 'leap';
  }

  /** A piece is coming: duck to the right-hand ledge, away from the alien. */
  private pipToLedge() {
    if (this.pipBusy) return;
    const top = this.visibleTop();
    const cx = top ? top.x : this.buildingX;
    const halfW = top ? top.w / 2 : SIM.baseW / 2;
    const topY = top ? top.y + top.h : this.roofY;
    this.pipMove('ledge', cx + (halfW + 0.12), topY - LEDGE_DROP, 0.14);
    this.pip.face = -1;
  }

  /** Something landed (or fell off): get Pip onto the top again. */
  private pipToTop(e: DropEvent, perfect: boolean) {
    const p = this.pip;
    if (this.pipBusy) return;
    if (e.buildingDone && e.outcome === 'running') {
      this.roofCinematic(e);
      return;
    }
    const bx = buildingX(e.building);
    const falls = e.height < p.y - 0.2;
    p.cheerNext = perfect;
    p.grappleNext = e.grapple;
    if (falls) {
      // The ground went from under Pip: slip and drop to what's left.
      this.pipMove('fall', bx + e.topX, e.height, 0);
    } else {
      this.pipMove('hop', bx + e.topX, e.height, FEEL.pipHopMs / 1000);
      sfx.hop();
    }
  }

  /**
   * The rooftop: Pip sprints to the edge and leaps to the next building.
   * The sim already moved on (a pause before the next drop, the alien
   * still); this just shows it.
   */
  private roofCinematic(e: DropEvent) {
    const k = this.tower.building;
    const roof = e.height;
    this.buildings.push({
      k,
      x: buildingX(k),
      roof: this.tower.baseY,
      look: this.config.buildings[k]!.look,
    });
    this.on.onBuildings?.([...this.buildings]);
    this.alienShown = false;
    // The old alien's pending jumps and knockback don't carry over.
    this.heldGain = 0;
    this.heldKnock = 0;
    this.bolts.length = 0;
    const edge = buildingX(e.building) + SIM.baseW / 2 - 0.1;
    this.pipMove('run', edge, roof, FEEL.roofRunMs / 1000);
    sfx.cheer();
  }

  private updatePip(dt: number) {
    const p = this.pip;
    const t = this.time - p.since;
    if (p.state === 'ledge' || p.state === 'run') {
      const k = Math.min(1, t / p.dur);
      p.x = p.fromX + (p.toX - p.fromX) * k;
      p.y = p.fromY + (p.toY - p.fromY) * k;
      if (p.state === 'run' && k >= 1) {
        // Off the edge: leap to the next roof.
        this.pipMove(
          'leap',
          this.buildingX,
          this.tower.baseY,
          FEEL.roofLeapMs / 1000
        );
        sfx.grapple();
      }
    } else if (p.state === 'hop' || p.state === 'leap') {
      const k = Math.min(1, t / p.dur);
      p.x = p.fromX + (p.toX - p.fromX) * k;
      // A quadratic arc whose peak is above the higher end.
      const apex = Math.max(p.fromY, p.toY) + (p.state === 'leap' ? 2 : 0.6);
      const ctrl = 2 * apex - (p.fromY + p.toY) / 2;
      p.y =
        (1 - k) * (1 - k) * p.fromY + 2 * (1 - k) * k * ctrl + k * k * p.toY;
      if (k >= 1) {
        const leapt = p.state === 'leap';
        this.pipLand();
        if (leapt) {
          this.stingAt = this.time + FEEL.stingDelayMs / 1000;
          p.state = 'cheer';
        }
      }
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
      p.x += (p.toX - p.x) * Math.min(1, dt * 6);
      p.y -= PIP_FALL_G * t * dt;
      if (p.y <= p.toY) {
        p.y = p.toY;
        this.pipLand();
      }
    } else if (p.state === 'cheer') {
      if (t > 0.55) p.state = 'idle';
    } else if (p.state === 'caught') {
      // Grabbed: Pip is dragged down a little.
      p.y = p.toY - Math.min(0.6, t * 0.5);
    }
    if (p.state === 'idle' || p.state === 'cheer') {
      // Stand on the top piece as it sways.
      const top = this.visibleTop();
      if (top) {
        p.x = top.x;
        p.y = top.y + top.h;
      }
    }
    p.panic =
      p.state !== 'escaped' &&
      (p.state === 'caught' ||
        (this.alienShown &&
          !this.tower.inTransition &&
          (Math.abs(this.tower.lean) > FEEL.leanWarn ||
            p.y - this.chaserY < FEEL.pipPanicGap)));
  }

  private pipLand() {
    const p = this.pip;
    p.x = p.toX;
    p.y = p.toY;
    p.landedAt = this.time;
    p.since = this.time;
    if (this.tower.outcome === 'survived') {
      p.state = 'escaped';
      return;
    }
    if (p.grappleNext) {
      // Grapple burst: zoom up, then back down onto the same spot.
      p.grappleNext = false;
      p.state = 'grapple';
      p.since = this.time;
      sfx.grapple();
      this.shake += 0.3;
      this.pop({ id: ++this.popId, kind: 'grapple' });
      return;
    }
    if (p.cheerNext) {
      p.state = 'cheer';
      p.cheerNext = false;
      sfx.cheer();
    } else p.state = 'idle';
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
      if (e.combo >= FEEL.slowMoCombo) this.slowMoLeft = FEEL.slowMoMs;
      // Pip grabs a bolt off the new block and throws it at the alien.
      if (e.knock > 0)
        this.bolts.push({
          fromX: this.pip.x,
          fromY: this.pip.y + 0.5,
          at: this.time,
          knock: e.knock,
          hit: false,
        });
    }
    if (e.toppled.length) this.topple(e.toppled, e.toppleDir);
    this.pipToTop(e, e.result === 'perfect');
    this.afterLanding(e);
  }

  private afterLanding(e: DropEvent) {
    this.emitHud();
    if (e.outcome !== 'running') this.end();
  }

  private end() {
    if (this.endSent) return;
    this.endSent = true;
    this.endedAt = performance.now();
    const p = this.pip;
    if (this.tower.outcome === 'caught') {
      p.state = 'caught';
      p.since = this.time;
      p.toY = p.y;
      sfx.caught();
      this.shake += 0.4;
    } else {
      sfx.escaped();
    }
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
      building: t.building,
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
