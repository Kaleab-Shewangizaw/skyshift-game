import { Tower, makeConfig, type DropEvent } from '../../shared/highwater/sim';
import { FEEL, SIM } from '../../shared/highwater/tuning';
import { sfx } from '../lib/sfx';

// One run's live state: the sim plus everything the player sees. Kept out of
// React (it changes every frame); the scene reads it in useFrame, and React
// only hears about drops, landings and pops through the listeners.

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
  /** Time spent on the ground after falling off, s. */
  restT: number;
  gone: boolean;
};

export type Dust = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
};

export type Pop =
  | { id: number; kind: 'perfect'; combo: number }
  | { id: number; kind: 'miss' }
  | { id: number; kind: 'topple'; count: number };

export type Hud = {
  score: number;
  height: number;
  /** Combo bonus so far, metres. */
  bonus: number;
  combo: number;
  dropped: number;
  lean: number;
  slowMo: boolean;
};

/** What React needs to mount a piece's mesh. */
export type PieceInfo = { index: number; w: number; h: number };

export type RunListeners = {
  onPieces: (pieces: PieceInfo[]) => void;
  onHud: (hud: Hud) => void;
  onPop: (pop: Pop) => void;
};

/** Where the hook's rope hangs from, above the tower top. */
const pivotAbove = () => FEEL.hookGap + FEEL.ropeLength;
/** Gap between the hook and the top of the hanging piece. */
const HANG = 0.35;
const GONE_BELOW = 14;
/** Top of the grass, metres (the base's top is 0). */
const GROUND_Y = -0.6;

export class Run {
  readonly seed: number;
  readonly tower: Tower;
  /** Run time, seconds (slows down during slow-mo). */
  time = 0;
  timeScale = 1;
  private slowMoLeft = 0;
  readonly pieces: VisPiece[] = [];
  readonly dust: Dust[] = [];
  shake = 0;
  /** Eased top of the visible tower (the crane and camera follow it). */
  craneTop = 0;
  camY = 2;
  private creakIn = 0;
  private popId = 0;
  private readonly on: RunListeners;

  constructor(
    seed: number,
    on: RunListeners,
    pieceCount: number | null = null
  ) {
    this.seed = seed;
    this.on = on;
    this.tower = new Tower(makeConfig(seed, pieceCount));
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
    const x = this.tower.hookX(Math.max(this.clockMs, 0));
    const pivotY = this.craneTop + pivotAbove();
    const L = FEEL.ropeLength;
    const y = pivotY - Math.sqrt(Math.max(0, L * L - x * x));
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

  /** Tap: release the piece on the hook. */
  drop(): boolean {
    if (!this.ready) return false;
    const h = this.hook();
    const event = this.tower.drop(this.clockMs);
    if (!event) return false;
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
      restT: 0,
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
        // Off the edge of the base: crash onto the grass and bounce.
        const offBase = Math.abs(p.x) > SIM.baseW / 2 + p.w * 0.3;
        if (offBase && p.y < GROUND_Y) {
          p.y = GROUND_Y;
          if (p.vy < -1.5) {
            if (p.vy < -6) sfx.thud(Math.min(1, -p.vy / 25));
            p.vy = -p.vy * FEEL.groundBounce;
          } else p.vy = 0;
          p.vx *= 0.6;
          p.vr *= 0.5;
          p.restT += dt;
        }
        if (p.y < this.camY - GONE_BELOW || p.restT > FEEL.debrisLife) {
          p.gone = true;
          cleanup = true;
        }
      }
    }
    if (cleanup) {
      const keep = this.pieces.filter((p) => !p.gone);
      this.pieces.length = 0;
      this.pieces.push(...keep);
      this.emitPieces();
    }

    for (const d of this.dust) {
      d.age += dt;
      d.vy -= 3 * dt;
      d.vx *= 1 - Math.min(1, dt * 3);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
    for (let i = this.dust.length - 1; i >= 0; i--)
      if (this.dust[i]!.age >= this.dust[i]!.life) this.dust.splice(i, 1);

    // Camera and crane ease toward the visible top; never snap.
    let top = 0;
    for (const p of this.pieces)
      if (p.state === 'placed') top = Math.max(top, p.y + p.h);
    const ease = 1 - Math.exp(-realDt * FEEL.cameraEase);
    this.craneTop += (top - this.craneTop) * ease;
    this.camY += (this.craneTop + FEEL.cameraAboveTop - this.camY) * ease;
    this.shake *= Math.exp(-realDt * FEEL.shakeDecay);

    // Creak while the tower leans hard.
    const lean = Math.abs(this.tower.lean);
    if (lean > FEEL.leanWarn) {
      this.creakIn -= realDt;
      if (this.creakIn <= 0) {
        sfx.creak();
        const severity = (lean - FEEL.leanWarn) / (1 - FEEL.leanWarn);
        this.creakIn = FEEL.creakEvery * (1.6 - severity) + Math.random() * 0.4;
      }
    }
  }

  private land(p: VisPiece): void {
    const e = p.event;
    p.fallT = p.fallDur;
    if (e.result === 'miss') {
      p.state = 'missed';
      const dir = Math.sign(e.offset) || 1;
      p.vx = dir * 2.2;
      p.vy = -FEEL.fallGravity * p.fallDur;
      p.vr = -dir * 4;
      sfx.whoosh();
      this.pop({ id: ++this.popId, kind: 'miss' });
      this.emitHud();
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
    this.emitHud();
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
    const t = this.tower;
    this.on.onHud({
      score: t.score,
      height: t.height,
      bonus: t.bonus,
      combo: t.combo,
      dropped: t.dropped,
      lean: t.lean,
      slowMo: this.slowMoLeft > 0,
    });
  }

  /** The current HUD values, for the first render. */
  hud(): Hud {
    const t = this.tower;
    return {
      score: t.score,
      height: t.height,
      bonus: t.bonus,
      combo: t.combo,
      dropped: t.dropped,
      lean: t.lean,
      slowMo: false,
    };
  }
}
