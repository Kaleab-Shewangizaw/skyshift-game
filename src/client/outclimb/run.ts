import type { Chaser, DayConfig } from '../../shared/outclimb/daily';
import { Tower, type DropEvent, type Outcome } from '../../shared/outclimb/sim';
import { FEEL, SIM } from '../../shared/outclimb/tuning';
import { sfx } from '../lib/sfx';
import { junkKind, standOn } from './junkKinds';
import { CATCH_WORD, GRAB_S, pipCatch, type CatchAnchor } from './catchScene';
import {
  MOVES,
  funMove,
  isFun,
  movePose,
  perfectMove,
  swingPoint,
  type MoveKind,
} from './moves';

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

/** A PERFECT's move on its way to the alien (see moves.ts). */
export type Attack = {
  kind: MoveKind;
  fromX: number;
  fromY: number;
  /** Run time launched, s. */
  at: number;
  /** Knockback held back until it hits, metres. */
  knock: number;
  hit: boolean;
};

export type PipState =
  | 'stand'
  | 'duck'
  | 'hang'
  | 'climb'
  | 'mantle'
  | 'fall'
  | 'cheer'
  | 'grapple'
  | 'kick'
  | 'dive'
  | 'caught';

/**
 * Pip, the climber. Purely visual: the sim only knows the pile height.
 *
 * Pip waits standing on top of the pile, near its right edge. When a piece
 * is dropped, Pip hops off the edge and hangs on the side, out of its way.
 * When it lands, Pip climbs hand over hand up its side, then mantles over
 * the top and stands up on it, ready for the next one.
 */
export type Pip = {
  state: PipState;
  /** Pip's height in the chase: the pile top Pip is on, metres. */
  y: number;
  /** Where Pip's feet are drawn, and how far toward the camera. */
  x: number;
  feet: number;
  z: number;
  /** Run time the current state began, s. */
  since: number;
  /** Seconds of the current move, and where it started. */
  dur: number;
  fromX: number;
  fromFeet: number;
  fromZ: number;
  /** Run time of the last landing, s (for a bounce). */
  landedAt: number;
  /** A PERFECT is waiting for Pip to be back on top before the cheer. */
  cheerNext: boolean;
  /** A grapple burst is waiting for Pip to be back on top. */
  grappleNext: boolean;
  panic: boolean;
};

/** Hanging on the side, Pip's feet are this far below the top, metres. */
const PIP_HANG = 1.15;
/** Hanging, Pip's body centre is this far out from the side, metres. */
const PIP_OUT = 0.28;
/** Standing, Pip stays this far in from the right edge, metres. */
const PIP_EDGE = 0.42;
/** Depth: on top, toward the middle; on the side, on the front corner. */
const Z_TOP = 0.1;
const Z_SIDE = 0.72;
/** DROP KICK: swinging across the front of the tower. */
const Z_SWING = 1.4;

const smooth = (k: number) => k * k * (3 - 2 * k);
/** DROP KICK: Pip holds the kick this long, then zips back up, s. */
const DIVE_HOLD_S = 0.15;
const DIVE_UP_S = 0.5;
/** From Pip's feet up to the hands holding the swing line, metres. */
const PIP_REACH = 0.95;
/** Within this fraction of the width (but not PERFECT): a "NICE!". */
const NICE_OFFSET = 0.15;

export type Pop =
  | { id: number; kind: 'perfect'; combo: number; move: string }
  | { id: number; kind: 'nice'; move: string }
  | { id: number; kind: 'grapple' }
  | { id: number; kind: 'miss'; warn: boolean }
  | { id: number; kind: 'topple'; count: number; warn: boolean }
  | { id: number; kind: 'speed'; level: number }
  | { id: number; kind: 'bump'; warn: boolean }
  | { id: number; kind: 'life'; lives: number }
  | { id: number; kind: 'saved'; lives: number }
  | { id: number; kind: 'caught'; word: string };

/** Why the alien got Pip: a bump while it was right behind, or too slow. */
export type EndCause = 'bump' | 'slow';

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
  /** Why the run ended (null while it's running). */
  cause: EndCause | null;
  /** Lives held: each one saves Pip once. */
  lives: number;
};

/**
 * The gap to the alien as drawn, from the real one, metres. Compressed so
 * the danger zone reads at a glance: once one more bump would end the run
 * (gap < SIM.hotGap) it's drawn right at Pip's heels; at 0 it has Pip.
 */
export const drawGap = (gap: number): number => {
  if (gap <= 0) return -0.4;
  if (gap <= SIM.hotGap) return -0.4 + (0.85 * gap) / SIM.hotGap;
  return 0.45 + ((gap - SIM.hotGap) * 2.15) / (SIM.leashGap - SIM.hotGap);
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
  readonly attacks: Attack[] = [];
  /** PERFECTs and NICEs so far this run, and the last move (moves.ts). */
  private perfects = 0;
  private nices = 0;
  private lastMove: MoveKind | null = null;
  /** DROP KICK swing: Pip's tilt along the line, and the hands (or null). */
  swingTilt = 0;
  swingHand: { x: number; y: number } | null = null;
  private diveSlowed = false;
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
  /** Run time of the alien's last lunge, and of the last move's hit, s. */
  lungeAt = -1;
  hitAt = -1;
  /** Run time the alien appeared, s (for a pop-in). */
  alienAt = 0;
  /** The alien is stunned (not climbing) until this sim time, ms. */
  stunUntil = 0;
  /** Jumps the sim already gave the alien, held back until the block falls. */
  private heldGain = 0;
  /** Knockback the sim already applied, held back until the move hits. */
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
  /** Run time Pip was caught, and where everyone was (the catch scene). */
  caughtAt: number | null = null;
  catchAnchor: CatchAnchor | null = null;
  private grabbed = false;
  /** realTime of the last bump and of the catch's grab (screen flashes). */
  bumpRealAt = -10;
  flashRealAt = -10;
  /** Run time of Pip's last kick (a life spent), s. */
  kickAt = -10;
  /** Lives spent that the screen has already shown. */
  private shownRescues = 0;
  private readonly on: RunListeners;

  constructor(config: DayConfig, on: RunListeners) {
    this.config = config;
    this.on = on;
    this.tower = new Tower(config);
    this.chaserY = this.tower.chaserY(0);
    this.building = { k: 0, x: 0, roof: 0, look: config.look };
    this.pip = {
      state: 'stand',
      y: 0,
      x: SIM.baseW / 2 - PIP_EDGE,
      feet: 0,
      z: Z_TOP,
      since: 0,
      dur: 0,
      fromX: 0,
      fromFeet: 0,
      fromZ: 0,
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
    this.pipDuck();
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
    // lands with the bolt; drawn by drawGap so "right behind" looks it. When
    // it gets Pip it lunges all the way up and grabs.
    const caught = this.tower.outcome === 'caught';
    const simY =
      this.tower.chaserY(this.clockMs) - this.heldGain + this.heldKnock;
    const target = this.pip.y - drawGap(caught ? 0 : this.pip.y - simY);
    // Kicked: it's sent flying down, fast.
    const kicked = this.time - this.kickAt < 0.6;
    const chase = caught
      ? FEEL.chaserEase * 1.6
      : kicked
        ? FEEL.chaserEase * 3.5
        : FEEL.chaserEase;
    this.chaserY += (target - this.chaserY) * Math.min(1, realDt * chase);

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
    this.updateAttacks();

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
    this.updateCatch();
    this.updateUrgency(realDt);

    // The alien caught Pip (it can happen between taps).
    if (!this.endSent && this.tower.checkCaught(this.clockMs)) this.end();
    // ...or reached Pip and a life saved Pip. (A bump's rescue shows when
    // the piece lands; see land().)
    const rescues = this.tower.rescues;
    while (this.shownRescues < rescues.length) {
      const r = rescues[this.shownRescues++]!;
      if (!r.bump) this.kick(r.t);
    }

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

  /** Where moves hit the alien (as drawn). */
  alienHitPoint(): { x: number; y: number } {
    return { x: this.faceAt(this.chaserY - 1, 1) + 0.3, y: this.chaserY - 0.6 };
  }

  /** Moves fly to where the alien is drawn; on a hit, the knockback shows. */
  private updateAttacks() {
    for (const a of this.attacks) {
      const info = MOVES[a.kind];
      const s = this.time - a.at;
      // The rocket leaves a smoke trail.
      if (!a.hit && a.kind === 'rocket') {
        const to = this.alienHitPoint();
        const pose = movePose(
          'rocket',
          s / info.hitS,
          { x: a.fromX, y: a.fromY },
          to
        );
        this.dust.push({
          x: pose.x,
          y: pose.y,
          vx: (Math.random() - 0.5) * 0.6,
          vy: 0.3 + Math.random() * 0.4,
          age: 0,
          life: 0.5 + Math.random() * 0.3,
          size: 0.12 + Math.random() * 0.1,
          g: -0.5,
        });
      }
      if (a.hit || s < info.hitS) continue;
      a.hit = true;
      this.heldKnock = Math.max(0, this.heldKnock - a.knock);
      // A silly throw just bounces off: no flinch.
      if (!isFun(a.kind)) this.hitAt = this.time;
      this.hitFx(a.kind);
    }
    for (let i = this.attacks.length - 1; i >= 0; i--) {
      const a = this.attacks[i]!;
      if (a.hit && this.time - a.at > MOVES[a.kind].lifeS + 0.1)
        this.attacks.splice(i, 1);
    }
  }

  /** A move lands on the alien: each its own bang. */
  private hitFx(kind: MoveKind) {
    const { x, y } = this.alienHitPoint();
    const ring = (color: string, maxScale: number, life = 0.4) =>
      this.rings.push({ x, y, age: 0, life, maxScale, color });
    switch (kind) {
      case 'wrench':
        sfx.bonk();
        this.shake += 0.1;
        this.burstSparks(x, y, 10, '#7cf7ff');
        ring('#7cf7ff', 1.8, 0.35);
        break;
      case 'slingshot':
        sfx.bonk();
        this.shake += 0.08;
        this.burstSparks(x, y, 8, '#ff6fae');
        ring('#ff6fae', 1.4, 0.3);
        break;
      case 'dropkick':
        sfx.bonk();
        sfx.thud(0.8);
        this.shake += 0.3;
        this.slowMoLeft = Math.max(this.slowMoLeft, 180);
        this.burstSparks(x, y, 16, '#ffd84d');
        ring('#ffd84d', 2.2);
        break;
      case 'wreckingball':
        sfx.crash(2);
        sfx.bonk();
        this.shake += 0.4;
        this.burstSparks(x, y, 18, '#c3a6ff');
        this.puff(x, y - 0.3, 1.2, 1);
        ring('#ffffff', 2.4, 0.45);
        break;
      case 'rocket':
        sfx.boom();
        this.shake += 0.45;
        this.slowMoLeft = Math.max(this.slowMoLeft, 220);
        this.burstSparks(x, y, 18, '#ff8a3d');
        this.burstSparks(x, y, 14, '#ffd84d');
        this.burstSparks(x, y, 10, '#ff6fae');
        ring('#ffb347', 3, 0.5);
        break;
      case 'duck':
        sfx.squeak();
        this.burstSparks(x, y, 6, '#ffd166');
        break;
      case 'pie':
        sfx.splat();
        this.burstSparks(x, y, 14, '#fff4dc');
        this.burstSparks(x, y, 4, '#ff6fae');
        break;
      case 'plane':
        sfx.hop();
        this.burstSparks(x, y + 0.3, 4, '#ffffff');
        break;
      case 'balloon':
        sfx.splat();
        this.burstSparks(x, y, 16, '#7cf7ff');
        ring('#7cf7ff', 1.4, 0.3);
        break;
      case 'anvil':
        sfx.clang();
        this.shake += 0.4;
        this.burstSparks(x, y + 0.3, 14, '#ffffff');
        ring('#ffffff', 2, 0.4);
        break;
    }
  }

  /** Danger, heartbeat and growls: the chase you can hear. */
  private updateUrgency(realDt: number) {
    this.realTime += realDt;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    let target = 0;
    if (!this.tower.finished) {
      const gap = this.realGap();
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

  /** Height of the pile's top, as drawn. */
  private topY(): number {
    const top = this.visibleTop();
    return top ? top.y + top.h : this.roofY;
  }

  /** Where Pip stands on top of the pile (on its top piece's surface). */
  private standSpot(): { x: number; feet: number; z: number } {
    const top = this.visibleTop();
    if (!top) {
      const y = this.roofY;
      return { x: this.faceAt(y - 0.05, 1) - PIP_EDGE, feet: y, z: Z_TOP };
    }
    const on = standOn(junkKind(top.index), top.w, top.h);
    return {
      x: top.x + on.dx + this.swayAt(top.y + top.h),
      feet: top.y + on.feet,
      z: on.z,
    };
  }

  /** Where Pip hangs on the pile's right side. */
  private hangSpot(): { x: number; feet: number; z: number } {
    const y = this.topY();
    return {
      x: this.faceAt(y - 0.4, 1) + PIP_OUT,
      feet: y - PIP_HANG,
      z: Z_SIDE,
    };
  }

  private pipBegin(state: PipState, dur: number) {
    const p = this.pip;
    if (state !== 'dive') this.swingHand = null;
    p.state = state;
    p.since = this.time;
    p.dur = dur;
    p.fromX = p.x;
    p.fromFeet = p.feet;
    p.fromZ = p.z;
  }

  /** A piece is coming: hop off the edge and hang on the side. */
  private pipDuck() {
    const s = this.pip.state;
    if (
      s === 'stand' ||
      s === 'cheer' ||
      s === 'mantle' ||
      s === 'grapple' ||
      s === 'dive'
    )
      this.pipBegin('duck', FEEL.pipDuckMs / 1000);
  }

  /** A piece landed (or fell off): climb onto the new top. */
  private pipToTop(e: DropEvent, perfect: boolean) {
    const p = this.pip;
    if (p.state === 'caught') return;
    p.cheerNext = perfect;
    p.grappleNext = e.grapple;
    if (e.height < p.y - 0.2) {
      // The pile went from under Pip: drop, and catch the new edge.
      this.pipBegin('fall', 0);
    } else if (e.height > p.y + 0.01) {
      // Hand over hand up the side of the new piece.
      this.pipBegin('climb', FEEL.pipClimbMs / 1000);
      sfx.hop();
    } else this.pipBegin('mantle', FEEL.pipMantleMs / 1000);
  }

  private updatePip(dt: number) {
    const p = this.pip;
    const t = this.time - p.since;
    const k = p.dur > 0 ? Math.min(1, t / p.dur) : 1;
    const top = this.topY();
    const put = (q: { x: number; feet: number; z: number }) => {
      p.x = q.x;
      p.feet = q.feet;
      p.z = q.z;
    };
    switch (p.state) {
      case 'stand':
      case 'cheer':
        put(this.standSpot());
        if (p.state === 'cheer' && t > 0.6) p.state = 'stand';
        break;
      case 'hang':
        put(this.hangSpot());
        break;
      case 'duck': {
        // A quick hop off the edge, then down onto the side.
        const to = this.hangSpot();
        const e = smooth(k);
        p.x = p.fromX + (to.x - p.fromX) * e;
        p.feet =
          p.fromFeet +
          (to.feet - p.fromFeet) * e +
          Math.sin(k * Math.PI) * 0.18;
        p.z = p.fromZ + (to.z - p.fromZ) * e;
        if (k >= 1) p.state = 'hang';
        break;
      }
      case 'climb': {
        const to = this.hangSpot();
        p.feet = p.fromFeet + (to.feet - p.fromFeet) * (1 - (1 - k) ** 2);
        p.x = this.faceAt(p.feet + PIP_HANG - 0.4, 1) + PIP_OUT;
        p.z = Z_SIDE;
        if (k >= 1) this.pipBegin('mantle', FEEL.pipMantleMs / 1000);
        break;
      }
      case 'mantle': {
        // Pull up over the edge, then step in and stand.
        const to = this.standSpot();
        const up = smooth(Math.min(1, k / 0.6));
        const step = smooth(Math.max(0, (k - 0.35) / 0.65));
        p.feet = p.fromFeet + (to.feet - p.fromFeet) * up;
        p.x = p.fromX + (to.x - p.fromX) * step;
        p.z = p.fromZ + (to.z - p.fromZ) * step;
        if (k >= 1) this.pipLand();
        break;
      }
      case 'fall': {
        const to = this.hangSpot();
        p.feet -= PIP_FALL_G * t * dt;
        p.x += (to.x - p.x) * Math.min(1, dt * 10);
        p.z = Z_SIDE;
        if (p.feet <= to.feet) {
          p.feet = to.feet;
          p.landedAt = this.time;
          this.pipBegin('mantle', FEEL.pipMantleMs / 1000);
        }
        break;
      }
      case 'grapple': {
        // Zoom up on the grapple line, then drop back onto the top.
        put(this.standSpot());
        const upS = FEEL.grappleUpMs / 1000;
        const downS = FEEL.grappleDownMs / 1000;
        if (t < upS)
          p.feet += FEEL.grappleRise * Math.sin((t / upS) * (Math.PI / 2));
        else if (t < upS + downS) {
          const d = (t - upS) / downS;
          p.feet += FEEL.grappleRise * (1 - d * d);
        } else this.pipLand();
        break;
      }
      case 'dive': {
        // DROP KICK: Pip shoots a line up to the crane's boom tip, swings
        // out in a wide arc and in feet first at the alien (slow motion
        // just before the hit), holds the kick, then swings back up.
        const h = this.hook();
        const pivot = { x: h.pivotX, y: h.pivotY };
        const hitS = MOVES.dropkick.hitS;
        const hit = this.alienHitPoint();
        const kickAt = { x: hit.x + 0.5, y: hit.y - 0.2 };
        let at: { x: number; y: number; angle: number };
        if (t < hitS) {
          at = swingPoint(
            t / hitS,
            pivot,
            { x: p.fromX, y: p.fromFeet },
            kickAt,
            -0.6
          );
          if (!this.diveSlowed && t > hitS * 0.5) {
            this.diveSlowed = true;
            this.slowMoLeft = Math.max(this.slowMoLeft, 700);
          }
        } else if (t < hitS + DIVE_HOLD_S)
          at = swingPoint(1, pivot, kickAt, kickAt, 0);
        else {
          const u = Math.min(1, (t - hitS - DIVE_HOLD_S) / DIVE_UP_S);
          const hang = this.hangSpot();
          at = swingPoint(u, pivot, kickAt, { x: hang.x, y: hang.feet }, -0.2);
        }
        p.x = at.x;
        p.feet = at.y;
        // In front of the tower while it swings across it.
        p.z = Z_SWING;
        this.swingTilt = at.angle;
        // Pip's hands, up the line from the feet.
        this.swingHand = {
          x: at.x - PIP_REACH * Math.sin(at.angle),
          y: at.y + PIP_REACH * Math.cos(at.angle),
        };
        if (t >= hitS + DIVE_HOLD_S + DIVE_UP_S) {
          this.swingHand = null;
          this.pipBegin('mantle', FEEL.pipMantleMs / 1000);
        }
        break;
      }
      case 'kick':
        // Pip stays put and kicks; then back on top.
        if (k >= 1) {
          const to = this.standSpot();
          if (Math.abs(p.feet - to.feet) < 0.05) p.state = 'stand';
          else this.pipBegin('mantle', FEEL.pipMantleMs / 1000);
        }
        break;
      case 'caught':
        // The catch scene moves Pip (see catchScene.ts).
        break;
    }
    // Pip's height in the chase: the top Pip is on (or falling to).
    p.y = p.state === 'fall' ? Math.min(top, p.feet + PIP_HANG) : top;
    p.panic =
      p.state === 'caught' ||
      Math.abs(this.tower.lean) > FEEL.leanWarn ||
      this.realGap() < FEEL.pipPanicGap;
  }

  /** Back on top: stand, cheer, or set off a grapple burst. */
  private pipLand() {
    const p = this.pip;
    p.landedAt = this.time;
    p.since = this.time;
    if (p.grappleNext) {
      p.grappleNext = false;
      p.state = 'grapple';
      sfx.grapple();
      this.shake += 0.3;
      this.burstSparks(p.x, p.feet, 16, '#7cf7ff');
      this.rings.push({
        x: p.x,
        y: p.feet,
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
    } else p.state = 'stand';
  }

  // ---------------------------------------------------------------------

  private land(p: VisPiece): void {
    const e = p.event;
    p.fallT = p.fallDur;
    if (e.gain > 0) this.lunge(e.gain);
    // A bump while the run goes on: a jolt you feel (flash, punch, slow-mo).
    if (e.bump && e.outcome === 'running') {
      this.bumpRealAt = this.realTime;
      this.shake += 0.45;
      this.slowMoLeft = Math.max(this.slowMoLeft, 240);
      sfx.thud(1);
    }
    if (e.result === 'miss') {
      p.state = 'missed';
      const dir = Math.sign(e.offset) || 1;
      p.vx = dir * 2.2;
      p.vy = -FEEL.fallGravity * p.fallDur;
      p.vr = -dir * 4;
      sfx.whoosh();
      this.pop({
        id: ++this.popId,
        kind: 'miss',
        warn: e.outcome === 'running',
      });
      this.pipToTop(e, false);
      if (e.rescued) this.kick(e.t);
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

    // Pip fights back: a different move every PERFECT, something silly on
    // a NICE (moves.ts).
    let move: MoveKind | null = null;
    if (e.result === 'perfect') {
      sfx.chime(e.combo);
      if (e.knock > 0) {
        move = perfectMove(++this.perfects, e.combo, this.lastMove);
        this.lastMove = move;
      }
      if (e.lifeGained) {
        this.pop({ id: ++this.popId, kind: 'life', lives: e.lives });
        sfx.life();
      } else
        this.pop({
          id: ++this.popId,
          kind: 'perfect',
          combo: e.combo,
          move: move ? MOVES[move].label : '',
        });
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
    } else if (
      e.result === 'land' &&
      !e.bump &&
      Math.abs(e.offset) < NICE_OFFSET * e.w
    ) {
      move = this.config.chaser ? funMove(++this.nices) : null;
      this.pop({
        id: ++this.popId,
        kind: 'nice',
        move: move ? MOVES[move].label : '',
      });
    }
    if (move) {
      this.attacks.push({
        kind: move,
        fromX: this.pip.x,
        fromY: this.pip.feet + 0.8,
        at: this.time,
        knock: e.pushBack,
        hit: false,
      });
      sfx.launch(move);
    }
    if (e.toppled.length)
      this.topple(e.toppled, e.toppleDir, e.outcome === 'running');
    else if (e.bump && !e.rescued)
      this.pop({
        id: ++this.popId,
        kind: 'bump',
        warn: e.outcome === 'running',
      });
    this.pipToTop(e, e.result === 'perfect');
    // DROP KICK: Pip goes down after the alien instead of climbing at once.
    if (
      move === 'dropkick' &&
      (this.pip.state === 'climb' || this.pip.state === 'mantle')
    ) {
      sfx.grapple();
      this.diveSlowed = false;
      this.pipBegin('dive', 0);
    }
    // A life took the hit: Pip kicks the alien away.
    if (e.rescued) this.kick(e.t);
    this.afterLanding(e);
  }

  private afterLanding(e: DropEvent) {
    // The rush: the alien just got faster. Say so, loudly.
    if (e.levelUp && e.outcome === 'running') {
      // A PERFECT's pop (and its move) matters more: the pill says it too.
      if (e.result !== 'perfect')
        this.pop({ id: ++this.popId, kind: 'speed', level: e.level });
      sfx.sting(this.chaser);
      this.shake += 0.2;
    }
    this.emitHud();
    if (e.outcome !== 'running') this.end();
  }

  /** The real gap to the alien (the sim's), metres. */
  private realGap(): number {
    const t = this.tower;
    return t.finished ? 0 : t.height - t.chaserY(this.clockMs);
  }

  /** Why the run ended: the last drop was a bump that ended it, or not. */
  private cause(): EndCause | null {
    const t = this.tower;
    if (t.outcome !== 'caught') return null;
    const last = t.events.at(-1);
    return last && last.bump && last.t === t.endT ? 'bump' : 'slow';
  }

  private end() {
    if (this.endSent) return;
    this.endSent = true;
    this.endedAt = performance.now();
    const p = this.pip;
    p.state = 'caught';
    p.since = this.time;
    p.fromFeet = p.feet;
    // Freeze where everyone is: the catch scene plays from here.
    this.caughtAt = this.time;
    this.catchAnchor = {
      pipX: p.x,
      pipFeet: p.feet,
      pipZ: p.z,
      alienX: this.faceAt(this.chaserY - 1.0, 1) + 0.3,
      alienY: this.chaserY - 1.35,
    };
    sfx.caught();
    this.shake += 0.4;
    this.emitHud();
  }

  /** Seconds into the catch scene (run time), or null if not caught. */
  get catchT(): number | null {
    return this.caughtAt === null ? null : this.time - this.caughtAt;
  }

  /** Where the camera looks during the catch scene: at Pip. */
  catchFocus(): { x: number; y: number } | null {
    const t = this.catchT;
    if (t === null || !this.catchAnchor) return null;
    const pose = pipCatch(this.chaser, Math.min(t, 1.3), this.catchAnchor);
    return { x: pose.x, y: pose.feet + 0.6 };
  }

  /** The grab: flash, roar, slow motion and the stamped word. */
  private updateCatch() {
    const t = this.catchT;
    if (t === null || this.grabbed || t < GRAB_S) return;
    this.grabbed = true;
    this.flashRealAt = this.realTime;
    this.shake += 0.6;
    this.slowMoLeft = 420;
    sfx.growl(this.chaser);
    sfx.crash(2);
    this.pop({
      id: ++this.popId,
      kind: 'caught',
      word: CATCH_WORD[this.chaser],
    });
  }

  /** Lost blocks: the alien jumps closer now. */
  /**
   * A life saves Pip (at sim time t, ms): Pip kicks the alien, it's sent
   * flying down and stunned, and the run goes on.
   */
  private kick(t: number): void {
    if (this.endSent) return;
    this.kickAt = this.time;
    this.hitAt = this.time;
    this.stunUntil = t + SIM.rescueStunMs;
    const p = this.pip;
    if (p.state !== 'fall') this.pipBegin('kick', 0.5);
    this.shake += 0.5;
    this.slowMoLeft = Math.max(this.slowMoLeft, 350);
    const hx = this.faceAt(this.chaserY - 1, 1) + 0.3;
    const hy = this.chaserY - 0.4;
    this.burstSparks(hx, hy, 22, '#ff6fae');
    this.rings.push({
      x: hx,
      y: hy,
      age: 0,
      life: 0.5,
      maxScale: 2.6,
      color: '#ff6fae',
    });
    sfx.bonk();
    sfx.grapple();
    this.pop({ id: ++this.popId, kind: 'saved', lives: this.tower.lives });
    this.emitHud();
  }

  private lunge(gain: number): void {
    this.heldGain = Math.max(0, this.heldGain - gain);
    this.lungeAt = this.time;
    sfx.lunge(this.chaser);
    this.shake += 0.12;
  }

  private topple(indices: number[], dir: number, warn: boolean): void {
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
    this.pop({ id: ++this.popId, kind: 'topple', count: indices.length, warn });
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
      cause: this.cause(),
      lives: t.lives,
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
