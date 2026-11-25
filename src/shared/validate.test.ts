import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidDateKey, roundEndsAt, utcDateKey } from './challenge.ts';
import { parseAttemptJson, parseLayout, parseTestRequest } from './validate.ts';

void test('the day rolls over at UTC midnight', () => {
  assert.equal(utcDateKey(new Date('2026-11-19T23:59:59Z')), '2026-11-19');
  assert.equal(utcDateKey(new Date('2026-11-20T00:00:00Z')), '2026-11-20');
  assert.equal(roundEndsAt('2026-11-19'), Date.parse('2026-11-20T00:00:00Z'));
  assert.ok(isValidDateKey('2026-11-19') && !isValidDateKey('today'));
});

void test('parseTestRequest and attempts round-trip; bad data is refused', () => {
  const layout = [{ kind: 'slab', x: 0, z: 0, floor: 0 }];
  assert.deepEqual(parseTestRequest({ dateKey: '2026-11-19', layout }), {
    dateKey: '2026-11-19',
    layout,
  });
  assert.equal(parseTestRequest({ dateKey: 'today', layout }), null);
  assert.equal(parseTestRequest({ dateKey: '2026-11-19' }), null);
  const attempt = {
    layout,
    score: 3,
    budgetLeft: 12,
    failureFloor: 3,
    cost: 900,
    at: 1_700_000_000_000,
  };
  assert.deepEqual(parseAttemptJson(JSON.stringify(attempt)), attempt);
  assert.equal(parseAttemptJson('{oops'), null);
  assert.equal(
    parseAttemptJson(JSON.stringify({ ...attempt, score: -1 })),
    null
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
