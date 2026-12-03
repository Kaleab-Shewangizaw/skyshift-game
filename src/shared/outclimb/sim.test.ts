import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../rng.ts';
import { sincos } from './detmath.ts';
import { dailyConfig, practiceConfig } from './daily.ts';
import { STAR_ACCURACY, playBot, starTargets } from './bots.ts';
import {
  Tower,
  makeConfig,
  perfectKnock,
  rushLevel,
  rushSpeed,
  simulate,
} from './sim.ts';
import { SIM } from './tuning.ts';

// The swing and stacking rules, with no alien to get in the way.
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
  const a = simulate(times, dailyConfig('2026-11-26'));
  const b = simulate(times, dailyConfig('2026-11-26'));
  assert.deepEqual(a, b);
  assert.ok(a.dropped > 0);
  assert.notDeepEqual(
    a.events.map((e) => e.releaseX),
    simulate(times, dailyConfig('2026-11-27')).events.map((e) => e.releaseX)
  );
});

void test('the hook swings around the top piece, and the swing never jumps', () => {
  const tower = new Tower(config);
  for (let i = 0; i < 10; i++) {
    const t = tower.nextDropAt + 333 * (i + 1);
    const before = tower.hookX(t) - tower.swingCentre;
    assert.ok(Math.abs(before) <= SIM.swingAmp + 1e-9);
    tower.drop(t);
    // The centre moves to the new top; where it is in its swing doesn't.
    assert.equal(tower.swingCentre, tower.stack.at(-1)?.x ?? 0);
    const after = tower.hookX(t) - tower.swingCentre;
    assert.ok(Math.abs(after - before) < 1e-9, `drop ${i}`);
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
  // Bonus: 1 then 2 combo steps, on top of the height.
  assert.ok(Math.abs(tower.bonus - 3 * SIM.comboBonusM) < 1e-9);
  assert.ok(Math.abs(tower.score - (2 * SIM.blockH + tower.bonus)) < 1e-9);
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

void test('only the top of the tower can topple: lower down has settled', () => {
  const tower = new Tower(config);
  // A stack that drifts right a little every piece: over the whole tower,
  // far past what the bottom could hold (the old rule would topple it),
  // but fine within any SIM.settleWindow pieces.
  for (let i = 0; i < SIM.settleWindow + 12; i++) {
    const e = dropAt(tower, (tower.stack.at(-1)?.x ?? 0) + 0.2);
    assert.equal(e.toppled.length, 0, `drop ${i}`);
  }
  // The top is well past the roof's edge: the old rule would have toppled.
  assert.ok(tower.stack.at(-1)!.x > SIM.baseW / 2 + 1);
  assert.equal(tower.stack.length, SIM.settleWindow + 12);
});

void test('a bad drop can still topple the live top of the tower', () => {
  const tower = new Tower(config);
  for (let i = 0; i < SIM.settleWindow + 4; i++)
    dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  // Drift hard one way within the live top until it goes.
  let e = dropAt(tower, tower.stack.at(-1)!.x + 0.9);
  for (let i = 0; i < 6 && !e.toppled.length; i++)
    e = dropAt(tower, tower.stack.at(-1)!.x + 0.9);
  assert.ok(e.toppled.length > 0);
  // Never more than the live window goes.
  assert.ok(e.toppled.length <= SIM.settleWindow + 1);
});

void test('a lean is forgiven once a few pieces sit on top of it', () => {
  const tower = new Tower(config);
  dropAt(tower, 0);
  const off = dropAt(tower, 0.9);
  assert.ok(Math.abs(off.lean) > 0.5);
  let e = off;
  for (let i = 0; i < SIM.settleWindow; i++)
    e = dropAt(tower, tower.stack.at(-1)!.x);
  assert.equal(e.toppled.length, 0);
  assert.ok(Math.abs(e.lean) < 1e-9);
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

void test('runs are endless: there is no piece count to reach', () => {
  const times = Array.from({ length: 120 }, (_, i) => i * 1000);
  const r = simulate(times, makeConfig(5, null));
  assert.equal(r.dropped, 120);
  assert.equal(r.outcome, 'running');
});

void test('the rush: the alien speeds up a level every few blocks, for good', () => {
  assert.equal(rushLevel(0), 0);
  assert.equal(rushLevel(SIM.rushLevelBlocks - 1), 0);
  assert.equal(rushLevel(SIM.rushLevelBlocks), 1);
  assert.equal(rushSpeed(0), 1);
  assert.ok(
    rushSpeed(3 * SIM.rushLevelBlocks) > rushSpeed(SIM.rushLevelBlocks)
  );
  assert.equal(rushLevel(1_000_000), SIM.rushMaxLevel);
  // Drop events say when a level was reached.
  const tower = new Tower(makeConfig(3, null));
  const ups: number[] = [];
  for (let i = 0; i < 2 * SIM.rushLevelBlocks; i++) {
    const e = tower.drop(tower.nextDropAt + 300);
    if (e?.levelUp) ups.push(e.index + 1);
  }
  assert.deepEqual(ups, [SIM.rushLevelBlocks, 2 * SIM.rushLevelBlocks]);
  assert.equal(tower.level, 2);
});

// --- The chaser ---

const gloop = () => new Tower(makeConfig(1234, 'gloop'));
const GLOOP = SIM.chasers.gloop.rate;
/** The catch check's grid, ms. */
const GRID_MS = 10;

void test('the gloop climbs steadily from its start', () => {
  const tower = gloop();
  const rate = GLOOP * tower.config.speed;
  assert.equal(tower.chaserY(0), SIM.chaserStart);
  assert.ok(
    Math.abs(tower.chaserY(4000) - (SIM.chaserStart + 4 * rate)) < 1e-12
  );
});

/** Far enough off the top piece to miss it. */
const MISS = 2.3;
/** Off-centre, but it stays on (more than a third of it hangs over). */
const SLOPPY = SIM.blockW * 0.45;

void test('a piece that stays on is never a bump, however far off-centre', () => {
  const tower = gloop();
  dropAt(tower, 0);
  const e = dropAt(tower, SLOPPY);
  assert.equal(e.result, 'land');
  assert.equal(e.toppled.length, 0);
  assert.ok(!e.bump);
  assert.equal(e.gain, 0);
  assert.equal(e.combo, 0);
});

void test('a miss is a bump: the alien jumps right behind Pip', () => {
  const tower = gloop();
  dropAt(tower, 0);
  const e = dropAt(tower, MISS);
  assert.equal(e.result, 'miss');
  assert.ok(e.bump);
  assert.ok(e.gain > 0);
  assert.equal(e.outcome, 'running');
  assert.ok(Math.abs(e.height - e.chaserY - SIM.closeGap) < 1e-9);
});

void test('a topple is a bump', () => {
  const tower = gloop();
  dropAt(tower, 0);
  let e = dropAt(tower, 0.9);
  for (let i = 0; i < 4 && !e.toppled.length; i++)
    e = dropAt(tower, tower.stack.at(-1)!.x + 0.9);
  assert.ok(e.toppled.length > 0);
  assert.ok(e.bump);
});

void test('a second bump while it is right behind catches Pip on the spot', () => {
  const tower = gloop();
  dropAt(tower, 0);
  dropAt(tower, MISS);
  const e = dropAt(tower, -MISS);
  assert.ok(e.bump);
  assert.equal(e.outcome, 'caught');
  assert.equal(tower.endT, e.t);
});

void test('clean blocks get Pip out of reach again', () => {
  const tower = gloop();
  dropAt(tower, 0);
  dropAt(tower, MISS);
  // Two PERFECTs after the miss.
  for (let i = 0; i < 2; i++) dropAt(tower, tower.stack.at(-1)!.x);
  const t = tower.nextDropAt;
  assert.ok(tower.height - tower.chaserY(t) >= SIM.hotGap);
  // Now a bump is survivable.
  const e = dropAt(tower, tower.stack.at(-1)!.x + MISS);
  assert.ok(e.bump);
  assert.equal(e.outcome, 'running');
});

void test('at the end of its leash, a PERFECT pushes it back no further', () => {
  const tower = gloop();
  // The alien starts at the leash; a PERFECT can't push it past it.
  const e = dropAt(tower, 0);
  assert.equal(e.result, 'perfect');
  assert.ok(e.knock > 0);
  assert.equal(e.pushBack, 0);
});

void test('it is never further below Pip than the leash', () => {
  const tower = gloop();
  for (let i = 0; i < 15; i++) {
    const e = dropAt(tower, tower.stack.at(-1)?.x ?? 0);
    assert.ok(e.height - e.chaserY <= SIM.leashGap + 1e-9, `drop ${i}`);
  }
});

void test('a PERFECT stuns the alien and knocks it back down', () => {
  const tower = gloop();
  dropAt(tower, 0);
  dropAt(tower, MISS);
  const t = timeFor(tower, tower.stack.at(-1)!.x);
  const before = tower.chaserY(t);
  const e = tower.drop(t);
  assert.equal(e?.result, 'perfect');
  assert.equal(e?.knock, SIM.perfectKnock);
  assert.equal(e?.stunUntil, t + SIM.perfectStunMs);
  const expected = Math.max(
    before - SIM.perfectKnock,
    tower.height - SIM.leashGap
  );
  assert.ok(Math.abs(tower.chaserY(t) - expected) < 1e-9);
  // The push-back is what the knock really did.
  const unknocked = Math.max(before, tower.height - SIM.leashGap);
  assert.ok(Math.abs((e?.pushBack ?? 0) - (unknocked - expected)) < 1e-9);

  // Stunned: not climbing for the stun time, then climbing again.
  assert.equal(tower.chaserY(t + SIM.perfectStunMs - 1), tower.chaserY(t));
  assert.ok(tower.chaserY(t + SIM.perfectStunMs + 500) > tower.chaserY(t));
});

void test('knockback grows with the combo, up to a cap', () => {
  assert.equal(perfectKnock(1), SIM.perfectKnock);
  assert.equal(perfectKnock(2), SIM.perfectKnock + SIM.perfectKnockPerCombo);
  assert.equal(perfectKnock(50), SIM.perfectKnockMax);
  const tower = gloop();
  const knocks = [0, 1, 2].map(
    () => dropAt(tower, tower.stack.at(-1)?.x ?? 0).knock
  );
  assert.ok(knocks[2]! > knocks[1]! && knocks[1]! > knocks[0]!);
});

void test('with no taps, the chaser catches Pip on the rock', () => {
  const cfg = makeConfig(1, 'gloop');
  const r = simulate([], cfg);
  assert.equal(r.outcome, 'caught');
  // On the 10 ms grid, at the first moment it reaches the rock top.
  const exact = (-SIM.chaserStart / (GLOOP * cfg.speed)) * 1000;
  assert.ok(r.endT !== null && r.endT >= exact && r.endT < exact + 10);
  assert.equal(r.score, 0);
});

void test('caught mid-run: later taps are ignored; the combo bonus still counts', () => {
  const cfg = makeConfig(1234, 'gloop');
  const tower = new Tower(cfg);
  const times = [timeFor(tower, 0)];
  tower.drop(times[0]!);
  times.push(timeFor(tower, 0));
  tower.drop(times[1]!);
  const late = [600_000, 601_000, 602_000];
  const r = simulate([...times, ...late], cfg);
  assert.equal(r.outcome, 'caught');
  assert.equal(r.dropped, 2);
  assert.equal(r.height, 2 * SIM.blockH);
  assert.equal(r.bestCombo, 2);
  assert.ok(Math.abs(r.score - (r.height + tower.bonus)) < 1e-9);
  assert.ok(tower.bonus > 0);
  assert.equal(r.endT, tower.caughtAt());
  assert.ok(tower.chaserY(r.endT ?? 0) >= r.height);
  assert.ok(tower.chaserY((r.endT ?? 0) - 10) < r.height);
});

void test('stop tapping and it still comes for Pip', () => {
  const tower = gloop();
  for (let i = 0; i < 12; i++) dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  assert.ok(tower.caughtAt() < Infinity);
});

void test('each chaser climbs in its own way', () => {
  const at = (kind: 'gloop' | 'brute' | 'swarm' | 'stalker', t: number) =>
    new Tower(makeConfig(1, kind)).chaserY(t);
  // Golem: still for most of a period, then a big leap.
  const g = SIM.chasers.brute;
  assert.equal(at('brute', 100), at('brute', g.leapEveryMs - g.leapMs - 1));
  assert.ok(at('brute', g.leapEveryMs) - at('brute', 0) > 0.6);
  // Bats: not monotonic (they flutter).
  const bats = Array.from({ length: 40 }, (_, i) => at('swarm', i * 50));
  assert.ok(bats.some((y, i) => i > 0 && y < bats[i - 1]!));
  // Shadow: slow just after a drop, faster the longer you wait.
  const early = at('stalker', 500) - at('stalker', 0);
  const late = at('stalker', 6000) - at('stalker', 5500);
  assert.ok(late > early * 2);
  // A drop resets the shadow's speed-up.
  const t = new Tower(makeConfig(1, 'stalker'));
  t.drop(5000);
  const afterDrop = t.chaserY(5500) - t.chaserY(5000);
  assert.ok(afterDrop < late);
});

void test('caught time is the same whether found live or in a replay', () => {
  for (const kind of ['gloop', 'brute', 'swarm', 'stalker'] as const) {
    const cfg = makeConfig(99, kind);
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

void test('daily chapters: one alien a day, the Stalker only at weekends', () => {
  assert.deepEqual(dailyConfig('2026-12-01'), dailyConfig('2026-12-01'));
  for (let i = 0; i < 28; i++) {
    const d = new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0, 10);
    const c = dailyConfig(d);
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6) assert.notEqual(c.chaser, 'stalker', d);
    assert.ok(c.story.length > 0);
  }
  assert.equal(practiceConfig(7, 'swarm').chaser, 'swarm');
});

// --- Balance (bots tap about every 1.4 s, plus waiting for the hook) ---

const MONDAYS = ['2026-11-30', '2026-12-07', '2026-12-14'];
const SUNDAYS = ['2026-12-06', '2026-12-13', '2026-12-20'];
/** Median score of ten bots on a day. */
const median = (dateKey: string, accuracy: number) => {
  const scores = Array.from(
    { length: 10 },
    (_, k) => playBot(dailyConfig(dateKey), accuracy, 500 + k).score
  ).sort((a, b) => a - b);
  return scores[5]!;
};

void test('balance: everyone gets caught in the end, even a 95% player', () => {
  for (const d of [...MONDAYS, ...SUNDAYS]) {
    const r = playBot(dailyConfig(d), 0.95, 1);
    assert.equal(r.outcome, 'caught', d);
    // ...within a few minutes (lives stretch a strong run): a rush, not a
    // marathon.
    assert.ok((r.endT ?? Infinity) < 6 * 60_000, d);
  }
});

void test('balance: better players climb higher', () => {
  for (const d of [...MONDAYS, ...SUNDAYS])
    assert.ok(median(d, 0.9) > median(d, 0.5) + 10, d);
});

void test('balance: Sundays are harder than Mondays', () => {
  for (let i = 0; i < 3; i++)
    assert.ok(median(SUNDAYS[i]!, 0.7) < median(MONDAYS[i]!, 0.7), SUNDAYS[i]);
});

void test('balance: bots are deterministic and replay exactly', () => {
  const cfg = dailyConfig('2026-12-03');
  const a = playBot(cfg, 0.7, 42);
  assert.deepEqual(playBot(cfg, 0.7, 42), a);
  const replay = simulate(
    a.events.map((e) => e.t),
    cfg
  );
  assert.equal(replay.score, a.score);
  assert.equal(replay.outcome, a.outcome);
  assert.equal(replay.endT, a.endT);
});

void test('weekly curve: Mon/Tue easy, Wed–Fri medium, Sat hard, Sun hardest', () => {
  const speed = (d: string) => dailyConfig(d).speed;
  // 2026-11-30 is a Monday.
  const [mon, tue, wed, thu, fri, sat, sun] = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    speed(new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10))
  );
  assert.equal(mon, tue);
  assert.ok(wed! > mon! && wed === thu && thu === fri);
  assert.ok(sat! > fri! && sun! > sat!);
});

void test('star targets rise with accuracy and are the same every time', () => {
  const cfg = dailyConfig('2026-12-03');
  const stars = starTargets(cfg);
  assert.equal(stars.length, STAR_ACCURACY.length);
  assert.ok(stars[0] > 0 && stars[0] <= stars[1] && stars[1] <= stars[2]);
  assert.deepEqual(starTargets(cfg), stars);
});

void test('a grapple burst every few combo steps knocks the alien further back', () => {
  const tower = gloop();
  const events = Array.from({ length: SIM.grappleEvery + 1 }, () =>
    dropAt(tower, tower.stack.at(-1)?.x ?? 0)
  );
  const burst = events[SIM.grappleEvery - 1]!;
  assert.equal(burst.combo, SIM.grappleEvery);
  assert.ok(burst.grapple);
  assert.equal(burst.knock, perfectKnock(SIM.grappleEvery) + SIM.grappleBurstM);
  assert.ok(!events[SIM.grappleEvery]!.grapple);
  assert.ok(events.slice(0, SIM.grappleEvery - 1).every((e) => !e.grapple));
});

// --- Lives ---

/** A miss (a bump) on one side of the top piece. */
const miss = (tower: Tower, dir = 1) =>
  dropAt(tower, (tower.stack.at(-1)?.x ?? 0) + dir * MISS);
/** An off-centre landing on one side of the top piece (not a bump). */
const sloppy = (tower: Tower, dir = 1) =>
  dropAt(tower, (tower.stack.at(-1)?.x ?? 0) + dir * SLOPPY);

/** Drop PERFECTs until `n` have landed in a row. */
const perfects = (tower: Tower, n: number) =>
  Array.from({ length: n }, () => dropAt(tower, tower.stack.at(-1)?.x ?? 0));

void test('every few PERFECTs in a row earn a life, up to the most Pip can hold', () => {
  const tower = gloop();
  const events = perfects(tower, SIM.lifeEvery * (SIM.maxLives + 1));
  events.forEach((e, i) => {
    const n = i + 1;
    const earns = n % SIM.lifeEvery === 0 && n / SIM.lifeEvery <= SIM.maxLives;
    assert.equal(e.lifeGained, earns, `drop ${n}`);
  });
  assert.equal(tower.lives, SIM.maxLives);
});

void test('an off-centre drop resets the streak toward the next life', () => {
  const tower = gloop();
  perfects(tower, SIM.lifeEvery - 1);
  sloppy(tower);
  const after = perfects(tower, SIM.lifeEvery - 1);
  assert.ok(after.every((e) => !e.lifeGained));
  assert.equal(tower.lives, 0);
});

void test('when the alien reaches Pip, a life kicks it back and the run goes on', () => {
  const tower = gloop();
  perfects(tower, SIM.lifeEvery);
  assert.equal(tower.lives, 1);
  // Stop tapping: it climbs up to Pip, and the life is spent.
  const reach = tower.caughtAt();
  assert.ok(reach < Infinity);
  assert.equal(tower.checkCaught(reach), false);
  assert.equal(tower.lives, 0);
  assert.deepEqual(tower.rescues, [{ t: reach, bump: false }]);
  assert.ok(
    Math.abs(tower.chaserY(reach) - (tower.height - SIM.rescueGap)) < 1e-9
  );
  // Stunned, then it comes again, and this time it has Pip.
  assert.ok(tower.chaserY(reach + SIM.rescueStunMs - GRID_MS) < tower.height);
  assert.equal(tower.checkCaught(Infinity), true);
  assert.ok((tower.endT ?? 0) > reach + SIM.rescueStunMs);
});

void test('a bump right behind Pip costs a life instead of the run', () => {
  const tower = gloop();
  perfects(tower, SIM.lifeEvery);
  // Two bumps: the first brings it right behind, the second would end it.
  miss(tower, 1);
  const e = miss(tower, -1);
  assert.ok(e.bump && e.rescued);
  assert.equal(e.outcome, 'running');
  assert.equal(tower.lives, 0);
  assert.equal(tower.rescues.at(-1)?.bump, true);
});

void test('lives replay exactly: the server scores the same run', () => {
  const cfg = makeConfig(77, 'stalker');
  const tower = new Tower(cfg);
  perfects(tower, SIM.lifeEvery * 2);
  tower.checkCaught(Infinity);
  const r = simulate(
    tower.events.map((e) => e.t),
    cfg
  );
  assert.ok(r.rescues >= 1);
  assert.equal(r.rescues, tower.rescues.length);
  assert.equal(r.endT, tower.endT);
  assert.equal(r.score, tower.score);
});
