import type { Chaser, DayConfig } from '../../shared/outclimb/daily';
import { Tower, type DropEvent, type Outcome } from '../../shared/outclimb/sim';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { sfx } from '../lib/sfx';

// One run's live state: the sim plus everything the player sees. Kept out of
// React (it changes every frame); the scene reads it in useFrame, and React
// only hears about drops, landings, pops and the end through the listeners.

export type VisState = 'falling' | 'placed' | 'toppling' | 'missed';

export type VisPiece = {
  index: number;
  w: number;
  h: number;
  state: VisState;
  /** Centre x and bottom y, metres. */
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

export type PipState =
  'idle' | 'ledge' | 'hop' | 'fall' | 'cheer' | 'caught' | 'escaped';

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
  panic: boolean;
};

export type Pop =
  | { id: number; kind: 'perfect'; combo: number }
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
};

/** What React needs to mount a piece's mesh. */
export type PieceInfo = { index: number; w: number; h: number };

export type RunListeners = {
  onPieces: (pieces: PieceInfo[]) => void;
  onHud: (hud: Hud) => void;
  onPop: (pop: Pop) => void;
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
  shake = 0;
  /** Eased top of the visible tower (the crane and camera follow it). */
  craneTop = 0;
  camY = 2;
  /** The chaser as drawn: eases toward the sim, so a jump reads as a lunge. */
  chaserY: number;
  /** Run time of the chaser's last lunge, s. */
  lungeAt = -1;
  /** Jumps the sim already gave the chaser, held back until the block falls. */
  private heldGain = 0;
  readonly pip: Pip;
  private creakIn = 0;
  private popId = 0;
  private endSent = false;
  /** 0..1: how close the chaser (or a topple) is. Drives sound and screen. */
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
    const x = this.tower.finished
      ? 0
      : this.tower.hookX(
          Math.max(this.clockMs, this.tower.nextDropAt - SIM.dropGapMs)
        );
    const pivotY = this.craneTop + FEEL.hookGap + FEEL.ropeLength;
    const L = FEEL.ropeLength;
    // After a drop, the next piece is lowered in on the rope from above.
    const lift = (1 - this.arrival) ** 2 * 3;
    const y = pivotY - Math.sqrt(Math.max(0, L * L - x * x)) + lift;
    return { x, y, angle: Math.asin(Math.max(-1, Math.min(1, x / L))), pivotY };
  }

  /** Sideways sway at height y, from the tower's lean. */
  swayAt(y: number): number {
    const lean = Math.min(1, Math.abs(this.tower.lean));
    const top = Math.max(1, this.craneTop);
    const k = Math.min(1, Math.max(0, y / top)) ** 1.5;
    return (
      FEEL.swayAmp *
      lean *
      k *
      Math.sin((this.time * 1000 * 2 * Math.PI) / FEEL.swayPeriodMs)
    );
  }

  /** The top placed piece as drawn (for Pip's ledge). */
  private visibleTop(): VisPiece | null {
    let best: VisPiece | null = null;
    for (const p of this.pieces)
      if (p.state === 'placed' && (!best || p.y > best.y)) best = p;
    return best;
  }

  /** Tap: release the piece on the hook. */
  drop(): boolean {
    if (!this.ready) return false;
    const h = this.hook();
    const event = this.tower.drop(this.clockMs);
    if (!event) return false;
    this.heldGain += event.gain;
    const fromY = h.y - HANG - event.h;
    const fall = Math.max(0.01, fromY - event.y);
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

    // The chaser: eases after the sim so its jumps read as lunges.
    const target = this.tower.chaserY(this.clockMs) - this.heldGain;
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
        p.x = p.fromX + (p.event.x - p.fromX) * k * k;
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

    // Camera and crane ease toward the visible top; never snap.
    let top = 0;
    for (const p of this.pieces)
      if (p.state === 'placed') top = Math.max(top, p.y + p.h);
    const ease = 1 - Math.exp(-realDt * FEEL.cameraEase);
    this.craneTop += (top - this.craneTop) * ease;
    this.camY += (this.craneTop + FEEL.cameraAboveTop - this.camY) * ease;
    this.shake *= Math.exp(-realDt * FEEL.shakeDecay);

    this.updatePip(dt);
    this.updateUrgency(realDt);

    // The chaser caught Pip (it can happen between taps).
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

  /** A piece is coming: duck to the ledge, away from the chaser. */
  private pipToLedge() {
    const p = this.pip;
    if (p.state === 'caught' || p.state === 'escaped') return;
    const top = this.visibleTop();
    const cx = top ? top.x : 0;
    const halfW = top ? top.w / 2 : SIM.baseW / 2;
    const topY = top ? top.y + top.h : 0;
    // Always the right-hand ledge: the chaser climbs the left face.
    const side = 1;
    this.pipMove('ledge', cx + side * (halfW + 0.12), topY - LEDGE_DROP, 0.14);
    p.face = -side;
  }

  /** Something landed (or fell off): get Pip onto the top again. */
  private pipToTop(e: DropEvent, perfect: boolean) {
    const p = this.pip;
    if (p.state === 'caught' || p.state === 'escaped') return;
    const falls = e.height < p.y - 0.2;
    p.cheerNext = perfect;
    if (falls) {
      // The ground went from under Pip: slip and drop to what's left.
      this.pipMove('fall', e.topX, e.height, 0);
    } else {
      this.pipMove('hop', e.topX, e.height, FEEL.pipHopMs / 1000);
      sfx.hop();
    }
  }

  private updatePip(dt: number) {
    const p = this.pip;
    const t = this.time - p.since;
    if (p.state === 'ledge') {
      const k = Math.min(1, t / p.dur);
      p.x = p.fromX + (p.toX - p.fromX) * k;
      p.y = p.fromY + (p.toY - p.fromY) * k;
    } else if (p.state === 'hop') {
      const k = Math.min(1, t / p.dur);
      p.x = p.fromX + (p.toX - p.fromX) * k;
      // A quadratic arc whose peak is 0.6 m over the higher end.
      const apex = Math.max(p.fromY, p.toY) + 0.6;
      const ctrl = 2 * apex - (p.fromY + p.toY) / 2;
      p.y =
        (1 - k) * (1 - k) * p.fromY + 2 * (1 - k) * k * ctrl + k * k * p.toY;
      if (k >= 1) this.pipLand();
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
        Math.abs(this.tower.lean) > FEEL.leanWarn ||
        p.y - this.chaserY < FEEL.pipPanicGap);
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
    p.x = e.x;
    p.y = e.y;
    p.rot = 0;
    p.landedAt = this.time;
    sfx.thud(e.impact);
    this.shake += e.impact * FEEL.shakeStrength;
    this.puff(e.x, e.y, e.w, e.impact);

    if (e.result === 'perfect') {
      sfx.chime(e.combo);
      this.pop({ id: ++this.popId, kind: 'perfect', combo: e.combo });
      if (e.combo >= FEEL.slowMoCombo) this.slowMoLeft = FEEL.slowMoMs;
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

  /** Lost blocks: the chaser jumps closer now. */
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
    };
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
