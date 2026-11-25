import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidDateKey, roundEndsAt, utcDateKey } from './challenge.ts';
import { applyPlace, emptyTower } from './rules.ts';
import { parseBuildRequest, parseLayout, parseTowerJson } from './validate.ts';

void test('the day rolls over at UTC midnight', () => {
  assert.equal(utcDateKey(new Date('2026-11-19T23:59:59Z')), '2026-11-19');
  assert.equal(utcDateKey(new Date('2026-11-20T00:00:00Z')), '2026-11-20');
  assert.equal(roundEndsAt('2026-11-19'), Date.parse('2026-11-20T00:00:00Z'));
  assert.ok(isValidDateKey('2026-11-19') && !isValidDateKey('today'));
});

void test('parseBuildRequest needs a date key and a well-formed piece or slot', () => {
  const piece = { kind: 'foundation', x: 0, z: 0, level: 0 };
  assert.deepEqual(
    parseBuildRequest({ dateKey: '2026-11-19', op: 'place', piece }),
    {
      dateKey: '2026-11-19',
      op: 'place',
      piece: { ...piece, dir: null, material: null },
    }
  );
  assert.deepEqual(
    parseBuildRequest({ dateKey: '2026-11-19', op: 'remove', slot: 'a' }),
    { dateKey: '2026-11-19', op: 'remove', slot: 'a' }
  );
  for (const bad of [
    null,
    { op: 'place', piece },
    { dateKey: 'today', op: 'place', piece },
    { dateKey: '2026-11-19', op: 'place', piece: { kind: 'gold' } },
    { dateKey: '2026-11-19', op: 'remove', slot: 'x'.repeat(65) },
    { dateKey: '2026-11-19', op: 'deliver' },
  ])
    assert.equal(parseBuildRequest(bad), null, JSON.stringify(bad));
});

void test('parseTowerJson round-trips real state and flags corruption', () => {
  const r = applyPlace(
    { ...emptyTower(), pads: ['0,0'] },
    {
      kind: 'foundation',
      x: 0,
      z: 0,
      level: 0,
      dir: null,
      material: null,
    },
    'ana',
    1_700_000_000_000
  );
  assert.ok(!('error' in r));
  assert.deepEqual(parseTowerJson(JSON.stringify(r.state)), r.state);
  assert.deepEqual(parseTowerJson(undefined), emptyTower());
  assert.equal(parseTowerJson('{not json'), null);
  assert.equal(parseTowerJson(JSON.stringify({ pieces: [] })), null);
  // Feed entries from older versions are dropped, not fatal.
  assert.deepEqual(
    parseTowerJson(
      JSON.stringify({ recent: [{ user: 'a', kind: 'deliver' }], pads: [] })
    ),
    emptyTower()
  );
});

void test('parseLayout accepts real tower pieces only', () => {
  const ok = [
    { kind: 'column', x: 0, z: 0, floor: 0, material: 'steel', extra: 1 },
    { kind: 'beam', x: 0, z: 0, floor: 0, dir: 'x' },
    { kind: 'slab', x: 0, z: 0, floor: 0 },
    { kind: 'brace', x: 0, z: 0, floor: 0, dir: 'z' },
    { kind: 'damper', floor: 0 },
  ];
  assert.deepEqual(parseLayout(ok)?.[0], {
    kind: 'column',
    x: 0,
    z: 0,
    floor: 0,
    material: 'steel',
  });
  assert.equal(parseLayout(ok)?.length, 5);
  for (const bad of [
    { kind: 'column', x: 0, z: 0, floor: 0, material: 'gold' },
    { kind: 'beam', x: 0, z: 0, floor: 0, dir: 'y' },
    { kind: 'slab', x: -1, z: 0, floor: 0 },
    { kind: 'slab', x: 0.5, z: 0, floor: 0 },
    { kind: 'slab', x: 0, z: 0, floor: 30 },
    { kind: 'spire', x: 0, z: 0, floor: 0 },
    '__proto__',
  ])
    assert.equal(parseLayout([...ok, bad]), null, JSON.stringify(bad));
  assert.equal(parseLayout('nope'), null);
  assert.equal(parseLayout(Array(6001).fill(ok[2])), null);
});
