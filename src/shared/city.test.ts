import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isLotTile,
  isPad,
  isRoadLine,
  padTiles,
  siteTiles,
  tileAt,
  tileKey,
} from './city.ts';

void test('the city grid is deterministic with roads every 4th line', () => {
  assert.deepEqual(tileAt(4, 5), tileAt(4, 5));
  assert.equal(tileAt(0, 0).kind, 'lot');
  assert.equal(tileAt(2, 0).kind, 'road');
  assert.equal(tileAt(-6, 3).kind, 'road');
  assert.ok(isRoadLine(-2) && isRoadLine(6) && !isRoadLine(4));
  const b = tileAt(4, 4);
  assert.ok(b.kind === 'building' || b.kind === 'park');
});

void test('the site is the 3 × 3 middle block; the center tile always has a pad', () => {
  assert.equal(siteTiles().length, 9);
  assert.ok(isLotTile(1, -1) && !isLotTile(2, 0));
  assert.ok(isPad([], 0, 0));
  assert.ok(!isPad([], 1, 1));
  assert.ok(isPad([tileKey(1, 1)], 1, 1));
  assert.equal(padTiles([tileKey(1, 1), tileKey(0, 0)]).length, 2);
});
