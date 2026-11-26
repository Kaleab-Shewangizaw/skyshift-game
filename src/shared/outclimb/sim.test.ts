import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../rng.ts';
import { sincos } from './detmath.ts';
import { dailyConfig, practiceConfig } from './daily.ts';
import { STAR_ACCURACY, playBot, starTargets } from './bots.ts';
import {
  Tower,
  chaserSpeed,
  makeConfig,
  perfectKnock,
  simulate,
} from './sim.ts';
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

const gloop = () => new Tower(makeConfig(1234, null, 'gloop'));
const GLOOP = SIM.chasers.gloop.rate;

void test('the gloop climbs steadily from its start', () => {
  const tower = gloop();
  const rate = GLOOP * tower.current.speed;
  assert.equal(tower.chaserY(0), SIM.chaserStart);
  assert.ok(
    Math.abs(tower.chaserY(4000) - (SIM.chaserStart + 4 * rate)) < 1e-12
  );
});

void test('a missed block lets the chaser jump one block-gain closer', () => {
  const tower = gloop();
  dropAt(tower, 0);
  const t = timeFor(tower, 2.3);
  const before = tower.chaserY(t);
  const e = tower.drop(t);
  assert.equal(e?.result, 'miss');
  assert.equal(e?.gain, SIM.chaserGainPerBlock);
  assert.equal(e?.knock, 0);
  assert.ok(
    Math.abs((e?.chaserY ?? 0) - (before + SIM.chaserGainPerBlock)) < 1e-12
  );
});

void test('toppled blocks each let it jump closer', () => {
  const tower = gloop();
  dropAt(tower, 0);
  // (The jump may well catch Pip on the spot: that's allowed.)
  const e = [0.7, 1.4, 2.1]
    .map((x) => tower.drop(timeFor(tower, x)))
    .find((d) => d && d.toppled.length);
  assert.ok(e);
  assert.equal(e.gain, SIM.chaserGainPerBlock * e.toppled.length);
});

void test('a PERFECT stuns the alien and knocks it down', () => {
  const tower = gloop();
  const t = timeFor(tower, 0);
  const before = tower.chaserY(t);
  const e = tower.drop(t);
  assert.equal(e?.result, 'perfect');
  assert.equal(e?.knock, SIM.perfectKnock);
  assert.equal(e?.stunUntil, t + SIM.perfectStunMs);
  assert.ok(Math.abs(tower.chaserY(t) - (before - SIM.perfectKnock)) < 1e-12);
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
  const cfg = makeConfig(1, SIM.officialPieces, 'gloop');
  const r = simulate([], cfg);
  assert.equal(r.outcome, 'caught');
  // On the 10 ms grid, at the first moment it reaches the rock top.
  const exact = (-SIM.chaserStart / (GLOOP * cfg.buildings[0]!.speed)) * 1000;
  assert.ok(r.endT !== null && r.endT >= exact && r.endT < exact + 10);
  assert.equal(r.score, 0);
});

void test('caught mid-run: later taps are ignored and no bonus is paid', () => {
  const cfg = makeConfig(1234, SIM.officialPieces, 'gloop');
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
  assert.equal(r.score, r.height);
  assert.equal(r.bestCombo, 2);
  assert.equal(r.endT, tower.caughtAt());
  assert.ok(tower.chaserY(r.endT ?? 0) >= r.height);
  assert.ok(tower.chaserY((r.endT ?? 0) - 10) < r.height);
});

void test('a mistake that brings the chaser up to Pip catches Pip at once', () => {
  const tower = gloop();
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

void test('the rubber band only pulls from far behind, and gently', () => {
  assert.equal(chaserSpeed(0), 1);
  assert.equal(chaserSpeed(SIM.chaserCatchUpFrom), 1);
  assert.ok(chaserSpeed(SIM.chaserCatchUpFrom + 2) > 1);
  assert.equal(chaserSpeed(1000), SIM.chaserCatchUpMax);
});

void test('a player playing well visibly pulls away', () => {
  const tower = gloop();
  const gaps: number[] = [];
  for (let i = 0; i < 12; i++) {
    const e = dropAt(tower, tower.stack.at(-1)?.x ?? 0);
    gaps.push(e.height - e.chaserY);
  }
  assert.ok(gaps[11]! > gaps[2]! + 4, gaps.map((g) => g.toFixed(1)).join(' '));
});

void test('stop tapping and it still comes for Pip', () => {
  const tower = gloop();
  for (let i = 0; i < 12; i++) dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  assert.ok(tower.caughtAt() < Infinity);
});

void test('each chaser climbs in its own way', () => {
  const at = (kind: 'gloop' | 'brute' | 'swarm' | 'stalker', t: number) =>
    new Tower(makeConfig(1, null, kind)).chaserY(t);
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
  const t = new Tower(makeConfig(1, null, 'stalker'));
  t.drop(5000);
  const afterDrop = t.chaserY(5500) - t.chaserY(5000);
  assert.ok(afterDrop < late);
});

void test('caught time is the same whether found live or in a replay', () => {
  for (const kind of ['gloop', 'brute', 'swarm', 'stalker'] as const) {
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

void test('daily chapters: 3 escalating buildings, the Stalker only at weekends', () => {
  assert.deepEqual(dailyConfig('2026-12-01'), dailyConfig('2026-12-01'));
  for (let i = 0; i < 28; i++) {
    const d = new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0, 10);
    const c = dailyConfig(d);
    assert.deepEqual(
      c.buildings.map((b) => b.size),
      [...SIM.buildingSizes]
    );
    // Later buildings are faster.
    assert.ok(c.buildings[2]!.speed > c.buildings[0]!.speed);
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6)
      assert.ok(
        c.buildings.every((b) => b.chaser !== 'stalker'),
        d
      );
    // Never the same alien twice in a row within a day (when there's a choice).
    for (let k = 1; k < 3; k++)
      if (c.buildings[k]!.chaser === c.buildings[k - 1]!.chaser)
        assert.equal(c.buildings[k]!.chaser, 'stalker', d);
    assert.ok(c.story.length > 0);
  }
  assert.ok(
    practiceConfig(7, 'swarm').buildings.every((b) => b.chaser === 'swarm')
  );
});

// --- Balance (bots tap every 2.5 s) ---

const MONDAYS = ['2026-11-30', '2026-12-07', '2026-12-14'];
const SUNDAYS = ['2026-12-06', '2026-12-13', '2026-12-20'];
const survivals = (dateKey: string, accuracy: number) =>
  Array.from({ length: 10 }, (_, k) =>
    playBot(dailyConfig(dateKey), accuracy, 500 + k)
  ).filter((r) => r.outcome === 'survived').length;

void test('balance: a 70% PERFECT player survives Mondays comfortably', () => {
  for (const d of MONDAYS) assert.ok(survivals(d, 0.7) >= 8, d);
});

void test('balance: a 30% PERFECT player gets caught on Sundays', () => {
  for (const d of SUNDAYS) assert.ok(survivals(d, 0.3) <= 1, d);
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
  const speed = (d: string) => dailyConfig(d).buildings[0]!.speed;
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

// --- Buildings ---

/** A run of two small buildings, so tests reach the roof quickly. */
const twoBuildings = () =>
  new Tower({
    ...makeConfig(1234, null, 'gloop'),
    buildings: [
      { size: 3, chaser: 'gloop', speed: 1 },
      { size: 3, chaser: 'swarm', speed: 1 },
    ],
  });

void test('topping a building starts the next one on the roof, after a pause', () => {
  const tower = twoBuildings();
  dropAt(tower, 0);
  const second = dropAt(tower, 0.4);
  const e = dropAt(tower, second.topX);
  assert.ok(e.buildingDone);
  assert.equal(e.building, 0);
  const roof = 3 * SIM.blockH;
  assert.ok(Math.abs(tower.baseY - roof) < 1e-12);
  assert.equal(tower.height, tower.baseY);
  assert.equal(tower.building, 1);
  // Fresh base: no lean, no blocks.
  assert.equal(tower.lean, 0);
  assert.equal(tower.stack.length, 0);
  // The rooftop transition: no drop before it's over, the new alien still.
  assert.equal(tower.nextDropAt, e.t + SIM.transitionMs);
  assert.equal(tower.current.chaser, 'swarm');
  const start = tower.chaserY(e.t + 100);
  assert.ok(
    Math.abs(start - (roof + SIM.chaserStart)) < SIM.chasers.swarm.jitter + 1e-9
  );
  assert.ok(tower.caughtAt() > e.t + SIM.transitionMs);
  // The next block lands on the new roof.
  const next = dropAt(tower, 0);
  assert.equal(next.building, 1);
  assert.ok(Math.abs(next.baseY - roof) < 1e-12);
  assert.ok(Math.abs(next.height - (roof + SIM.blockH)) < 1e-12);
});

void test('surviving means topping every building', () => {
  const tower = twoBuildings();
  for (let i = 0; i < 5; i++) dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  assert.equal(tower.outcome, 'running');
  const last = dropAt(tower, tower.stack.at(-1)?.x ?? 0);
  assert.ok(last.buildingDone);
  assert.equal(last.outcome, 'survived');
  assert.ok(Math.abs(tower.height - 6 * SIM.blockH) < 1e-9);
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
