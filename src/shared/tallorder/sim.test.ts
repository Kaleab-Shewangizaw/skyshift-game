import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Placement } from '../api.ts';
import { addDays } from '../day.ts';
import { scoreInput } from '../scoring.ts';
import { PIECE_COUNT, TWISTS, dailyConfig, type DayConfig } from './config.ts';
import { KIND } from './pieces.ts';
import {
  TowerSim,
  initPhysics,
  maxPossibleHeight,
  replay,
  sincos,
} from './sim.ts';

before(async () => {
  await initPhysics();
});

const center = (c: DayConfig): Placement[] =>
  c.pieces.map((k) => ({ x: 0, rot: k === KIND.cylinder ? 1 : 0 }));

void test('daily config is deterministic and well formed', () => {
  const a = dailyConfig('2026-11-25');
  assert.deepEqual(a, dailyConfig('2026-11-25'));
  assert.notDeepEqual(a.pieces, dailyConfig('2026-11-26').pieces);
  for (let i = 0; i < 60; i++) {
    const c = dailyConfig(addDays('2026-11-25', i));
    assert.equal(c.pieces.length, PIECE_COUNT);
    assert.ok(c.pieces[0] !== KIND.ball && c.pieces[0] !== KIND.wedge);
    assert.ok(c.pieces.filter((k) => k === KIND.ball).length <= 2);
  }
});

void test('every twist shows up once per 6-day cycle, never twice in a row', () => {
  const seen = new Set<string>();
  let prev = '';
  // Day 6 (2026-11-30) starts a cycle.
  for (let i = 0; i < 6; i++) {
    const t = dailyConfig(addDays('2026-11-30', i)).twist;
    assert.notEqual(t, prev);
    seen.add(t);
    prev = t;
  }
  assert.equal(seen.size, TWISTS.length);
});

void test('sincos matches Math.sin/cos closely', () => {
  for (let a = -10; a <= 10; a += 0.137) {
    const [s, c] = sincos(a);
    assert.ok(Math.abs(s - Math.sin(a)) < 1e-9, `sin ${a}`);
    assert.ok(Math.abs(c - Math.cos(a)) < 1e-9, `cos ${a}`);
  }
});

void test('replay is deterministic for every twist', () => {
  for (let i = 0; i < 6; i++) {
    const c = dailyConfig(addDays('2026-11-25', i));
    const pl = center(c);
    const a = replay(c, pl);
    const b = replay(c, pl);
    assert.equal(a.rawHeight, b.rawHeight, c.twist);
    assert.deepEqual(a.poses, b.poses, c.twist);
    assert.equal(a.dropped, PIECE_COUNT);
    assert.ok(a.rawHeight <= maxPossibleHeight(c, PIECE_COUNT));
  }
});

void test('a live, step-by-step game matches the replay', () => {
  const c = dailyConfig('2026-11-28');
  const pl = c.pieces.map((_, i) => ({
    x: i % 3 === 0 ? 0.25 : -0.1,
    rot: i % 2,
  }));
  // Live: the player queues each drop while the tower is still settling.
  const sim = new TowerSim(c);
  let queued: Placement | null = null;
  let next = 0;
  for (let guard = 0; guard < 100_000 && sim.phase !== 'done'; guard++) {
    if (queued === null && next < pl.length) queued = pl[next++]!;
    if (sim.phase === 'aim' && queued) {
      sim.drop(queued);
      queued = null;
    }
    sim.step();
  }
  const live = sim.towerTop();
  sim.free();
  assert.equal(live, replay(c, pl).rawHeight);
});

void test('pieces dropped off the platform do not count', () => {
  const c = { ...dailyConfig('2026-11-28'), twist: 'normal' as const, wind: 0 };
  const off = replay(
    c,
    c.pieces.map(() => ({ x: 3, rot: 0 }))
  );
  assert.equal(off.onTower, 0);
  assert.equal(off.height, 0);
});

void test('server scoring recomputes the height and ignores the claim', async () => {
  const dateKey = '2026-11-28';
  const placements = center(dailyConfig(dateKey));
  const r = await scoreInput(dateKey, {
    game: 'tallorder',
    placements,
    claimedHeight: 99,
  });
  assert.ok(r.ok && r.result.game === 'tallorder');
  assert.ok(r.ok && r.result.game === 'tallorder' && r.result.verified);
  assert.ok(r.ok && r.result.game === 'tallorder' && r.result.height < 30);
  const short = await scoreInput(dateKey, {
    game: 'tallorder',
    placements: placements.slice(0, 5),
    claimedHeight: 1,
  });
  assert.equal(short.ok, false);
});
