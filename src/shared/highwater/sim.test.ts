import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../rng.ts';
import { sincos } from './detmath.ts';
import { Tower, makeConfig, officialConfig, simulate } from './sim.ts';
import { SIM } from './tuning.ts';

const config = makeConfig(1234, null);

/** The earliest time (1 ms steps) the hook is within 1 cm of `x`. */
const timeFor = (tower: Tower, x: number): number => {
  const from = tower.nextDropAt;
  let best = from;
  for (let t = from; t < from + 6000; t++) {
    if (Math.abs(tower.hookX(t) - x) < 0.01) return t;
    if (Math.abs(tower.hookX(t) - x) < Math.abs(tower.hookX(best) - x))
      best = t;
  }
  return best;
};

/** Drop the next piece as close as possible to x. */
const dropAt = (tower: Tower, x: number) => {
  const e = tower.drop(timeFor(tower, x));
  assert.ok(e);
  return e;
};

void test('sincos matches Math.sin/cos closely', () => {
  for (let a = -40; a <= 40; a += 0.0917) {
    const [s, c] = sincos(a);
    assert.ok(Math.abs(s - Math.sin(a)) < 1e-9, `sin ${a}`);
    assert.ok(Math.abs(c - Math.cos(a)) < 1e-9, `cos ${a}`);
  }
});

void test('the same drop times always give the same run', () => {
  const rng = makeRng(7);
  let t = 0;
  const times = Array.from(
    { length: 25 },
    () => (t += 700 + Math.floor(rng() * 900))
  );
  const a = simulate(times, officialConfig('2026-11-26'));
  const b = simulate(times, officialConfig('2026-11-26'));
  assert.deepEqual(a, b);
  assert.equal(a.dropped, 25);
  assert.notDeepEqual(
    a.events.map((e) => e.releaseX),
    simulate(times, officialConfig('2026-11-27')).events.map((e) => e.releaseX)
  );
});

void test('the hook swings within its amplitude and never jumps at a drop', () => {
  const tower = new Tower(config);
  for (let i = 0; i < 10; i++) {
    const t = tower.nextDropAt + 333 * (i + 1);
    const before = tower.hookX(t);
    assert.ok(Math.abs(before) <= SIM.swingAmp + 1e-9);
    tower.drop(t);
    assert.ok(Math.abs(tower.hookX(t) - before) < 1e-9, `drop ${i}`);
  }
});

void test('the swing gets faster as pieces drop, down to a floor', () => {
  // Count zero crossings over 10 s, early in the run and after 60 drops.
  const crossings = (tower: Tower) => {
    const from = tower.nextDropAt;
    let n = 0;
    for (let t = from; t < from + 10_000; t += 5)
      if (Math.sign(tower.hookX(t)) !== Math.sign(tower.hookX(t + 5))) n++;
    return n;
  };
  const tower = new Tower(config);
  const early = crossings(tower);
  for (let i = 0; i < 60; i++) tower.drop(tower.nextDropAt);
  const late = crossings(tower);
  assert.ok(late > early);
  assert.ok(late <= Math.ceil((2 * 10_000) / SIM.minSwingPeriodMs) + 1);
});

void test('a centred drop is PERFECT: snaps to the piece below and builds a combo', () => {
  const tower = new Tower(config);
  const first = dropAt(tower, 0.03);
  assert.equal(first.result, 'perfect');
  assert.equal(first.x, 0);
  assert.equal(first.combo, 1);
  const second = dropAt(tower, -0.05);
  assert.equal(second.result, 'perfect');
  assert.equal(second.x, 0);
  assert.equal(second.y, SIM.blockH);
  assert.equal(second.combo, 2);
  assert.equal(tower.bestCombo, 2);
  // Bonus: 1 then 2 combo steps.
  assert.ok(
    Math.abs(tower.score - (2 * SIM.blockH + 3 * SIM.comboBonusM)) < 1e-9
  );
});

void test('an off-centre drop lands where it is and resets the combo', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  const e = dropAt(tower, 0.5);
  assert.equal(e.result, 'land');
  assert.ok(Math.abs(e.x - 0.5) < 0.011);
  assert.ok(Math.abs(e.offset - e.x) < 1e-12);
  assert.equal(e.combo, 0);
  assert.equal(tower.stack.length, 2);
  assert.ok(e.lean > 0);
});

void test('a drop with no overlap is a miss and the piece is lost', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  // The block below is 2 wide: 2 m or more off centre doesn't touch it.
  const e = dropAt(tower, 2.3);
  assert.equal(e.result, 'miss');
  assert.equal(e.combo, 0);
  assert.equal(tower.stack.length, 1);
  assert.equal(tower.height, SIM.blockH);
});

void test('a piece hanging past the edge topples off on its own', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  // Overlaps the piece below, but its centre is past that piece's edge.
  const e = dropAt(tower, 1.5);
  assert.equal(e.result, 'land');
  assert.deepEqual(e.toppled, [1]);
  assert.equal(e.toppleDir, 1);
  assert.equal(tower.stack.length, 1);
  assert.equal(e.height, SIM.blockH);
});

void test('a leaning stack topples from the lowest level that fails', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  // Each piece 0.7 m further right: stable alone, but the load piles up.
  const events = [0.7, 1.4, 2.1].map((x) => dropAt(tower, x));
  const fell = events.find((e) => e.toppled.length > 0);
  assert.ok(fell, 'something should topple');
  assert.equal(fell.toppleDir, 1);
  // Whatever is left must stand.
  for (let k = -1; k < tower.stack.length - 1; k++) {
    const above = tower.stack.slice(k + 1);
    const m = above.reduce((s, p) => s + p.mass, 0);
    const com = above.reduce((s, p) => s + p.mass * p.x, 0) / m;
    const sup = k >= 0 ? tower.stack[k]! : { x: 0, w: SIM.baseW };
    assert.ok(Math.abs(com - sup.x) <= sup.w / 2 + 1e-9);
  }
  assert.ok(Math.abs(tower.lean) <= 1);
});

void test('lean grows as the stack drifts to one side', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  const a = dropAt(tower, 0.4);
  const b = dropAt(tower, 0.8);
  assert.ok(b.lean > a.lean && a.lean > 0);
});

void test('drops too soon after the last one wait for the next piece', () => {
  const tower = new Tower(config);
  tower.drop(100);
  const e = tower.drop(150);
  assert.equal(e?.t, 100 + SIM.dropGapMs);
});

void test('official runs stop after the official piece count', () => {
  const times = Array.from({ length: 40 }, (_, i) => i * 1000);
  const r = simulate(times, officialConfig('2026-11-26'));
  assert.equal(r.dropped, SIM.officialPieces);
});
