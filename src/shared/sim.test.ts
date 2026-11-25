import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashString, makeRng, shuffled } from './rng.ts';
import {
  DAMPER_CUT,
  WOBBLE_INTENSITY,
  compareResults,
  layoutCost,
  layoutProblem,
  placementProblem,
  priceOf,
  simulate,
  type Axis,
  type ColumnMaterial,
  type DayConfig,
  type SimPiece,
} from './sim.ts';

const DAY: DayConfig = {
  magnitude: 7,
  soil: 'sand',
  wind: 1,
  budget: 1000,
  lot: { w: 4, d: 4 },
  prices: { timber: 1, concrete: 1, steel: 1 },
  banned: null,
};

type Edge = { x: number; z: number; dir: Axis };

/** Every edge of a w × d footprint (both axes, inside and out). */
const edgesOf = (w: number, d: number): Edge[] => {
  const out: Edge[] = [];
  for (let x = 0; x < w; x++)
    for (let z = 0; z <= d; z++) out.push({ x, z, dir: 'x' });
  for (let z = 0; z < d; z++)
    for (let x = 0; x <= w; x++) out.push({ x, z, dir: 'z' });
  return out;
};

/**
 * A plain box tower: a full frame on every floor (columns, beams, slabs),
 * `braces` of its edges braced on every floor, and an optional damper.
 */
const box = (
  w: number,
  d: number,
  floors: number,
  material: ColumnMaterial | ((f: number) => ColumnMaterial),
  braces: number | ((f: number) => number) = 0,
  damper: number | null = null
): SimPiece[] => {
  const out: SimPiece[] = [];
  const edges = edgesOf(w, d);
  for (let f = 0; f < floors; f++) {
    const m = typeof material === 'function' ? material(f) : material;
    for (let x = 0; x <= w; x++)
      for (let z = 0; z <= d; z++)
        out.push({ kind: 'column', x, z, floor: f, material: m });
    for (const e of edges) out.push({ kind: 'beam', ...e, floor: f });
    for (let x = 0; x < w; x++)
      for (let z = 0; z < d; z++) out.push({ kind: 'slab', x, z, floor: f });
    const b = typeof braces === 'function' ? braces(f) : braces;
    for (const e of edges.slice(0, b))
      out.push({ kind: 'brace', ...e, floor: f });
  }
  if (damper !== null) out.push({ kind: 'damper', floor: damper });
  return out;
};

void test('the same tower on the same day always gives the same result, in any order', () => {
  const t = box(2, 2, 10, 'steel', 6, 0);
  const a = simulate(t, DAY);
  assert.deepEqual(simulate(t, DAY), a);
  const order = shuffled(t, makeRng(hashString('sim-order')));
  assert.deepEqual(simulate(order, DAY), a);
});

void test('known towers get known scores', () => {
  // 2 × 2 bays, 11 floors: concrete below floor 5, timber above, damper at the base.
  const mat = (f: number): ColumnMaterial => (f < 5 ? 'concrete' : 'timber');
  const braced = box(2, 2, 11, mat, () => 9, 0);
  assert.equal(layoutProblem(braced, DAY), null);
  const a = simulate(braced, DAY);
  assert.deepEqual(
    {
      cost: a.cost,
      left: a.budgetLeft,
      score: a.score,
      failed: a.failureFloor,
    },
    { cost: 880, left: 120, score: 11, failed: null }
  );
  assert.deepEqual(
    a.floors.map((f) => f.status),
    [
      'strained',
      'strained',
      'safe',
      'safe',
      'safe',
      'strained',
      ...Array<string>(5).fill('safe'),
    ]
  );

  // The same tower with only two braces a floor above floor 3: floor 4 gives way.
  const skimped = box(2, 2, 11, mat, (f) => (f < 4 ? 9 : 2), 0);
  const b = simulate(skimped, DAY);
  assert.deepEqual(
    {
      cost: b.cost,
      left: b.budgetLeft,
      score: b.score,
      failed: b.failureFloor,
    },
    { cost: 733, left: 267, score: 4, failed: 4 }
  );
  assert.deepEqual(
    b.floors.map((f) => f.status),
    [
      'strained',
      'strained',
      'safe',
      'safe',
      'failed',
      ...Array<string>(6).fill('collapsed'),
    ]
  );
});

void test('more braces never make a tower worse', () => {
  const rng = makeRng(hashString('sim-monotonic'));
  for (let trial = 0; trial < 40; trial++) {
    const w = 1 + Math.floor(rng() * 3);
    const d = 1 + Math.floor(rng() * 3);
    const floors = 3 + Math.floor(rng() * 14);
    const mat = (['timber', 'concrete', 'steel'] as const)[
      Math.floor(rng() * 3)
    ];
    const day: DayConfig = {
      ...DAY,
      budget: 100_000,
      magnitude: 5.5 + rng() * 3,
      wind: Math.floor(rng() * 4),
    };
    let tower = box(w, d, floors, mat ?? 'steel');
    let before = simulate(tower, day);
    // Add every possible brace, one at a time, in a random order.
    const spots = shuffled(
      edgesOf(w, d).flatMap((e) =>
        Array.from({ length: floors }, (_, f) => ({ ...e, floor: f }))
      ),
      rng
    );
    for (const s of spots) {
      tower = [...tower, { kind: 'brace', ...s }];
      const after = simulate(tower, day);
      assert.ok(
        after.score >= before.score,
        `trial ${trial}: brace at ${JSON.stringify(s)} dropped ${before.score} → ${after.score}`
      );
      for (const [i, f] of after.floors.entries())
        assert.ok(f.lateral <= (before.floors[i]?.lateral ?? Infinity) + 1e-9);
      before = after;
    }
  }
});

void test('bigger quakes, softer soil and stronger wind never help', () => {
  const t = box(2, 2, 16, 'steel', 8);
  const score = (d: Partial<DayConfig>) => simulate(t, { ...DAY, ...d }).score;
  assert.ok(score({ magnitude: 6 }) >= score({ magnitude: 7 }));
  assert.ok(score({ magnitude: 7 }) >= score({ magnitude: 8 }));
  assert.ok(score({ soil: 'rock' }) >= score({ soil: 'sand' }));
  assert.ok(score({ soil: 'sand' }) >= score({ soil: 'clay' }));
  assert.ok(score({ wind: 0 }) >= score({ wind: 3 }));
});

void test('the wobble check shakes softer than the real quake', () => {
  const t = box(2, 2, 14, 'steel', 6);
  const real = simulate(t, DAY);
  const wobble = simulate(t, DAY, { intensity: WOBBLE_INTENSITY });
  for (const [i, f] of wobble.floors.entries())
    assert.ok(f.utilization <= (real.floors[i]?.utilization ?? 0));
  assert.ok(wobble.score >= real.score);
});

void test('a damper cuts the quake push on its floor and above', () => {
  const calm = { ...DAY, wind: 0 };
  const t = box(2, 2, 10, 'steel', 4);
  const plain = simulate(t, calm);
  const damped = simulate([...t, { kind: 'damper', floor: 5 }], calm);
  // Below the damper only its weight changes things (a little more push).
  assert.ok((damped.floors[0]?.demand ?? 0) > (plain.floors[0]?.demand ?? 0));
  // From its floor up the push drops by DAMPER_CUT.
  const top = plain.floors[9]?.demand ?? 0;
  assert.ok(
    Math.abs((damped.floors[9]?.demand ?? 0) - top * (1 - DAMPER_CUT)) < 1e-9
  );
});

void test('a skinny tower is pushed harder than a wide one per tonne', () => {
  const calm = { ...DAY, wind: 0, budget: 100_000 };
  const thin = simulate(box(1, 1, 12, 'steel'), calm).floors[0];
  const wide = simulate(box(3, 3, 12, 'steel'), calm).floors[0];
  assert.ok(thin && wide);
  assert.ok(thin.demand / thin.massAbove > wide.demand / wide.massAbove);
});

void test('columns too weak for the weight above crush their storey', () => {
  const t = box(1, 1, 30, 'timber');
  const r = simulate(t, { ...DAY, magnitude: 5.5, wind: 0, budget: 100_000 });
  const crushed = r.floors.find((f) => f.vertical > 1);
  assert.ok(crushed, 'thirty timber floors on four posts should crush');
  assert.ok(r.failureFloor !== null && r.failureFloor <= crushed.floor);
});

void test('ranking: more floors first, then more budget left', () => {
  assert.ok(
    compareResults(
      { score: 12, budgetLeft: 0 },
      { score: 11, budgetLeft: 500 }
    ) < 0
  );
  assert.ok(
    compareResults(
      { score: 12, budgetLeft: 50 },
      { score: 12, budgetLeft: 80 }
    ) > 0
  );
});

void test('placement: columns stack on columns over a finished floor; slabs need four corners', () => {
  let t: SimPiece[] = [];
  const add = (p: SimPiece) => {
    assert.equal(placementProblem(t, p, DAY), null, JSON.stringify(p));
    t = [...t, p];
  };
  const why = (p: SimPiece) => placementProblem(t, p, DAY);
  for (const [x, z] of [
    [0, 0],
    [1, 0],
    [0, 1],
  ] as const)
    add({ kind: 'column', x, z, floor: 0, material: 'steel' });
  assert.match(
    why({ kind: 'slab', x: 0, z: 0, floor: 0 }) ?? '',
    /four corners/
  );
  add({ kind: 'column', x: 1, z: 1, floor: 0, material: 'steel' });
  assert.match(
    why({ kind: 'column', x: 0, z: 0, floor: 1, material: 'steel' }) ?? '',
    /slab/
  );
  add({ kind: 'slab', x: 0, z: 0, floor: 0 });
  add({ kind: 'column', x: 0, z: 0, floor: 1, material: 'steel' });
  assert.match(
    why({ kind: 'column', x: 2, z: 2, floor: 1, material: 'steel' }) ?? '',
    /below/
  );
  assert.match(
    why({ kind: 'beam', x: 0, z: 0, floor: 1, dir: 'x' }) ?? '',
    /both ends/
  );
  add({ kind: 'beam', x: 0, z: 0, floor: 0, dir: 'x' });
  add({ kind: 'brace', x: 0, z: 0, floor: 0, dir: 'z' });
  assert.match(
    why({ kind: 'beam', x: 0, z: 0, floor: 0, dir: 'x' }) ?? '',
    /already/
  );
  assert.match(
    why({ kind: 'column', x: 5, z: 0, floor: 0, material: 'steel' }) ?? '',
    /outside/
  );
  assert.match(why({ kind: 'damper', floor: 3 }) ?? '', /slab/);
  add({ kind: 'damper', floor: 0 });
  assert.match(why({ kind: 'damper', floor: 0 }) ?? '', /already|one damper/);
  assert.equal(layoutProblem(t, DAY), null);
});

void test('placement: the day decides what you can afford and buy', () => {
  const pricey: DayConfig = {
    ...DAY,
    budget: 20,
    prices: { timber: 1, concrete: 1, steel: 2 },
    banned: 'concrete',
  };
  assert.equal(priceOf('column:steel', pricey), 10);
  assert.equal(priceOf('brace', pricey), 6);
  assert.match(
    placementProblem(
      [],
      { kind: 'column', x: 0, z: 0, floor: 0, material: 'concrete' },
      pricey
    ) ?? '',
    /No concrete/
  );
  const two: SimPiece[] = [
    { kind: 'column', x: 0, z: 0, floor: 0, material: 'steel' },
    { kind: 'column', x: 1, z: 0, floor: 0, material: 'steel' },
  ];
  assert.equal(layoutCost(two, pricey), 20);
  assert.match(
    placementProblem(
      two,
      { kind: 'column', x: 0, z: 1, floor: 0, material: 'timber' },
      pricey
    ) ?? '',
    /budget/
  );
});

void test('layoutProblem rejects anything a client could fake', () => {
  const ok = box(1, 1, 2, 'steel');
  assert.equal(layoutProblem(ok, DAY), null);
  // A floating column, a duplicate, a second damper, an overspend, a banned material.
  assert.match(
    layoutProblem(
      [...ok, { kind: 'column', x: 3, z: 3, floor: 1, material: 'steel' }],
      DAY
    ) ?? '',
    /below/
  );
  assert.match(layoutProblem([...ok, ok[0]!], DAY) ?? '', /share/);
  assert.match(
    layoutProblem(
      [...ok, { kind: 'damper', floor: 0 }, { kind: 'damper', floor: 1 }],
      DAY
    ) ?? '',
    /damper|share/
  );
  assert.match(layoutProblem(ok, { ...DAY, budget: 10 }) ?? '', /budget/);
  assert.match(layoutProblem(ok, { ...DAY, banned: 'steel' }) ?? '', /steel/);
  assert.match(
    layoutProblem([{ kind: 'slab', x: 0, z: 0, floor: 0 }], DAY) ?? '',
    /corners/
  );
});
