import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayNumber, isDateKey, utcDateKey } from './day.ts';
import { parsePostMeta, postTitle } from './games.ts';
import { shareText } from './share.ts';
import { parseSubmitRequest } from './validate.ts';

void test('date keys are UTC days', () => {
  assert.equal(utcDateKey(Date.UTC(2026, 10, 25, 23, 59)), '2026-11-25');
  assert.equal(utcDateKey(Date.UTC(2026, 10, 26, 0, 0)), '2026-11-26');
  assert.ok(isDateKey('2026-02-28'));
  assert.ok(!isDateKey('2026-02-30'));
  assert.ok(!isDateKey('2026-2-3'));
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

void test('day numbers and titles', () => {
  assert.equal(dayNumber('2026-11-25'), 1);
  assert.equal(dayNumber('2026-12-05'), 11);
  assert.equal(postTitle('onespark', '2026-11-26'), 'One Spark · Day 2');
  assert.equal(postTitle('tallorder', '2026-11-25'), 'Tall Order · Day 1');
});

void test('post meta parsing', () => {
  assert.deepEqual(
    parsePostMeta({ game: 'tallorder', dateKey: '2026-11-25' }),
    {
      game: 'tallorder',
      dateKey: '2026-11-25',
    }
  );
  assert.equal(parsePostMeta({ game: 'chess', dateKey: '2026-11-25' }), null);
  assert.equal(parsePostMeta(undefined), null);
});

void test('submit requests are validated', () => {
  const ok = parseSubmitRequest({
    dateKey: '2026-11-25',
    input: { game: 'onespark', tap: 48 },
  });
  assert.deepEqual(ok?.input, { game: 'onespark', tap: 48 });
  for (const bad of [
    { dateKey: '2026-11-25', input: { game: 'onespark', tap: 49 } },
    { dateKey: '2026-11-25', input: { game: 'onespark', tap: 1.5 } },
    { dateKey: 'x', input: { game: 'onespark', tap: 1 } },
    {
      dateKey: '2026-11-25',
      input: {
        game: 'tallorder',
        placements: [{ x: 0.03, rot: 0 }],
        claimedHeight: 1,
      },
    },
    {
      dateKey: '2026-11-25',
      input: {
        game: 'tallorder',
        placements: [{ x: 3.5, rot: 0 }],
        claimedHeight: 1,
      },
    },
    {
      dateKey: '2026-11-25',
      input: {
        game: 'tallorder',
        placements: [{ x: 0, rot: 4 }],
        claimedHeight: 1,
      },
    },
    {
      dateKey: '2026-11-25',
      input: {
        game: 'tallorder',
        placements: Array.from({ length: 21 }, () => ({ x: 0, rot: 0 })),
        claimedHeight: 1,
      },
    },
  ])
    assert.equal(parseSubmitRequest(bad), null, JSON.stringify(bad));
  const tall = parseSubmitRequest({
    dateKey: '2026-11-25',
    input: {
      game: 'tallorder',
      placements: [{ x: -1.25, rot: 3 }],
      claimedHeight: 2,
    },
  });
  assert.deepEqual(tall?.input, {
    game: 'tallorder',
    placements: [{ x: -1.25, rot: 3 }],
    claimedHeight: 2,
  });
});

void test('share text', () => {
  assert.equal(
    shareText(
      '2026-11-25',
      { game: 'onespark', tap: 3, percent: 94, triggered: 30, total: 32 },
      { rank: 3, players: 100, beatPct: 97 }
    ),
    'One Spark · Day 1 · 💥 94% · top 3%'
  );
  assert.equal(
    shareText(
      '2026-11-25',
      {
        game: 'tallorder',
        placements: [],
        height: 12.4,
        onTower: 18,
        dropped: 20,
        poses: [],
        verified: true,
      },
      { rank: 7, players: 40, beatPct: 85 }
    ),
    'Tall Order · Day 1 · 📏 12.4m · 18/20 pieces · #7'
  );
});
