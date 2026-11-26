import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../rng.ts';
import { sincos } from './detmath.ts';
import { dailyConfig, practiceConfig } from './daily.ts';
import { Tower, makeConfig, simulate } from './sim.ts';
import { SIM } from './tuning.ts';

// The swing and stacking rules, with no flood to get in the way.
const config = makeConfig(1234, null, 0);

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
  const a = simulate(times, dailyConfig('2026-11-26'));
  const b = simulate(times, dailyConfig('2026-11-26'));
  assert.deepEqual(a, b);
  assert.equal(a.dropped, 25);
  assert.notDeepEqual(
    a.events.map((e) => e.releaseX),
    simulate(times, dailyConfig('2026-11-27')).events.map((e) => e.releaseX)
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
  // Bonus: 1 then 2 combo steps, paid out only if Pip survives.
  assert.ok(Math.abs(tower.bonus - 3 * SIM.comboBonusM) < 1e-9);
  assert.equal(tower.score, 2 * SIM.blockH);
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

void test('official runs end, survived, after the official piece count', () => {
  const times = Array.from({ length: 40 }, (_, i) => i * 1000);
  const r = simulate(times, makeConfig(5, SIM.officialPieces, 0));
  assert.equal(r.dropped, SIM.officialPieces);
  assert.equal(r.outcome, 'survived');
});

// --- The flood ---

const RATE = 0.5;
const flood = () => new Tower(makeConfig(1234, null, RATE));

void test('the flood rises at its rate from its start', () => {
  const tower = flood();
  assert.equal(tower.level(0), SIM.floodStart);
  assert.ok(
    Math.abs(tower.level(4000) - (SIM.floodStart + 2 * RATE * 2)) < 1e-12
  );
});

void test('a missed piece falls in and knocks the flood back by its mass', () => {
  const tower = flood();
  dropAt(tower, 0);
  const t = timeFor(tower, 2.3);
  const before = tower.level(t);
  const e = tower.drop(t);
  assert.equal(e?.result, 'miss');
  const knock = SIM.knockPerMass * SIM.blockW * SIM.blockH;
  assert.ok(Math.abs((e?.knock ?? 0) - knock) < 1e-12);
  assert.ok(Math.abs((e?.level ?? 0) - (before - knock)) < 1e-12);
  // And it keeps rising from there.
  assert.ok(Math.abs(tower.level(t + 1000) - (before - knock + RATE)) < 1e-12);
});

void test('knockback never pushes the flood below its floor', () => {
  const tower = new Tower(makeConfig(1234, null, 0.1));
  dropAt(tower, 0);
  for (let i = 0; i < 20; i++) dropAt(tower, 2.3);
  assert.equal(tower.level(tower.nextDropAt - SIM.dropGapMs), SIM.floodFloor);
});

void test('toppled pieces knock the flood back too, more for more pieces', () => {
  const tower = new Tower(makeConfig(1234, null, 0.01));
  dropAt(tower, 0);
  const one = dropAt(tower, 1.5);
  assert.deepEqual(one.toppled, [1]);
  assert.ok(Math.abs(one.knock - SIM.knockPerMass * 1.6) < 1e-12);
  const big = new Tower(makeConfig(1234, null, 0.01));
  dropAt(big, 0);
  const e = [0.7, 1.4, 2.1]
    .map((x) => dropAt(big, x))
    .find((d) => d.toppled.length);
  assert.ok(e && e.knock > one.knock);
  assert.ok(
    Math.abs(e.knock - SIM.knockPerMass * 1.6 * e.toppled.length) < 1e-9
  );
});

void test('with no taps, the flood catches Pip on the rock', () => {
  const r = simulate([], makeConfig(1, SIM.officialPieces, RATE));
  assert.equal(r.outcome, 'caught');
  assert.equal(r.endT, (-SIM.floodStart / RATE) * 1000);
  assert.equal(r.score, 0);
});

void test('caught mid-run: later taps are ignored and no bonus is paid', () => {
  const cfg = makeConfig(1234, SIM.officialPieces, RATE);
  const tower = new Tower(cfg);
  const times = [timeFor(tower, 0)];
  tower.drop(times[0]!);
  times.push(timeFor(tower, 0));
  tower.drop(times[1]!);
  // Then wait far too long, and keep tapping.
  const late = [60_000, 61_000, 62_000];
  const r = simulate([...times, ...late], cfg);
  assert.equal(r.outcome, 'caught');
  assert.equal(r.dropped, 2);
  assert.equal(r.height, 2 * SIM.blockH);
  assert.equal(r.score, r.height);
  assert.ok(r.bestCombo === 2);
  // Caught exactly when the level reached Pip's feet.
  const after = new Tower(cfg);
  for (const t of times) after.drop(t);
  assert.equal(r.endT, after.caughtAt());
  assert.ok(Math.abs(after.level(r.endT ?? 0) - r.height) < 1e-9);
});

void test('after a topple Pip and the flood both drop, and caught is checked at once', () => {
  const tower = new Tower(makeConfig(1234, null, RATE));
  dropAt(tower, 0);
  dropAt(tower, 0.9);
  // Wait until the flood is close under Pip (1.6 m), then topple the top.
  let t = tower.caughtAt() - 1500;
  while (Math.abs(tower.hookX(t) - 1.8) > 0.02) t++;
  const before = tower.level(t);
  const e = tower.drop(t);
  assert.equal(e?.toppled.length, 2);
  assert.equal(e?.height, SIM.blockH);
  assert.ok(Math.abs((e?.level ?? 0) - (before - e!.knock)) < 1e-12);
  assert.equal(e?.outcome, e!.level >= e!.height ? 'caught' : 'running');
});

void test('surviving pays the survival and combo bonuses', () => {
  const cfg = makeConfig(1234, SIM.officialPieces, 0.05);
  const tower = new Tower(cfg);
  const times: number[] = [];
  for (let i = 0; i < SIM.officialPieces; i++) {
    const t = timeFor(tower, tower.stack.at(-1)?.x ?? 0);
    times.push(t);
    tower.drop(t);
  }
  const r = simulate(times, cfg);
  assert.equal(r.outcome, 'survived');
  assert.equal(r.bestCombo, SIM.officialPieces);
  assert.ok(
    Math.abs(r.score - (r.height + tower.bonus + SIM.survivalBonus)) < 1e-9
  );
  assert.ok(r.score > r.height + SIM.survivalBonus);
});

void test('daily chapters: deterministic, never the same threat two days running', () => {
  assert.deepEqual(dailyConfig('2026-12-01'), dailyConfig('2026-12-01'));
  let prev = '';
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0, 10);
    const c = dailyConfig(d);
    assert.notEqual(c.threat, prev, d);
    assert.equal(c.riseRate, SIM.riseRate[c.threat]);
    assert.equal(c.pieceCount, SIM.officialPieces);
    assert.ok(c.story.length > 0);
    prev = c.threat;
  }
  assert.equal(practiceConfig(7, 'lava').threat, 'lava');
  assert.equal(practiceConfig(7).pieceCount, null);
});
