import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  copyFloorUp,
  floorsBuilt,
  removePiece,
  targetsFor,
  topWorkFloor,
} from './build.ts';
import {
  layoutCost,
  layoutProblem,
  type DayConfig,
  type SimPiece,
} from './sim.ts';

const DAY: DayConfig = {
  magnitude: 7,
  soil: 'sand',
  wind: 1,
  budget: 1000,
  lot: { w: 3, d: 3 },
  prices: { timber: 1, concrete: 1, steel: 1 },
  banned: null,
};

/** A finished 1 × 1 bay on floor 0. */
const bay: SimPiece[] = [
  { kind: 'column', x: 0, z: 0, floor: 0, material: 'steel' },
  { kind: 'column', x: 1, z: 0, floor: 0, material: 'steel' },
  { kind: 'column', x: 0, z: 1, floor: 0, material: 'steel' },
  { kind: 'column', x: 1, z: 1, floor: 0, material: 'steel' },
  { kind: 'beam', x: 0, z: 0, floor: 0, dir: 'x' },
  { kind: 'brace', x: 0, z: 0, floor: 0, dir: 'z' },
  { kind: 'slab', x: 0, z: 0, floor: 0 },
];

void test('targets: every free node takes a column; slabs wait for four corners', () => {
  const cols = targetsFor([], DAY, 0, { kind: 'column', material: 'timber' });
  assert.equal(cols.targets.length, 16);
  const slabs = targetsFor([], DAY, 0, { kind: 'slab' });
  assert.equal(slabs.targets.length, 0);
  assert.match(slabs.reason ?? '', /corners/);
  assert.equal(targetsFor(bay, DAY, 0, { kind: 'slab' }).targets.length, 0);
  const up = targetsFor(bay, DAY, 1, { kind: 'column', material: 'steel' });
  assert.equal(up.targets.length, 4); // only over the columns below
  assert.equal(targetsFor(bay, DAY, 0, { kind: 'erase' }).targets.length, 7);
  const banned = targetsFor([], { ...DAY, banned: 'timber' }, 0, {
    kind: 'column',
    material: 'timber',
  });
  assert.match(banned.reason ?? '', /No timber/);
});

void test('removing a piece something rests on is refused', () => {
  const col = bay[0]!;
  assert.ok('error' in removePiece(bay, col, DAY));
  const slab = bay[6]!;
  const r = removePiece(bay, slab, DAY);
  assert.ok('layout' in r && r.layout.length === 6);
});

void test('copy floor up repeats the frame while the budget lasts', () => {
  const r = copyFloorUp(bay, 0, DAY);
  assert.equal(r.copied, 7);
  assert.equal(layoutProblem(r.layout, DAY), null);
  assert.equal(floorsBuilt(r.layout), 2);
  assert.equal(topWorkFloor(r.layout), 2);
  // Only enough money for part of it: what fits is copied, in a buildable order.
  const tight = { ...DAY, budget: layoutCost(bay, DAY) + 12 };
  const part = copyFloorUp(bay, 0, tight);
  assert.ok(part.copied > 0 && part.copied < part.wanted);
  assert.equal(layoutProblem(part.layout, tight), null);
});
