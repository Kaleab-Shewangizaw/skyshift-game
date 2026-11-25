import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import type { Placement, Pose } from '../api.ts';
import { PIECE_COUNT, type DayConfig } from './config.ts';
import { PIECES, maxExtent, outline } from './pieces.ts';

// Tall Order physics. One code path for the client (played live, one fixed
// step at a time) and the server (replaying the submitted placements).
//
// Determinism rules:
// - Rapier's deterministic WASM build does all the physics maths.
// - The only JS maths that feeds back into the sim is +, -, *, / and
//   Math.round/sqrt, which are exact IEEE everywhere. No Math.sin/cos here
//   (engines may differ in the last bit): see `sincos` below.
// - Nothing depends on wall-clock time: a drop happens on the first step
//   boundary where the tower has settled, both live and in replay.

export const DT = 1 / 60;
/** A drop can't be followed by the next one sooner than this. */
const MIN_SETTLE_STEPS = 40;
/** Give up waiting for a wobbly tower after this long. */
const MAX_SETTLE_STEPS = 240;
/** After the last piece settles, the tower must stand this long. */
export const FINAL_STEPS = 180;
/** Pieces below this are gone for good. */
const KILL_Y = -12;
/** Pieces whose centre is below this aren't on the tower. */
const ON_TOWER_Y = -1;
const SETTLED_LIN = 0.08;
const SETTLED_ANG = 0.15;
/** Drop height above the current top of the tower. */
const SPAWN_GAP = 2.2;
const PLATFORM_HY = 0.25;
const SEESAW_LIMIT = 0.3;
const SEESAW_SPRING = 90;
const SEESAW_DAMPING = 25;

let ready: Promise<void> | null = null;
/** Load the physics WASM once. */
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

/** sin and cos from +, -, *, / only, so every JS engine agrees bit for bit. */
export const sincos = (a: number): [number, number] => {
  const half = Math.PI / 2;
  const k = Math.round(a / half);
  const r = a - k * half;
  const r2 = r * r;
  const s =
    r *
    (1 -
      (r2 / 6) *
        (1 - (r2 / 20) * (1 - (r2 / 42) * (1 - (r2 / 72) * (1 - r2 / 110)))));
  const c =
    1 -
    (r2 / 2) *
      (1 - (r2 / 12) * (1 - (r2 / 30) * (1 - (r2 / 56) * (1 - r2 / 90))));
  switch (((k % 4) + 4) % 4) {
    case 0:
      return [s, c];
    case 1:
      return [c, -s];
    case 2:
      return [-s, -c];
    default:
      return [-c, s];
  }
};

type Live = { kind: number; body: RAPIER.RigidBody; gone: boolean };

export type Phase = 'aim' | 'settling' | 'final' | 'done';

export class TowerSim {
  readonly config: DayConfig;
  readonly world: RAPIER.World;
  readonly platform: RAPIER.RigidBody;
  readonly pieces: Live[] = [];
  phase: Phase = 'aim';
  /** Steps since the last drop (or since the final countdown began). */
  private since = 0;
  /** Total fixed steps taken. */
  steps = 0;

  constructor(config: DayConfig) {
    this.config = config;
    const world = new RAPIER.World({ x: config.wind, y: config.gravity });
    world.timestep = DT;
    this.world = world;

    const plat = RAPIER.ColliderDesc.cuboid(config.platformHalf, PLATFORM_HY)
      .setFriction(config.friction)
      .setRestitution(0);
    if (config.twist === 'seesaw') {
      // A plank on a hinge under its middle.
      const pivot = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, -PLATFORM_HY)
      );
      this.platform = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, -PLATFORM_HY)
          .setAngularDamping(3)
          .setCanSleep(false)
      );
      world.createCollider(plat.setDensity(2), this.platform);
      const joint = world.createImpulseJoint(
        RAPIER.JointData.revolute({ x: 0, y: 0 }, { x: 0, y: 0 }),
        pivot,
        this.platform,
        true
      );
      if (joint instanceof RAPIER.UnitImpulseJoint) {
        joint.setLimits(-SEESAW_LIMIT, SEESAW_LIMIT);
        // A spring pulls it back level, so it tips under uneven weight but
        // a balanced tower can recover.
        joint.configureMotorPosition(0, SEESAW_SPRING, SEESAW_DAMPING);
      }
    } else {
      this.platform = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, -PLATFORM_HY)
      );
      world.createCollider(plat, this.platform);
    }
  }

  get dropped(): number {
    return this.pieces.length;
  }

  /** Kind of the piece that would drop next, or null when all are used. */
  get nextKind(): number | null {
    return this.config.pieces[this.pieces.length] ?? null;
  }

  /** Top of the tower (pieces still on it), metres above the platform. */
  towerTop(): number {
    let top = 0;
    for (const p of this.pieces) {
      if (p.gone) continue;
      const t = p.body.translation();
      if (t.y < ON_TOWER_Y) continue;
      top = Math.max(top, pieceTop(p.kind, t.y, p.body.rotation()));
    }
    return top;
  }

  /** Where the next piece is held before it drops. */
  spawnY(): number {
    return this.towerTop() + SPAWN_GAP;
  }

  onTower(): number {
    return this.pieces.filter(
      (p) => !p.gone && p.body.translation().y >= ON_TOWER_Y
    ).length;
  }

  /** Release the next piece. Only valid in the aim phase. */
  drop(p: Placement): void {
    const kind = this.nextKind;
    if (this.phase !== 'aim' || kind === null) return;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, this.spawnY())
        .setRotation(p.rot * (Math.PI / 2))
        .setCanSleep(false)
        .setAngularDamping(kind === 6 ? 0.1 : 0.4)
    );
    for (const desc of colliders(kind)) {
      desc
        .setDensity(this.config.density)
        .setFriction(
          kind === 6 ? this.config.friction * 0.75 : this.config.friction
        )
        .setRestitution(kind === 6 ? 0.35 : 0.02);
      this.world.createCollider(desc, body);
    }
    this.pieces.push({ kind, body, gone: false });
    this.phase = 'settling';
    this.since = 0;
  }

  private settled(): boolean {
    for (const p of this.pieces) {
      if (p.gone || p.body.translation().y < ON_TOWER_Y) continue;
      const v = p.body.linvel();
      if (v.x * v.x + v.y * v.y > SETTLED_LIN * SETTLED_LIN) return false;
      if (Math.abs(p.body.angvel()) > SETTLED_ANG) return false;
    }
    if (this.config.twist === 'seesaw')
      return Math.abs(this.platform.angvel()) < SETTLED_ANG;
    return true;
  }

  /** One fixed step. Does nothing while aiming or when done. */
  step(): void {
    if (this.phase === 'aim' || this.phase === 'done') return;
    this.world.step();
    this.steps++;
    this.since++;
    for (const p of this.pieces)
      if (!p.gone && p.body.translation().y < KILL_Y) {
        this.world.removeRigidBody(p.body);
        p.gone = true;
      }
    if (this.phase === 'settling') {
      const calm = this.since >= MIN_SETTLE_STEPS && this.settled();
      if (calm || this.since >= MAX_SETTLE_STEPS) {
        this.since = 0;
        this.phase =
          this.dropped >= this.config.pieces.length ? 'final' : 'aim';
      }
    } else if (this.since >= FINAL_STEPS) this.phase = 'done';
  }

  /** Start the final countdown early (fewer than all pieces dropped). */
  finish(): void {
    if (this.phase !== 'aim') return;
    this.phase = 'final';
    this.since = 0;
  }

  /** Settled pieces still on the tower, for ghost silhouettes. */
  poses(): Pose[] {
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return this.pieces
      .filter((p) => !p.gone && p.body.translation().y >= ON_TOWER_Y)
      .map((p) => {
        const t = p.body.translation();
        return { kind: p.kind, x: r(t.x), y: r(t.y), a: r(p.body.rotation()) };
      });
  }

  free(): void {
    this.world.free();
  }
}

/** Highest point of a piece at this pose. */
export const pieceTop = (kind: number, y: number, a: number) => {
  const [s, c] = sincos(a);
  const { pts, pad } = outline(kind);
  let top = -Infinity;
  for (const [px, py] of pts) top = Math.max(top, y + px * s + py * c);
  return top + pad;
};

const colliders = (kind: number): RAPIER.ColliderDesc[] => {
  const out: RAPIER.ColliderDesc[] = [];
  for (const part of PIECES[kind]?.parts ?? []) {
    if (part.type === 'box')
      out.push(
        RAPIER.ColliderDesc.cuboid(part.hx, part.hy).setTranslation(
          part.cx,
          part.cy
        )
      );
    else if (part.type === 'round')
      out.push(RAPIER.ColliderDesc.roundCuboid(part.hx, part.hy, part.r));
    else if (part.type === 'ball') out.push(RAPIER.ColliderDesc.ball(part.r));
    else {
      const hull = RAPIER.ColliderDesc.convexHull(
        new Float32Array(part.pts.flatMap(([px, py]) => [px, py]))
      );
      if (hull) out.push(hull);
    }
  }
  return out;
};

export type TowerResult = {
  /** Metres, one decimal. */
  height: number;
  /** Exact height, for ranking. */
  rawHeight: number;
  onTower: number;
  dropped: number;
  poses: Pose[];
};

export const measure = (sim: TowerSim): TowerResult => {
  const rawHeight = sim.towerTop();
  return {
    height: Math.round(rawHeight * 10) / 10,
    rawHeight,
    onTower: sim.onTower(),
    dropped: sim.dropped,
    poses: sim.poses(),
  };
};

/** Replay a full run. Call `initPhysics()` first. */
export const replay = (
  config: DayConfig,
  placements: readonly Placement[]
): TowerResult => {
  const sim = new TowerSim(config);
  try {
    for (const p of placements.slice(0, PIECE_COUNT)) {
      while (sim.phase !== 'aim') sim.step();
      sim.drop(p);
    }
    // Ended early (fewer placements): the countdown still applies.
    while (sim.phase === 'settling') sim.step();
    sim.finish();
    while (sim.phase !== 'done') sim.step();
    return measure(sim);
  } finally {
    sim.free();
  }
};

/** The tallest a tower of these pieces could possibly be (sanity check). */
export const maxPossibleHeight = (config: DayConfig, dropped: number): number =>
  config.pieces.slice(0, dropped).reduce((s, k) => s + maxExtent(k), 0);
