import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../rng.ts';
import { sincos } from './detmath.ts';
import { dailyConfig, practiceConfig } from './daily.ts';
import { Tower, chaserSpeed, makeConfig, simulate } from './sim.ts';
import { SIM } from './tuning.ts';

// The swing and stacking rules, with no flood to get in the way.
const config = makeConfig(1234, null, null);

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
  assert.ok(a.dropped > 0);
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
  const r = simulate(times, makeConfig(5, SIM.officialPieces, null));
  assert.equal(r.dropped, SIM.officialPieces);
  assert.equal(r.outcome, 'survived');
});

// --- The chaser ---

const blob = () => new Tower(makeConfig(1234, null, 'blob'));
const BLOB = SIM.chasers.blob.rate;

void test('the blob climbs steadily from its start', () => {
  const tower = blob();
  assert.equal(tower.chaserY(0), SIM.chaserStart);
  assert.ok(
    Math.abs(tower.chaserY(4000) - (SIM.chaserStart + 4 * BLOB)) < 1e-12
  );
});

void test('a missed block lets the chaser jump one block-gain closer', () => {
  const tower = blob();
  dropAt(tower, 0);
  const t = timeFor(tower, 2.3);
  const before = tower.chaserY(t);
  const e = tower.drop(t);
  assert.equal(e?.result, 'miss');
  assert.equal(e?.gain, SIM.chaserGainPerBlock);
  assert.ok(
    Math.abs((e?.chaserY ?? 0) - (before + SIM.chaserGainPerBlock)) < 1e-12
  );
  // And it keeps climbing from there, at its (rubber-banded) speed.
  const speed = chaserSpeed(t, e!.height - e!.chaserY);
  assert.ok(
    Math.abs(tower.chaserY(t + 1000) - (e!.chaserY + BLOB * speed)) < 1e-9
  );
});

void test('toppled blocks each let it jump closer', () => {
  const tower = new Tower(makeConfig(1234, null, 'blob'));
  dropAt(tower, 0);
  // (The jump may well catch Pip on the spot: that's allowed.)
  const e = [0.7, 1.4, 2.1]
    .map((x) => tower.drop(timeFor(tower, x)))
    .find((d) => d && d.toppled.length);
  assert.ok(e);
  assert.equal(e.gain, SIM.chaserGainPerBlock * e.toppled.length);
});

void test('with no taps, the chaser catches Pip on the rock', () => {
  const r = simulate([], makeConfig(1, SIM.officialPieces, 'blob'));
  assert.equal(r.outcome, 'caught');
  // On the 10 ms grid, at the first moment it reaches the rock top.
  const exact = (-SIM.chaserStart / BLOB) * 1000;
  assert.ok(r.endT !== null && r.endT >= exact && r.endT < exact + 10);
  assert.equal(r.score, 0);
});

void test('caught mid-run: later taps are ignored and no bonus is paid', () => {
  const cfg = makeConfig(1234, SIM.officialPieces, 'blob');
  const tower = new Tower(cfg);
  const times = [timeFor(tower, 0)];
  tower.drop(times[0]!);
  times.push(timeFor(tower, 0));
  tower.drop(times[1]!);
  const late = [60_000, 61_000, 62_000];
  const r = simulate([...times, ...late], cfg);
  assert.equal(r.outcome, 'caught');
  assert.equal(r.dropped, 2);
  assert.equal(r.height, 2 * SIM.blockH);
  assert.equal(r.score, r.height);
  assert.equal(r.bestCombo, 2);
  assert.equal(r.endT, tower.caughtAt());
  assert.ok(tower.chaserY(r.endT ?? 0) >= r.height);
  assert.ok(tower.chaserY((r.endT ?? 0) - 10) < r.height);
});

void test('a mistake that brings the chaser up to Pip catches Pip at once', () => {
  const tower = blob();
  dropAt(tower, 0);
  // Wait until the chaser is less than one block-gain below Pip, then miss.
  let t = tower.caughtAt() - 2000;
  while (Math.abs(tower.hookX(t) - 2.3) > 0.03) t++;
  assert.ok(tower.height - tower.chaserY(t) < SIM.chaserGainPerBlock);
  const e = tower.drop(t);
  assert.equal(e?.result, 'miss');
  assert.equal(e?.outcome, 'caught');
  assert.equal(tower.endT, t);
});

void test('the further behind, the faster it climbs (it never falls far back)', () => {
  assert.equal(chaserSpeed(0, SIM.chaserComfort), 1);
  assert.equal(chaserSpeed(0, 0), 1);
  assert.ok(
    Math.abs(
      chaserSpeed(0, SIM.chaserComfort + 4) - (1 + 4 * SIM.chaserCatchUp)
    ) < 1e-12
  );
  // A tall, fast tower: build 12 perfect blocks as quickly as possible.
  const tower = blob();
  for (let i = 0; i < 12; i++) dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  const t = tower.nextDropAt;
  assert.ok(tower.height - tower.chaserY(t) < 6, 'the chaser kept up');
});

void test('the chase gets faster as the run goes on', () => {
  assert.ok(chaserSpeed(60_000, 0) > chaserSpeed(0, 0));
  assert.ok(
    Math.abs(chaserSpeed(60_000, 0) - (1 + SIM.chaserRampPerMin)) < 1e-12
  );
});

void test('stop tapping on a tall tower and it catches Pip within seconds', () => {
  const tower = blob();
  for (let i = 0; i < 12; i++) dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  const last = tower.nextDropAt - SIM.dropGapMs;
  assert.ok(tower.caughtAt() - last < 15_000);
});

void test('each chaser climbs in its own way', () => {
  const at = (kind: 'blob' | 'golem' | 'bats' | 'shadow', t: number) =>
    new Tower(makeConfig(1, null, kind)).chaserY(t);
  // Golem: still for most of a period, then a big leap.
  const g = SIM.chasers.golem;
  assert.equal(at('golem', 100), at('golem', g.leapEveryMs - g.leapMs - 1));
  assert.ok(at('golem', g.leapEveryMs) - at('golem', 0) > 0.6);
  // Bats: not monotonic (they flutter).
  const bats = Array.from({ length: 40 }, (_, i) => at('bats', i * 50));
  assert.ok(bats.some((y, i) => i > 0 && y < bats[i - 1]!));
  // Shadow: slow just after a drop, faster the longer you wait.
  const early = at('shadow', 500) - at('shadow', 0);
  const late = at('shadow', 6000) - at('shadow', 5500);
  assert.ok(late > early * 2);
  // A drop resets the shadow's speed-up.
  const t = new Tower(makeConfig(1, null, 'shadow'));
  t.drop(5000);
  const afterDrop = t.chaserY(5500) - t.chaserY(5000);
  assert.ok(afterDrop < late);
});

void test('caught time is the same whether found live or in a replay', () => {
  for (const kind of ['blob', 'golem', 'bats', 'shadow'] as const) {
    const cfg = makeConfig(99, SIM.officialPieces, kind);
    const live = new Tower(cfg);
    const times: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t = live.nextDropAt + 900;
      times.push(t);
      live.drop(t);
    }
    let now = times.at(-1)!;
    while (!live.checkCaught(now)) now += 16;
    assert.equal(simulate(times, cfg).endT, live.endT, kind);
  }
});

void test('surviving pays the survival and combo bonuses', () => {
  const cfg = makeConfig(1234, SIM.officialPieces, null);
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

void test('daily chapters: deterministic, never the same chaser two days running', () => {
  assert.deepEqual(dailyConfig('2026-12-01'), dailyConfig('2026-12-01'));
  let prev = '';
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0, 10);
    const c = dailyConfig(d);
    assert.notEqual(c.chaser, prev, d);
    assert.equal(c.pieceCount, SIM.officialPieces);
    assert.ok(c.story.length > 0);
    prev = c.chaser;
  }
  assert.equal(practiceConfig(7, 'bats').chaser, 'bats');
  assert.equal(practiceConfig(7).pieceCount, null);
});
